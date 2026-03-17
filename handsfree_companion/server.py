from __future__ import annotations

import asyncio
import base64
import ipaddress
import json
import logging
import os
import queue
import re
import tempfile
import threading
import time
import wave
import sys
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
try:
    from google.cloud import translate
except Exception:  # pragma: no cover - optional at import time
    translate = None  # type: ignore[assignment]

try:
    from google.cloud import vision
except Exception:  # pragma: no cover - optional at import time
    vision = None  # type: ignore[assignment]

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
try:
    from .google_stt_engine import GoogleSTTEngine
except ImportError:
    from google_stt_engine import GoogleSTTEngine

DEFAULT_START_PHRASE = "p2"
DEFAULT_END_PHRASE = "p22"
HANDSFREE_CONFIG_PATH = Path(__file__).resolve().parent / ".handsfree.config.json"
TRANSLATOR_STATE_DIR = Path(__file__).resolve().parent / "state" / "translator"
TRANSLATOR_STATE_DIR.mkdir(parents=True, exist_ok=True)

logger = logging.getLogger(__name__)

_CANONICAL_VENV_PYTHON = "handsfree_companion/.venv/bin/python"
_CANONICAL_VENV_PIP = "handsfree_companion/.venv/bin/pip"
_CANONICAL_UVICORN_CMD = (
    "handsfree_companion/.venv/bin/python -m uvicorn "
    "handsfree_companion.server:app --host 127.0.0.1 --port 3003"
)
_CANONICAL_UVICORN_CMD_SHORT = "handsfree_companion/.venv/bin/python -m uvicorn ..."
_REQUIRED_LOCAL_MIC_MODULES = ("sounddevice", "numpy", "faster_whisper")
_TRANSLATE_LOCATION = (os.getenv("GOOGLE_CLOUD_TRANSLATE_LOCATION") or "global").strip() or "global"
_translate_client: Any | None = None
_translate_client_lock = threading.Lock()

_OCR_PROVIDER = (os.getenv("OCR_PROVIDER") or "vision").strip().lower()
_GOOGLE_VISION_LOCATION = (os.getenv("GOOGLE_VISION_LOCATION") or "").strip()
_vision_client: Any | None = None
_vision_client_lock = threading.Lock()
_CONFIG_DIR = Path.home() / '.config' / 'police-mission-control'
SCENARIO_PATH = _CONFIG_DIR / 'scenario.json'


def _startup_preflight_or_exit() -> None:
    executable = Path(sys.executable).as_posix()
    prefix = Path(sys.prefix).as_posix()
    looks_like_project_venv = (
        "/handsfree_companion/.venv/" in executable
        or "/handsfree_companion/.venv/" in prefix
    )

    if not looks_like_project_venv:
        logger.critical(
            "FATAL startup preflight failure. Runtime is not the project venv.\n"
            "sys.executable: %s\n"
            "sys.prefix: %s\n"
            "Expected path segment: /handsfree_companion/.venv/\n"
            "Restart using the venv python:\n%s\n"
            "(canonical: %s)",
            executable,
            prefix,
            _CANONICAL_UVICORN_CMD_SHORT,
            _CANONICAL_UVICORN_CMD,
        )
        raise SystemExit(1)

    missing: list[str] = []
    for module_name in _REQUIRED_LOCAL_MIC_MODULES:
        try:
            __import__(module_name)
        except Exception:
            missing.append(module_name)

    if missing:
        missing_list = ", ".join(missing)
        logger.critical(
            "FATAL startup preflight failure. Missing required local-mic dependencies: %s\n"
            "Current python: %s\n"
            "Restart using:\n%s\n"
            "Install missing deps with venv pip, for example:\n"
            "%s install -r handsfree_companion/requirements.txt\n"
            "or\n"
            "%s install %s",
            missing_list,
            executable,
            _CANONICAL_UVICORN_CMD_SHORT,
            _CANONICAL_VENV_PIP,
            _CANONICAL_VENV_PIP,
            missing_list,
        )
        raise SystemExit(1)


def _clean_field_value(value: str | None) -> str | None:
    if not value:
        return None

    cleaned = re.sub(r"\s+", " ", value).strip(" :;|	")
    if not cleaned:
        return None

    return cleaned


def _strip_label_prefix(value: str | None, labels: tuple[str, ...]) -> str | None:
    if not value:
        return None

    escaped = "|".join(re.escape(label) for label in labels)
    value = re.sub(
        rf"^(?:{escaped})(?:\s*/\s*[A-Za-zÄÖÅäöå-]+)?\s*[:\-]?\s*",
        "",
        value,
        flags=re.IGNORECASE,
    )
    return _clean_field_value(value)


def sanitize_given_names(value: str | None) -> str | None:
    cleaned = _clean_field_value(value)
    if not cleaned:
        return None

    return re.sub(r"^(?:(?:sverige|sweden|k[öo]rkort)\b[\s:,-]*)+", "", cleaned, flags=re.IGNORECASE).strip() or None


def _first_match(text: str, patterns: list[str]) -> str | None:
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE | re.MULTILINE)
        if match:
            value = _clean_field_value(match.group(1))
            if value:
                return value
    return None


def _normalize_date(value: str | None) -> str | None:
    if not value:
        return None

    cleaned = value.strip()

    yyyy_mm_dd = re.search(r"(\d{4})[./-](\d{2})[./-](\d{2})", cleaned)
    if yyyy_mm_dd:
        return f"{yyyy_mm_dd.group(1)}-{yyyy_mm_dd.group(2)}-{yyyy_mm_dd.group(3)}"

    dd_mm_yyyy = re.search(r"(\d{2})[./-](\d{2})[./-](\d{4})", cleaned)
    if dd_mm_yyyy:
        return f"{dd_mm_yyyy.group(3)}-{dd_mm_yyyy.group(2)}-{dd_mm_yyyy.group(1)}"

    compact = re.sub(r"\D", "", cleaned)
    if len(compact) == 8:
        return f"{compact[:4]}-{compact[4:6]}-{compact[6:8]}"
    if len(compact) == 6:
        year = int(compact[:2])
        century = "19" if year > 30 else "20"
        return f"{century}{compact[:2]}-{compact[2:4]}-{compact[4:6]}"

    return None


def _normalize_personal_number(value: str | None) -> str | None:
    if not value:
        return None

    match = re.search(r"(\d{6}\d{0,2})\s*[-+]?\s*(\d{4})", value)
    if match:
        left, right = match.group(1), match.group(2)
        if len(left) == 8:
            yymmdd = left[2:]
        elif len(left) == 6:
            yymmdd = left
        else:
            yymmdd = left
        return f"{yymmdd}-{right}"

    compact = re.sub(r"\D", "", value)
    if len(compact) == 10:
        return f"{compact[:6]}-{compact[6:]}"
    if len(compact) == 12:
        return f"{compact[2:8]}-{compact[8:]}"

    return None


def _normalize_sex(value: str | None, personal_number: str | None) -> str | None:
    if value:
        normalized = value.strip().lower()
        if normalized.startswith("m"):
            return "Male"
        if normalized.startswith("f") or normalized.startswith("k"):
            return "Female"

    if personal_number:
        digits = re.sub(r"\D", "", personal_number)
        if len(digits) >= 2:
            return "Female" if int(digits[-2]) % 2 == 0 else "Male"

    return None


def _extract_numbered_field(text: str, marker: str) -> str | None:
    escaped = re.escape(marker)
    return _first_match(text, [
        rf"^\s*{escaped}\s*[\.:)]?\s+(.+)$",
        rf"\b{escaped}\s*[\.:)]\s*([^\n]+)",
    ])


def _extract_birth_date_from_value(value: str | None) -> str | None:
    if not value:
        return None

    date_match = re.search(r"(\d{2}[./-]\d{2}[./-]\d{4}|\d{4}[./-]\d{2}[./-]\d{2}|\d{6})", value)
    return _normalize_date(date_match.group(1)) if date_match else None


def _extract_birth_country_from_value(value: str | None) -> str | None:
    if not value:
        return None

    country_match = re.search(r"\b([A-Z]{2,3}|SWE|SE)\b", value.upper())
    if not country_match:
        return None

    token = country_match.group(1)
    return "Sweden" if token in {"SE", "SWE", "S"} else token


def _derive_nationality(value: str | None, issuer: str | None, text: str) -> str | None:
    if value:
        normalized = value.strip().upper()
        if normalized in {"SE", "S", "SWE", "SWEDEN"}:
            return "Sweden"
        return value

    signals = " ".join(filter(None, [issuer, text])).lower()
    if any(token in signals for token in ["körkort", "korkort", "sverige", "sweden", "transportstyrelsen"]):
        return "Sweden"

    return None


def _extract_category_codes(value: str | None) -> list[str]:
    if not value:
        return []

    category_pattern = re.compile(r"\b(AM|A1|A2|A|B1|B|BE|C1E|C1|C|CE|D1E|D1|D|DE|T)\b", re.IGNORECASE)
    return [match.upper() for match in category_pattern.findall(value)]


def _extract_license_rows(text: str) -> tuple[list[dict[str, str | None]], list[str]]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    category_pattern = re.compile(r"\b(AM|A1|A2|A|B1|B|BE|C1E|C1|C|CE|D1E|D1|D|DE|T)\b", re.IGNORECASE)
    date_pattern = re.compile(r"\d{2}[./-]\d{2}[./-]\d{4}|\d{4}[./-]\d{2}[./-]\d{2}|\d{8}")

    rows: list[dict[str, str | None]] = []
    raw_chunks: list[str] = []

    for line in lines:
        categories = [match.upper() for match in category_pattern.findall(line)]
        lower_line = line.lower()
        if not categories:
            if re.search(r"\b(9|10|11|12)\b", line) or "förarbehör" in lower_line or "forarbehor" in lower_line:
                raw_chunks.append(line)
            continue

        raw_chunks.append(line)
        date_candidates = [_normalize_date(candidate) for candidate in date_pattern.findall(line)]
        dates = [date for date in date_candidates if date]

        field_10 = dates[0] if len(dates) > 0 else None
        field_11 = dates[1] if len(dates) > 1 else None

        code_match = re.search(r"(?:\b(?:70|71|78|79|96|101|102)\b(?:[., ]+\d{1,3})*)$", line)
        field_12 = _clean_field_value(code_match.group(0)) if code_match else None

        for category in categories:
            rows.append({
                "class": category,
                "field10From": field_10,
                "field11Until": field_11,
                "field12Codes": field_12,
            })

    deduped_rows: list[dict[str, str | None]] = []
    seen = set()
    for row in rows:
        key = (row["class"], row.get("field10From"), row.get("field11Until"), row.get("field12Codes"))
        if key in seen:
            continue
        seen.add(key)
        deduped_rows.append(row)

    deduped_chunks = list(dict.fromkeys(raw_chunks))
    return deduped_rows, deduped_chunks


def _extract_swedish_id_fields(text: str) -> dict[str, Any]:
    surname_raw = _extract_numbered_field(text, "1") or _first_match(text, [
        r"^\s*efternamn(?:\s*/\s*surname)?\s*[:\-]?\s*(.+)$",
    ])
    given_names_raw = _extract_numbered_field(text, "2") or _first_match(text, [
        r"^\s*förnamn(?:\s*/\s*given\s*names?)?\s*[:\-]?\s*(.+)$",
        r"^\s*fornamn(?:\s*/\s*given\s*names?)?\s*[:\-]?\s*(.+)$",
    ])

    field3_raw = _extract_numbered_field(text, "3")
    date_of_birth = _extract_birth_date_from_value(field3_raw) or _first_match(text, [
        r"(?:f[öo]delsedatum|date\s*of\s*birth)\s*[:\-]?\s*(\d{2}[./-]\d{2}[./-]\d{4}|\d{4}[./-]\d{2}[./-]\d{2}|\d{6})",
    ])
    if date_of_birth:
        date_of_birth = _normalize_date(date_of_birth)

    issued_raw = _extract_numbered_field(text, "4a") or _first_match(text, [
        r"(?:utf[äa]rdad|date\s*of\s*issue)\s*[:\-]?\s*([^\n]+)",
    ])
    expiry_raw = _extract_numbered_field(text, "4b") or _first_match(text, [
        r"(?:upph[öo]r\s*att\s*g[äa]lla|g[aä]ller\s*till|date\s*of\s*expiry)\s*[:\-]?\s*([^\n]+)",
    ])
    issuer_raw = _extract_numbered_field(text, "4c") or _first_match(text, [
        r"(?:utf[äa]rdande\s*myndighet|issuing\s*authority)\s*[:\-]?\s*([^\n]+)",
    ])
    reference_raw = _extract_numbered_field(text, "4d") or _first_match(text, [
        r"(?:referensnummer|reference\s*number)\s*[:\-]?\s*([^\n]+)",
    ])

    personal_raw = _extract_numbered_field(text, "5") or _first_match(text, [
        r"(?:personnummer|k[öo]rkortsnummer|license\s*number)\s*[:\-]?\s*([^\n]+)",
        r"(\d{6,8}\s*[-+]\s*\d{4})",
        r"(\d{10,12})",
    ])

    categories_raw = _extract_numbered_field(text, "9") or _first_match(text, [
        r"(?:beh[öo]righet|permissions?|class(?:es)?|categories?)\s*[:\-]?\s*([^\n]+)",
    ])

    license_rows, back_table_raw = _extract_license_rows(text)

    surname = _strip_label_prefix(surname_raw, ("efternamn", "surname"))
    given_names = sanitize_given_names(_strip_label_prefix(given_names_raw, ("förnamn", "fornamn", "given names", "given name")))
    issuer = _strip_label_prefix(issuer_raw, ("utfärdande myndighet", "utfardande myndighet", "myndighet", "issuing authority", "authority"))
    id_reference_number = _strip_label_prefix(reference_raw, ("referensnummer", "reference number"))

    personal_number = _normalize_personal_number(personal_raw)
    date_issued = _normalize_date(issued_raw)
    date_expiry = _normalize_date(expiry_raw)

    category_codes = _extract_category_codes(categories_raw)
    if not category_codes and license_rows:
        category_codes = [row["class"] for row in license_rows if row.get("class")]

    categories = ", ".join(dict.fromkeys(category_codes)) if category_codes else None

    nationality_source = _extract_birth_country_from_value(field3_raw) or _first_match(text, [
        r"\b(SWE|SE|S|SWEDEN)\b",
        r"(?:country|land)\s*[:\-]?\s*([A-Z]{2,10})",
    ])
    nationality = _derive_nationality(nationality_source, issuer, text)

    return {
        "surname": surname,
        "givenNames": given_names,
        "nationality": nationality,
        "dateOfBirth": date_of_birth,
        "sex": _normalize_sex(None, personal_number),
        "personalNumber": personal_number,
        "issuer": issuer,
        "dateIssued": date_issued,
        "dateExpiry": date_expiry,
        "idReferenceNumber": id_reference_number,
        "categories": categories,
        "licenseClasses": license_rows,
        "backTableRaw": back_table_raw,
    }



def _extract_label_pairs(text: str) -> tuple[dict[str, str | None], dict[str, str]]:
    normalized = text.replace("\r", "\n")
    pattern = re.compile(r"(?:(?<=^)|(?<=\s))(1|2|3|4a|4b|4c|4d|5|7)\s*[\.:)]", re.IGNORECASE | re.MULTILINE)

    spans: list[tuple[str, int, int]] = []
    for match in pattern.finditer(normalized):
        label = match.group(1).lower()
        spans.append((label, match.start(), match.end()))

    values: dict[str, str | None] = {"1": None, "2": None, "3": None, "4a": None, "4b": None, "4c": None, "4d": None, "5": None, "7": None}
    debug_spans: dict[str, str] = {}

    for idx, (label, start, end) in enumerate(spans):
        next_start = spans[idx + 1][1] if idx + 1 < len(spans) else len(normalized)
        chunk = normalized[end:next_start].strip(" 	:.-")
        chunk = re.sub(r"\s+", " ", chunk).strip()
        if not chunk:
            continue
        if values.get(label):
            values[label] = f"{values[label]} {chunk}".strip()
        else:
            values[label] = chunk
        debug_spans[label] = f"{start}:{next_start}"

    return values, debug_spans


def _is_signature_present(value: str | None, full_text: str) -> tuple[bool, str | None]:
    checks = [value or "", full_text]
    for item in checks:
        if re.search(r"[A-Za-zÅÄÖåäö]{2,}\s+[A-Za-zÅÄÖåäö]{2,}", item):
            return True, "handwritten present"
    return False, None


def _build_structured_fields(parsed: dict[str, Any], label_values: dict[str, str | None], signature_note: str | None, provider: str, ocr_text: str, label_spans: dict[str, str], warnings: list[str]) -> dict[str, Any]:
    return {
        "fields": {
            "1_last_name": parsed.get("surname"),
            "2_first_names": parsed.get("givenNames"),
            "3_birth_date": label_values.get("3") or parsed.get("dateOfBirth"),
            "4a_issue_date": label_values.get("4a") or parsed.get("dateIssued"),
            "4b_expiry_date": label_values.get("4b") or parsed.get("dateExpiry"),
            "4c_issuing_authority": parsed.get("issuer"),
            "4d_personal_number": parsed.get("idReferenceNumber"),
            "5_license_number": parsed.get("personalNumber"),
            "7_signature_present": bool(parsed.get("signaturePresent", False)),
            "7_signature_note": signature_note,
        },
        "raw": {
            "provider": provider,
            "ocr_text": ocr_text,
            "confidence": None,
        },
        "debug": {
            "label_spans": label_spans,
            "warnings": warnings,
        },
    }


def _extract_swedish_id_fields_with_debug(text: str) -> dict[str, Any]:
    parsed = _extract_swedish_id_fields(text)
    label_values, label_spans = _extract_label_pairs(text)

    if label_values.get("1"):
        parsed["surname"] = _clean_field_value(label_values["1"])
    if label_values.get("2"):
        parsed["givenNames"] = sanitize_given_names(label_values["2"])
    if label_values.get("3"):
        parsed["dateOfBirth"] = _normalize_date(label_values["3"]) or parsed.get("dateOfBirth")
    if label_values.get("4a"):
        parsed["dateIssued"] = _normalize_date(label_values["4a"]) or parsed.get("dateIssued")
    if label_values.get("4b"):
        parsed["dateExpiry"] = _normalize_date(label_values["4b"]) or parsed.get("dateExpiry")
    if label_values.get("4c"):
        parsed["issuer"] = _clean_field_value(label_values["4c"])
    if label_values.get("4d"):
        parsed["idReferenceNumber"] = _clean_field_value(label_values["4d"])
    if label_values.get("5"):
        parsed["personalNumber"] = _normalize_personal_number(label_values["5"]) or _clean_field_value(label_values["5"])

    signature_present, signature_note = _is_signature_present(label_values.get("7"), text)
    parsed["signaturePresent"] = signature_present
    parsed["signatureNote"] = signature_note

    warnings: list[str] = []
    for needed in ("1", "2", "3", "4a", "4b", "4c", "4d", "5"):
        if not label_values.get(needed):
            warnings.append(f"missing_label_{needed}")

    parsed["structured"] = _build_structured_fields(parsed, label_values, signature_note, "tesseract", text, label_spans, warnings)
    return parsed


def _get_vision_client() -> Any:
    if vision is None:
        raise RuntimeError("google-cloud-vision is not installed")

    global _vision_client
    if _vision_client is None:
        with _vision_client_lock:
            if _vision_client is None:
                _vision_client = vision.ImageAnnotatorClient()
    return _vision_client


def _scan_with_vision(image_bytes: bytes) -> dict[str, Any]:
    try:
        import cv2
        import numpy as np
    except Exception as exc:
        raise RuntimeError(f"Missing OCR dependencies for Vision preprocessing: {exc}") from exc

    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    image = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if image is None:
        raise RuntimeError("Could not decode image for Vision OCR")

    def rotate_image(input_image: Any, degrees: int) -> Any:
        if degrees == 90:
            return cv2.rotate(input_image, cv2.ROTATE_90_CLOCKWISE)
        if degrees == 180:
            return cv2.rotate(input_image, cv2.ROTATE_180)
        if degrees == 270:
            return cv2.rotate(input_image, cv2.ROTATE_90_COUNTERCLOCKWISE)
        return input_image

    def orientation_score(raw_text: str, parsed: dict[str, Any]) -> float:
        text_l = raw_text.lower()
        anchor_hits = sum(1 for token in ("körkort", "korkort", "sverige", "transportstyrelsen", "4a", "4b", "4c", "4d") if token in text_l)
        parsed_hits = sum(1 for key in ("surname", "givenNames", "dateIssued", "dateExpiry", "issuer", "idReferenceNumber", "personalNumber") if parsed.get(key))
        return (anchor_hits * 4.0) + (parsed_hits * 2.0)

    client = _get_vision_client()
    best: dict[str, Any] | None = None

    for rotation in (0, 90, 180, 270):
        rotated = rotate_image(image, rotation)
        ok, encoded = cv2.imencode('.jpg', rotated)
        if not ok:
            continue
        gimg = vision.Image(content=encoded.tobytes())
        response = client.document_text_detection(image=gimg)
        if response.error.message:
            raise RuntimeError(f"Vision OCR failed: {response.error.message}")

        raw_text = (response.full_text_annotation.text or "").strip()
        parsed = _extract_swedish_id_fields_with_debug(raw_text)
        parsed_struct = parsed.get("structured") or {}
        if isinstance(parsed_struct, dict):
            parsed_struct.setdefault("raw", {})
            parsed_struct["raw"]["provider"] = "vision"

        score = orientation_score(raw_text, parsed)
        candidate = {"score": score, "rotation": rotation, "raw_text": raw_text, "parsed": parsed}
        if best is None or candidate["score"] > best["score"]:
            best = candidate

    if best is None:
        raise RuntimeError("Vision OCR failed to produce any candidate result")

    parsed = best["parsed"]
    parsed["rotation"] = best["rotation"]
    parsed["rawText"] = best["raw_text"]
    parsed["photoBase64"] = base64.b64encode(image_bytes).decode("utf-8")
    return parsed

def ID_Scanner(image_path: str) -> dict[str, Any]:
    try:
        import cv2
        import pytesseract
    except Exception as exc:
        raise RuntimeError(f'Missing OCR dependencies: {exc}') from exc

    image = cv2.imread(image_path)
    if image is None:
        raise RuntimeError('Could not read image file')

    def preprocess_for_ocr(input_image: Any) -> Any:
        gray = cv2.cvtColor(input_image, cv2.COLOR_BGR2GRAY)
        _, thresholded = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        return thresholded

    def rotate_image(input_image: Any, degrees: int) -> Any:
        if degrees == 90:
            return cv2.rotate(input_image, cv2.ROTATE_90_CLOCKWISE)
        if degrees == 180:
            return cv2.rotate(input_image, cv2.ROTATE_180)
        if degrees == 270:
            return cv2.rotate(input_image, cv2.ROTATE_90_COUNTERCLOCKWISE)
        return input_image

    def orientation_score(raw_text: str, confidence: float, parsed: dict[str, Any]) -> float:
        text_l = raw_text.lower()
        anchor_hits = sum(1 for token in ("körkort", "korkort", "sverige", "transportstyrelsen", "4a", "4b", "4c", "4d") if token in text_l)
        parsed_hits = sum(1 for key in ("surname", "givenNames", "dateIssued", "dateExpiry", "issuer", "idReferenceNumber", "personalNumber") if parsed.get(key))
        return (anchor_hits * 4.0) + (parsed_hits * 2.0) + (confidence / 25.0)

    best: dict[str, Any] | None = None

    for rotation in (0, 90, 180, 270):
        rotated = rotate_image(image, rotation)
        thresholded = preprocess_for_ocr(rotated)
        raw_text = pytesseract.image_to_string(thresholded, lang='swe+eng')
        parsed = _extract_swedish_id_fields_with_debug(raw_text)

        table_text = pytesseract.image_to_string(thresholded, lang='swe+eng', config='--psm 6')
        table_parsed = _extract_swedish_id_fields_with_debug(table_text)

        if not parsed.get('categories') and table_parsed.get('categories'):
            parsed['categories'] = table_parsed['categories']
        if not parsed.get('licenseClasses') and table_parsed.get('licenseClasses'):
            parsed['licenseClasses'] = table_parsed['licenseClasses']
        if not parsed.get('backTableRaw') and table_parsed.get('backTableRaw'):
            parsed['backTableRaw'] = table_parsed['backTableRaw']

        confidence_data = pytesseract.image_to_data(thresholded, lang='swe+eng', output_type=pytesseract.Output.DICT)
        conf_values = [float(v) for v in confidence_data.get('conf', []) if str(v) not in {'-1', ''}]
        avg_confidence = sum(conf_values) / len(conf_values) if conf_values else 0.0

        score = orientation_score(raw_text, avg_confidence, parsed)
        candidate = {
            'score': score,
            'rotation': rotation,
            'raw_text': raw_text.strip(),
            'parsed': parsed,
        }

        if best is None or candidate['score'] > best['score']:
            best = candidate

    if best is None:
        raise RuntimeError('OCR failed to produce any candidate result')

    parsed = best['parsed']
    parsed['rotation'] = best['rotation']

    with open(image_path, 'rb') as image_file:
        parsed['photoBase64'] = base64.b64encode(image_file.read()).decode('utf-8')

    parsed['rawText'] = best['raw_text']
    return parsed


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_text(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", text.lower()).strip()


def phrase_in_text(text: str, phrase: str) -> bool:
    normalized_text = normalize_text(text)
    normalized_phrase = normalize_text(phrase)
    if not normalized_text or not normalized_phrase:
        return False
    pattern = rf"(?<![a-z0-9]){re.escape(normalized_phrase)}(?![a-z0-9])"
    return re.search(pattern, normalized_text) is not None




def default_map_config() -> dict[str, Any]:
    return {
        "version": 1,
        "updatedAt": utc_now_iso(),
        "maps": {
            "apartment": {"entities": []},
            "city": {"entities": []},
        },
    }


def read_map_config() -> dict[str, Any]:
    if not SCENARIO_PATH.exists():
        default = default_map_config()
        return write_map_config(default)

    try:
        with SCENARIO_PATH.open("r", encoding="utf-8") as fh:
            payload = json.load(fh)
    except Exception:
        default = default_map_config()
        return write_map_config(default)

    return validate_map_config(payload)


def validate_map_config(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Map config must be a JSON object")

    version = payload.get("version", 1)
    maps = payload.get("maps")

    if not isinstance(maps, dict):
        raise HTTPException(status_code=400, detail="Map config missing maps")

    entity_ids: set[str] = set()
    normalized_maps: dict[str, Any] = {}

    for map_kind in ("apartment", "city"):
        map_payload = maps.get(map_kind, {"entities": []})
        entities = map_payload.get("entities") if isinstance(map_payload, dict) else None
        if not isinstance(entities, list):
            raise HTTPException(status_code=400, detail=f"{map_kind}.entities must be an array")

        normalized_entities: list[dict[str, Any]] = []
        for index, entity in enumerate(entities):
            if not isinstance(entity, dict):
                raise HTTPException(status_code=400, detail=f"{map_kind}.entities[{index}] must be an object")

            entity_id = entity.get("id")
            entity_type = entity.get("type")
            if not isinstance(entity_id, str) or not entity_id:
                raise HTTPException(status_code=400, detail=f"{map_kind}.entities[{index}].id is required")
            if entity_id in entity_ids:
                raise HTTPException(status_code=400, detail=f"Duplicate entity id: {entity_id}")
            entity_ids.add(entity_id)

            if entity_type not in {"officer", "car"}:
                raise HTTPException(status_code=400, detail=f"Invalid entity type for {entity_id}")

            normalized_entities.append(entity)

        normalized_maps[map_kind] = {"entities": normalized_entities}

    return {
        "version": version,
        "updatedAt": payload.get("updatedAt") if isinstance(payload.get("updatedAt"), str) else utc_now_iso(),
        "maps": normalized_maps,
    }


def write_map_config(payload: dict[str, Any]) -> dict[str, Any]:
    config = validate_map_config(payload)
    config["updatedAt"] = utc_now_iso()

    SCENARIO_PATH.parent.mkdir(parents=True, exist_ok=True)
    temp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile("w", delete=False, dir=str(SCENARIO_PATH.parent), encoding="utf-8") as tmp:
            json.dump(config, tmp, ensure_ascii=False, indent=2)
            tmp.write("\n")
            temp_path = Path(tmp.name)

        temp_path.replace(SCENARIO_PATH)
    except Exception as exc:
        logger.exception("Failed saving map config to %s", SCENARIO_PATH)
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Failed to persist map config") from exc

    return config


@dataclass
class HandsfreeStatus:
    state: str = "idle"
    listening: bool = False
    transmitting: bool = False
    last_transcript: str = ""
    last_heard_at: str | None = None
    last_state_change_at: str | None = None
    error: str | None = None
    started_at: str | None = None
    stopped_at: str | None = None
    audio_level: float = 0.0


@dataclass
class HandsfreePhraseConfig:
    start_phrase: str = DEFAULT_START_PHRASE
    end_phrase: str = DEFAULT_END_PHRASE


class HandsfreeConfigManager:
    def __init__(self, path: Path) -> None:
        self._path = path
        self._lock = threading.Lock()
        self._config = HandsfreePhraseConfig()
        self._load()

    def get(self) -> HandsfreePhraseConfig:
        with self._lock:
            return HandsfreePhraseConfig(
                start_phrase=self._config.start_phrase,
                end_phrase=self._config.end_phrase,
            )

    def set(self, start_phrase: str, end_phrase: str) -> HandsfreePhraseConfig:
        normalized_start = normalize_text(start_phrase)
        normalized_end = normalize_text(end_phrase)
        if not normalized_start or not normalized_end:
            raise HTTPException(status_code=400, detail="startPhrase and endPhrase are required")

        with self._lock:
            self._config = HandsfreePhraseConfig(start_phrase=normalized_start, end_phrase=normalized_end)
            self._persist_locked()
            return HandsfreePhraseConfig(
                start_phrase=self._config.start_phrase,
                end_phrase=self._config.end_phrase,
            )

    def as_payload(self) -> dict[str, str]:
        cfg = self.get()
        return {
            "startPhrase": cfg.start_phrase,
            "endPhrase": cfg.end_phrase,
        }

    def _load(self) -> None:
        if not self._path.exists():
            return

        try:
            with self._path.open("r", encoding="utf-8") as fh:
                payload = json.load(fh)
        except Exception:
            logger.exception("Failed reading handsfree phrase config from %s", self._path)
            return

        if not isinstance(payload, dict):
            return

        start_phrase = normalize_text(str(payload.get("startPhrase") or payload.get("start_phrase") or ""))
        end_phrase = normalize_text(str(payload.get("endPhrase") or payload.get("end_phrase") or ""))

        if start_phrase and end_phrase:
            self._config = HandsfreePhraseConfig(start_phrase=start_phrase, end_phrase=end_phrase)

    def _persist_locked(self) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        temp_path: Path | None = None
        payload = {
            "startPhrase": self._config.start_phrase,
            "endPhrase": self._config.end_phrase,
            "updatedAt": utc_now_iso(),
        }

        try:
            with tempfile.NamedTemporaryFile("w", delete=False, dir=str(self._path.parent), encoding="utf-8") as tmp:
                json.dump(payload, tmp, ensure_ascii=False, indent=2)
                tmp.write("\n")
                temp_path = Path(tmp.name)

            temp_path.replace(self._path)
        except Exception as exc:
            logger.exception("Failed writing handsfree phrase config to %s", self._path)
            if temp_path and temp_path.exists():
                temp_path.unlink(missing_ok=True)
            raise HTTPException(status_code=500, detail="Failed to persist handsfree config") from exc


class EventBroker:
    def __init__(self) -> None:
        self._subscribers: set[queue.Queue[dict[str, Any]]] = set()
        self._lock = threading.Lock()

    def subscribe(self) -> queue.Queue[dict[str, Any]]:
        q: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=100)
        with self._lock:
            self._subscribers.add(q)
        return q

    def unsubscribe(self, q: queue.Queue[dict[str, Any]]) -> None:
        with self._lock:
            self._subscribers.discard(q)

    def publish(self, event: dict[str, Any]) -> None:
        with self._lock:
            subscribers = list(self._subscribers)

        for q in subscribers:
            try:
                q.put_nowait(event)
            except queue.Full:
                _ = q.get_nowait()
                q.put_nowait(event)


class HandsfreeEngine:
    def __init__(self, broker: EventBroker, config_manager: HandsfreeConfigManager) -> None:
        self._broker = broker
        self._config_manager = config_manager
        self._status = HandsfreeStatus(last_state_change_at=utc_now_iso())
        self._lock = threading.Lock()
        self._running = False
        self._thread: threading.Thread | None = None
        self._browser_running = False

    def status(self) -> dict[str, Any]:
        with self._lock:
            payload = asdict(self._status)
        payload["updated_at"] = utc_now_iso()
        payload.update(self._config_manager.as_payload())
        return payload

    def start(self) -> dict[str, Any]:
        with self._lock:
            if self._running:
                return asdict(self._status)
            self._browser_running = False
            self._running = True
            self._status.listening = True
            self._status.started_at = utc_now_iso()
            self._status.stopped_at = None
            self._set_state_locked("listening")
            self._clear_error_locked()

        self._thread = threading.Thread(target=self._listen_loop, daemon=True)
        self._thread.start()
        self._publish_status()
        return self.status()

    def stop(self) -> dict[str, Any]:
        with self._lock:
            self._running = False
            self._browser_running = False
            self._status.listening = False
            self._status.transmitting = False
            self._status.audio_level = 0.0
            self._status.stopped_at = utc_now_iso()
            self._set_state_locked("idle")

        self._publish_status()
        return self.status()

    def start_browser_session(self) -> dict[str, Any]:
        with self._lock:
            self._running = False
            self._browser_running = True
            self._status.listening = True
            self._status.transmitting = False
            self._status.audio_level = 0.0
            self._status.started_at = utc_now_iso()
            self._status.stopped_at = None
            self._set_state_locked("listening")
            self._clear_error_locked()

        self._publish_status()
        return self.status()

    def stop_browser_session(self) -> dict[str, Any]:
        with self._lock:
            self._browser_running = False
            self._running = False
            self._status.listening = False
            self._status.transmitting = False
            self._status.audio_level = 0.0
            self._status.stopped_at = utc_now_iso()
            self._set_state_locked("idle")

        self._publish_status()
        return self.status()

    def process_browser_transcript(self, text: str) -> dict[str, Any]:
        transcript = text.strip()
        if not transcript:
            return self.status()

        normalized = normalize_text(transcript)
        if not normalized:
            return self.status()

        with self._lock:
            active = self._running or self._browser_running
            transmitting = self._status.transmitting

        if not active:
            return self.status()

        self._set_transcript(transcript)
        config = self._config_manager.get()

        if (not transmitting) and phrase_in_text(normalized, config.start_phrase):
            self._set_triggered()
        elif transmitting and phrase_in_text(normalized, config.end_phrase):
            self._set_ended()

        return self.status()

    def _set_state_locked(self, state: str) -> None:
        self._status.state = state
        self._status.last_state_change_at = utc_now_iso()

    def _clear_error_locked(self) -> None:
        self._status.error = None

    def _set_error(self, message: str) -> None:
        with self._lock:
            self._status.error = message
            self._status.listening = False
            self._status.transmitting = False
            self._running = False
            self._set_state_locked("error")
        self._publish_status()

    def _set_transcript(self, text: str) -> None:
        with self._lock:
            self._status.last_transcript = text
            self._status.last_heard_at = utc_now_iso()
        self._publish_status()

    def _set_audio_level(self, level: float) -> None:
        with self._lock:
            self._status.audio_level = round(max(0.0, min(1.0, level)), 3)

    def _set_triggered(self) -> None:
        with self._lock:
            self._status.transmitting = True
            self._set_state_locked("triggered")
        self._publish_status()

        # Keep a tiny visible triggered phase, but minimize latency to TX.
        time.sleep(0.03)

        with self._lock:
            if (self._running or self._browser_running) and self._status.transmitting:
                self._set_state_locked("transmitting")
        self._publish_status()

    def _set_ended(self) -> None:
        with self._lock:
            self._status.transmitting = False
            self._set_state_locked("ended")
        self._publish_status()

        time.sleep(0.08)

        with self._lock:
            if self._running or self._browser_running:
                self._set_state_locked("listening")
        self._publish_status()

    def _publish_status(self) -> None:
        payload = {"type": "status", "payload": self.status(), "ts": utc_now_iso()}
        self._broker.publish(payload)

    def _listen_loop(self) -> None:
        try:
            import numpy as np
            import sounddevice as sd
            from faster_whisper import WhisperModel
        except Exception as exc:
            self._set_error(f"Dependency error: {exc}")
            return

        try:
            model = WhisperModel("small", device="cpu", compute_type="int8")
        except Exception as exc:
            self._set_error(f"Model load failed: {exc}")
            return

        sample_rate = 16_000
        block_duration = 0.25
        block_size = int(sample_rate * block_duration)
        detection_seconds = 1.0
        target_chunks = int(detection_seconds / block_duration)
        audio_q: queue.Queue[Any] = queue.Queue(maxsize=200)

        def callback(indata: Any, frames: int, time_info: Any, status: Any) -> None:
            if status:
                pass
            mono = indata[:, 0].copy()
            rms = float(np.sqrt(np.mean(np.square(mono))))
            self._set_audio_level(min(rms * 8, 1.0))
            try:
                audio_q.put_nowait(mono)
            except queue.Full:
                _ = audio_q.get_nowait()
                audio_q.put_nowait(mono)

        try:
            with sd.InputStream(
                samplerate=sample_rate,
                channels=1,
                dtype="float32",
                callback=callback,
                blocksize=block_size,
            ):
                while True:
                    with self._lock:
                        if not self._running:
                            break
                        transmitting = self._status.transmitting

                    chunks: list[Any] = []
                    for _ in range(target_chunks):
                        try:
                            chunk = audio_q.get(timeout=0.6)
                            chunks.append(chunk)
                        except queue.Empty:
                            chunks = []
                            break

                    if not chunks:
                        continue

                    audio_block = np.concatenate(chunks).astype("float32")
                    if float(np.max(np.abs(audio_block))) < 0.01:
                        continue

                    segments, _info = model.transcribe(
                        audio_block,
                        language="en",
                        beam_size=1,
                        vad_filter=True,
                        condition_on_previous_text=False,
                        no_speech_threshold=0.6,
                    )
                    heard_text = "".join([s.text for s in segments]).strip()
                    normalized = normalize_text(heard_text)

                    if not normalized:
                        continue

                    self._set_transcript(heard_text)
                    config = self._config_manager.get()

                    if (not transmitting) and phrase_in_text(normalized, config.start_phrase):
                        self._set_triggered()
                    elif transmitting and phrase_in_text(normalized, config.end_phrase):
                        self._set_ended()

        except Exception as exc:
            self._set_error(f"Audio stream failed: {exc}")
            return

        with self._lock:
            if self._status.state != "error":
                self._status.listening = False
                self._status.transmitting = False
                self._status.audio_level = 0.0
                self._set_state_locked("idle")
        self._publish_status()


@dataclass
class TranslatorStatus:
    running: bool = False
    state: str = "idle"
    device: str | None = None
    session_id: str | None = None
    started_at: str | None = None
    stopped_at: str | None = None
    last_error: str | None = None
    last_transcript: str = ""
    last_language: str | None = None
    last_translation: str | None = None
    segments_total: int = 0
    foreign_segments_total: int = 0
    transcript_path: str | None = None
    foreign_path: str | None = None


class TranslatorEngine:
    def __init__(self, broker: EventBroker) -> None:
        self._broker = broker
        self._lock = threading.Lock()
        self._status = TranslatorStatus()
        self._running = False
        self._thread: threading.Thread | None = None
        self._browser_running = False
        self._selected_device: str | int | None = None
        self._segments: list[dict[str, Any]] = []

    def _publish(self, event_type: str, payload: dict[str, Any]) -> None:
        self._broker.publish({"type": event_type, "payload": payload, "ts": utc_now_iso()})

    def status(self) -> dict[str, Any]:
        with self._lock:
            return {**asdict(self._status), "updated_at": utc_now_iso()}

    def list_devices(self) -> list[dict[str, Any]]:
        try:
            import sounddevice as sd
            devices = sd.query_devices()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed listing audio devices: {exc}") from exc

        payload: list[dict[str, Any]] = []
        for idx, device in enumerate(devices):
            if int(device.get("max_input_channels", 0)) <= 0:
                continue
            payload.append({
                "id": str(idx),
                "name": str(device.get("name", f"Input {idx}")),
                "maxInputChannels": int(device.get("max_input_channels", 0)),
                "defaultSampleRate": float(device.get("default_samplerate", 16000)),
            })
        return payload

    def start(self, device: str | None = None) -> dict[str, Any]:
        with self._lock:
            if self._running:
                return self.status()
            session_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            self._running = True
            self._selected_device = device if device not in (None, "") else None
            self._segments = []
            self._status = TranslatorStatus(
                running=True,
                state="listening",
                device=self._selected_device if isinstance(self._selected_device, str) else (str(self._selected_device) if self._selected_device is not None else "default"),
                session_id=session_id,
                started_at=utc_now_iso(),
            )

        self._thread = threading.Thread(target=self._listen_loop, daemon=True)
        self._thread.start()
        self._publish("translator_status", self.status())
        return self.status()

    def stop(self) -> dict[str, Any]:
        with self._lock:
            self._running = False
            if self._status.running:
                self._status.running = False
                self._status.state = "stopping"

        self._publish("translator_status", self.status())
        return self.status()

    def _set_error(self, message: str) -> None:
        with self._lock:
            self._running = False
            self._status.running = False
            self._status.state = "error"
            self._status.last_error = message
            self._status.stopped_at = utc_now_iso()
        self._publish("translator_status", self.status())

    def _finalize_files(self) -> None:
        with self._lock:
            session_id = self._status.session_id
            segments = list(self._segments)

        if not session_id:
            return

        session_dir = TRANSLATOR_STATE_DIR / session_id
        session_dir.mkdir(parents=True, exist_ok=True)

        transcript_path = session_dir / "transcript.txt"
        foreign_path = session_dir / "foreign_segments.txt"

        transcript_lines: list[str] = []
        foreign_lines: list[str] = []
        for segment in segments:
            line = f"[{segment['ts']}] ({segment['language']}) {segment['text']}"
            if segment.get("translation"):
                line = f"{line}\n  → EN: {segment['translation']}"
            transcript_lines.append(line)
            if segment.get("is_foreign"):
                foreign_lines.append(line)

        transcript_path.write_text("\n".join(transcript_lines), encoding="utf-8")
        foreign_path.write_text("\n".join(foreign_lines), encoding="utf-8")

        latest_meta = {
            "sessionId": session_id,
            "transcriptPath": str(transcript_path),
            "foreignPath": str(foreign_path),
            "segments": len(segments),
            "foreignSegments": len(foreign_lines),
            "updatedAt": utc_now_iso(),
        }
        (TRANSLATOR_STATE_DIR / "latest_session.json").write_text(json.dumps(latest_meta, ensure_ascii=False, indent=2), encoding="utf-8")

        with self._lock:
            self._status.transcript_path = str(transcript_path)
            self._status.foreign_path = str(foreign_path)

    def _listen_loop(self) -> None:
        try:
            import numpy as np
            import sounddevice as sd
            from faster_whisper import WhisperModel
        except Exception as exc:
            self._set_error(f"Dependency error: {exc}")
            return

        try:
            model = WhisperModel("small", device="cpu", compute_type="int8")
        except Exception as exc:
            self._set_error(f"Model load failed: {exc}")
            return

        sample_rate = 16_000
        block_duration = 0.5
        block_size = int(sample_rate * block_duration)
        chunk_seconds = 2.0
        target_chunks = int(chunk_seconds / block_duration)
        audio_q: queue.Queue[Any] = queue.Queue(maxsize=300)

        def callback(indata: Any, frames: int, time_info: Any, status: Any) -> None:
            mono = indata[:, 0].copy()
            try:
                audio_q.put_nowait(mono)
            except queue.Full:
                _ = audio_q.get_nowait()
                audio_q.put_nowait(mono)

        device = self._selected_device
        if isinstance(device, str) and device.isdigit():
            device = int(device)

        try:
            with sd.InputStream(samplerate=sample_rate, channels=1, dtype="float32", callback=callback, blocksize=block_size, device=device):
                while True:
                    with self._lock:
                        if not self._running:
                            break

                    chunks: list[Any] = []
                    for _ in range(target_chunks):
                        try:
                            chunks.append(audio_q.get(timeout=0.8))
                        except queue.Empty:
                            chunks = []
                            break

                    if not chunks:
                        continue

                    audio_block = np.concatenate(chunks).astype("float32")
                    peak = float(np.max(np.abs(audio_block)))
                    if peak < 0.012:
                        continue

                    segments, info = model.transcribe(
                        audio_block,
                        beam_size=1,
                        vad_filter=True,
                        condition_on_previous_text=False,
                        no_speech_threshold=0.55,
                    )
                    text = " ".join((s.text or "").strip() for s in segments).strip()
                    if not text:
                        continue

                    language = (getattr(info, "language", None) or "unknown").lower()
                    is_foreign = language in {"hi", "ar"}
                    translation: str | None = None
                    translation_error: str | None = None
                    if is_foreign:
                        translation, translation_error = _translate_text(text, source_lang=language, target_lang="en")

                    segment_payload = {
                        "ts": utc_now_iso(),
                        "text": text,
                        "language": language,
                        "is_foreign": is_foreign,
                        "translation": translation,
                    }
                    if translation_error:
                        segment_payload["translation_error"] = translation_error

                    with self._lock:
                        self._segments.append(segment_payload)
                        self._status.last_transcript = text
                        self._status.last_language = language
                        self._status.last_translation = translation
                        self._status.segments_total = len(self._segments)
                        self._status.foreign_segments_total = sum(1 for item in self._segments if item.get("is_foreign"))

                    self._publish("translator_segment", segment_payload)
                    self._publish("translator_status", self.status())
        except Exception as exc:
            self._set_error(f"Audio stream failed: {exc}")
            return

        with self._lock:
            self._status.running = False
            self._status.state = "idle"
            self._status.stopped_at = utc_now_iso()

        self._finalize_files()
        self._publish("translator_status", self.status())


def _guess_language(text: str) -> str:
    if re.search(r"[\u0600-\u06FF]", text):
        return "ar"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"

    lowered = text.lower()
    hindi_tokens = ("namaste", "shukriya", "aap", "hai", "nahi", "kaise")
    arabic_tokens = ("salam", "marhaba", "shukran", "habibi", "allah")
    if any(token in lowered for token in hindi_tokens):
        return "hi"
    if any(token in lowered for token in arabic_tokens):
        return "ar"
    return "en"


def _get_translate_client() -> Any:
    global _translate_client
    if _translate_client is not None:
        return _translate_client

    if translate is None:
        raise RuntimeError("google-cloud-translate is not installed")

    with _translate_client_lock:
        if _translate_client is not None:
            return _translate_client
        _translate_client = translate.TranslationServiceClient()
        return _translate_client


def _translate_text(text: str, source_lang: str, target_lang: str = "en") -> tuple[str | None, str | None]:
    if not text.strip() or source_lang == target_lang:
        return text, None

    project_id = (os.getenv("GOOGLE_CLOUD_PROJECT") or "").strip()
    if not project_id:
        return None, "google_project_missing"

    try:
        client = _get_translate_client()
        parent = f"projects/{project_id}/locations/{_TRANSLATE_LOCATION}"
        response = client.translate_text(
            request={
                "parent": parent,
                "contents": [text],
                "mime_type": "text/plain",
                "source_language_code": source_lang,
                "target_language_code": target_lang,
            }
        )
        translated_texts = [item.translated_text.strip() for item in response.translations if (item.translated_text or "").strip()]
        if translated_texts:
            return " ".join(translated_texts), None
        return None, "google_translate_empty"
    except Exception as exc:
        return None, f"google_translate_failed:{type(exc).__name__}:{exc}"


def _first_payload_value(payload: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        value = payload.get(key)
        if value is not None:
            return value
    return None


def _coerce_positive_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def _language_hints_from_payload(payload: dict[str, Any]) -> list[str]:
    raw = _first_payload_value(payload, "languageHints", "language_hints", "languageCodes", "language_codes")
    if isinstance(raw, str):
        raw_values = [part.strip() for part in raw.split(",")]
    elif isinstance(raw, list):
        raw_values = [str(part).strip() for part in raw]
    else:
        raw_values = []

    normalized = [value for value in raw_values if value]
    if normalized:
        return normalized

    single = _first_payload_value(payload, "language", "languageCode", "language_code")
    if isinstance(single, str) and single.strip():
        return [single.strip()]
    return []


def _normalize_stt_error_payload(stt_result: dict[str, Any]) -> dict[str, Any]:
    error = stt_result.get("error")
    if not isinstance(error, dict):
        return stt_result

    message = str(error.get("message") or "")
    upper = message.upper()
    if (error.get("code") == "provider_call_failed") and ("IAM_PERMISSION_DENIED" in upper or "CONSUMER_INVALID" in upper):
        normalized = dict(stt_result)
        normalized_error = dict(error)
        normalized_error["code"] = "permission_denied"
        normalized_error["retryable"] = False
        details = normalized_error.get("details")
        if not isinstance(details, dict):
            details = {}
        details["hint"] = "Use ADC/OAuth (gcloud application-default login or service account); API-key auth is typically rejected for v2 recognize."
        normalized_error["details"] = details
        normalized["error"] = normalized_error
        return normalized

    return stt_result


def _build_translator_segment(
    text: str,
    *,
    ts: str | None = None,
    source: str = "browser",
    speaker_role: str = "OFFICER",
    primary_lang: str = "en-US",
    alt_langs: list[str] | None = None,
) -> dict[str, Any]:
    language = _guess_language(text)
    is_foreign = language in {"hi", "ar"}
    translation: str | None = None
    translation_error: str | None = None
    normalized_role = "SUSPECT" if str(speaker_role).upper() == "SUSPECT" else "OFFICER"
    normalized_primary = "hi-IN" if str(primary_lang).lower().startswith("hi") else "en-US"
    normalized_alts = ["en-US", "hi-IN"]
    if isinstance(alt_langs, list):
        seen: set[str] = set()
        normalized_alts = []
        for value in alt_langs:
            lang = str(value or "").strip()
            if not lang or lang in seen:
                continue
            seen.add(lang)
            normalized_alts.append(lang)
        if "en-US" not in seen:
            normalized_alts.append("en-US")
        if "hi-IN" not in seen:
            normalized_alts.append("hi-IN")

    if normalized_role == "SUSPECT" and is_foreign:
        translation, translation_error = _translate_text(text, source_lang=language, target_lang="en")
        # Keep companion Translation panel populated even when cloud translation
        # is unavailable (e.g. missing GOOGLE_CLOUD_PROJECT).
        if not translation:
            translation = text

    payload = {
        "ts": ts or utc_now_iso(),
        "text": text,
        "language": language,
        "is_foreign": is_foreign,
        "translation": translation,
        "source": source,
        "speakerRole": normalized_role,
        "primaryLang": normalized_primary,
        "altLangs": normalized_alts,
    }
    if translation_error:
        payload["translation_error"] = translation_error
    return payload


browser_translator_state: dict[str, Any] = {
    "running": False,
    "sessionId": None,
    "segments": [],
    "foreignSegments": 0,
    "transcriptPath": None,
    "foreignPath": None,
    "startedAt": None,
    "stoppedAt": None,
    "lastTranscript": "",
    "lastLanguage": None,
    "lastTranslation": None,
}


handsfree_browser_state: dict[str, Any] = {
    "running": False,
    "sessionId": None,
    "startedAt": None,
    "stoppedAt": None,
    "chunksProcessed": 0,
    "lastTranscript": "",
    "lastError": None,
}


_startup_preflight_or_exit()

broker = EventBroker()
translator_broker = EventBroker()
companion_broker = EventBroker()
handsfree_config = HandsfreeConfigManager(HANDSFREE_CONFIG_PATH)
engine = HandsfreeEngine(broker, handsfree_config)
translator_engine = TranslatorEngine(translator_broker)
google_stt_engine = GoogleSTTEngine()
app = FastAPI(title="Police Handsfree Companion", version="0.1.0")


companion_live_sessions: dict[str, dict[str, Any]] = {}
companion_transcription_sessions: dict[str, dict[str, Any]] = {}
companion_speaker_sessions: dict[str, str] = {}
companion_device_sessions: dict[str, dict[str, dict[str, Any]]] = {}
companion_nav_sessions: dict[str, dict[str, dict[str, Any]]] = {}
companion_ui_sessions: dict[str, dict[str, dict[str, Any]]] = {}

companion_id_scan_sessions: dict[str, dict[str, Any]] = {}


def _companion_current_speaker(session_id: str | None = "active") -> str:
    key = _companion_session_key(session_id)
    speaker = str(companion_speaker_sessions.get(key) or "SUBJECT").upper()
    return "OFFICER" if speaker == "OFFICER" else "SUBJECT"


def _companion_set_speaker(session_id: str | None, speaker: str | None) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    normalized = str(speaker or "SUBJECT").upper()
    if normalized not in {"OFFICER", "SUBJECT"}:
        raise HTTPException(status_code=400, detail="speaker must be OFFICER or SUBJECT")
    companion_speaker_sessions[key] = normalized
    return {"sessionId": key, "speaker": normalized}


def _companion_id_scan_state(session_id: str | None = "active") -> dict[str, Any]:
    key = _companion_session_key(session_id)
    return companion_id_scan_sessions.setdefault(key, {
        "sessionId": key,
        "latest": None,
        "history": [],
        "captureRequest": None,
    })


def _companion_device_state(session_id: str | None = "active") -> dict[str, dict[str, Any]]:
    key = _companion_session_key(session_id)
    return companion_device_sessions.setdefault(key, {})


def _companion_nav_state(session_id: str | None = "active") -> dict[str, dict[str, Any]]:
    key = _companion_session_key(session_id)
    return companion_nav_sessions.setdefault(key, {})


def _companion_get_nav(session_id: str | None, device_id: str | None) -> dict[str, Any] | None:
    key = _companion_session_key(session_id)
    device_key = str(device_id or "").strip()
    if not device_key:
        return None
    payload = _companion_nav_state(key).get(device_key)
    if isinstance(payload, dict):
        return dict(payload)
    return None


def _companion_set_nav(session_id: str | None, device_id: str, route: str, *, tab: str | None = None) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    device_key = str(device_id or "").strip()
    if not device_key:
        raise HTTPException(status_code=400, detail="deviceId is required")

    normalized_route = str(route or "").strip() or "/dashboard"
    if not normalized_route.startswith("/"):
        normalized_route = f"/{normalized_route}"

    payload = {
        "sessionId": key,
        "deviceId": device_key,
        "route": normalized_route,
        "tab": str(tab or "").strip() or None,
        "ts": utc_now_iso(),
    }
    _companion_nav_state(key)[device_key] = payload
    return payload


def _companion_ui_state(session_id: str | None = "active") -> dict[str, dict[str, Any]]:
    key = _companion_session_key(session_id)
    return companion_ui_sessions.setdefault(key, {})


def _companion_get_ui(session_id: str | None, device_id: str | None) -> dict[str, Any] | None:
    key = _companion_session_key(session_id)
    device_key = str(device_id or "").strip()
    if not device_key:
        return None
    payload = _companion_ui_state(key).get(device_key)
    if isinstance(payload, dict):
        return dict(payload)
    return None


def _normalize_companion_route(raw_route: str | None) -> str:
    normalized_route = str(raw_route or "").strip() or "/dashboard"
    if not normalized_route.startswith("/"):
        normalized_route = f"/{normalized_route}"
    return normalized_route


def _companion_set_ui(session_id: str | None, device_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    device_key = str(device_id or "").strip()
    if not device_key:
        raise HTTPException(status_code=400, detail="deviceId is required")

    kind = str(payload.get("kind") or "").strip()
    if kind not in {"scroll", "state"}:
        raise HTTPException(status_code=400, detail="kind must be scroll or state")

    normalized_route = _normalize_companion_route(payload.get("route"))

    envelope = {
        "sessionId": key,
        "deviceId": device_key,
        "kind": kind,
        "route": normalized_route,
        "ts": utc_now_iso(),
    }

    container_id = str(payload.get("containerId") or "").strip() or None
    if container_id:
        envelope["containerId"] = container_id

    scroll_top = payload.get("scrollTop")
    if scroll_top is not None:
        try:
            envelope["scrollTop"] = float(scroll_top)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="scrollTop must be numeric")

    state_payload = payload.get("state")
    if isinstance(state_payload, dict):
        envelope["state"] = state_payload

    _companion_ui_state(key)[device_key] = envelope
    return envelope


def _default_companion_nickname(device_id: str) -> str:
    compact = "".join(ch for ch in device_id if ch.isalnum())
    suffix = compact[-6:] if compact else device_id[-6:]
    return f"Companion {suffix}" if suffix else "Companion device"


def _normalize_companion_client_type(client_type: str | None) -> str:
    normalized = str(client_type or "").strip().lower()
    if normalized in {"viewer", "mirror", "spectator", "display"}:
        return "viewer"
    return "phone"


def _serialize_companion_device(device: dict[str, Any]) -> dict[str, Any]:
    return {
        "deviceId": str(device.get("deviceId") or ""),
        "nickname": str(device.get("nickname") or "Companion device"),
        "userAgent": device.get("userAgent"),
        "lastSeen": device.get("lastSeen"),
        "connected": bool(device.get("connected")),
        "clientType": _normalize_companion_client_type(device.get("clientType")),
    }


def _register_companion_device(
    session_id: str | None,
    device_id: str,
    *,
    user_agent: str | None = None,
    connected: bool = True,
    client_type: str | None = None,
) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    device_key = str(device_id).strip()
    if not device_key:
        raise HTTPException(status_code=400, detail="deviceId is required")

    now_iso = utc_now_iso()
    devices = _companion_device_state(key)
    existing = devices.get(device_key) or {}
    nickname = str(existing.get("nickname") or _default_companion_nickname(device_key)).strip() or _default_companion_nickname(device_key)
    normalized_client_type = _normalize_companion_client_type(client_type or existing.get("clientType"))
    entry = {
        "deviceId": device_key,
        "nickname": nickname,
        "userAgent": user_agent or existing.get("userAgent"),
        "lastSeen": now_iso,
        "connected": connected,
        "clientType": normalized_client_type,
    }
    devices[device_key] = entry
    return entry


def _set_companion_device_connection(
    session_id: str | None,
    device_id: str,
    *,
    connected: bool,
) -> dict[str, Any]:
    entry = _register_companion_device(session_id, device_id, connected=connected)
    if not connected:
        entry["lastSeen"] = utc_now_iso()
    return entry


def _touch_companion_device(session_id: str | None, device_id: str) -> None:
    key = _companion_session_key(session_id)
    device_key = str(device_id).strip()
    if not device_key:
        return
    devices = _companion_device_state(key)
    entry = devices.get(device_key)
    if entry is None:
        _register_companion_device(key, device_key, connected=True)
        return
    entry["lastSeen"] = utc_now_iso()
    entry["connected"] = True


def _companion_devices_payload(session_id: str | None = "active", *, client_type: str | None = "phone") -> dict[str, Any]:
    key = _companion_session_key(session_id)
    requested_type = _normalize_companion_client_type(client_type) if client_type is not None else None
    devices = list(_companion_device_state(key).values())
    if requested_type is not None:
        devices = [item for item in devices if _normalize_companion_client_type(item.get("clientType")) == requested_type]
    devices.sort(
        key=lambda item: (
            0 if item.get("connected") else 1,
            str(item.get("lastSeen") or ""),
            str(item.get("nickname") or ""),
        ),
        reverse=False,
    )
    connected = [item for item in devices if item.get("connected")]
    disconnected = [item for item in devices if not item.get("connected")]
    ordered = sorted(connected, key=lambda item: str(item.get("lastSeen") or ""), reverse=True) + sorted(
        disconnected,
        key=lambda item: str(item.get("lastSeen") or ""),
        reverse=True,
    )
    return {
        "sessionId": key,
        "devices": [_serialize_companion_device(item) for item in ordered],
    }


def _data_url_from_bytes(content: bytes, mime_type: str | None = None) -> str:
    detected = (mime_type or "image/jpeg").strip() or "image/jpeg"
    return f"data:{detected};base64,{base64.b64encode(content).decode('utf-8')}"


def _normalize_idscan_payload(
    scan_id: str,
    session_id: str,
    payload: dict[str, Any],
    *,
    image_ref: str,
    uploaded_at: str,
    device_id: str | None = None,
) -> dict[str, Any]:
    id_reference = payload.get("idReference") or payload.get("idReferenceNumber")
    fields = {
        "surname": payload.get("surname"),
        "givenNames": payload.get("givenNames"),
        "dateOfBirth": payload.get("dateOfBirth"),
        "nationality": payload.get("nationality"),
        "sex": payload.get("sex"),
        "dateIssued": payload.get("dateIssued"),
        "dateExpiry": payload.get("dateExpiry"),
        "issuer": payload.get("issuer"),
        "idReference": id_reference,
        "idReferenceNumber": id_reference,
        "personalNumber": payload.get("personalNumber"),
        "categories": payload.get("categories"),
    }
    full_name = " ".join(part for part in [fields.get("givenNames"), fields.get("surname")] if isinstance(part, str) and part.strip()).strip()
    summary_name = full_name or fields.get("surname") or "Unknown subject"
    return {
        "id": scan_id,
        "scanId": scan_id,
        "sessionId": session_id,
        "deviceId": device_id,
        "createdAt": uploaded_at,
        "status": "Clear",
        "alert": False,
        "title": f"ID Verification - {summary_name}",
        "subtitle": "State ID scan during routine stop",
        "fullName": full_name or None,
        "fields": fields,
        "imageRef": image_ref,
        "photoUrl": image_ref,
        "rawText": payload.get("rawText") or "",
        "licenseClasses": payload.get("licenseClasses") or [],
        "backTableRaw": payload.get("backTableRaw") or [],
        "rotation": payload.get("frontRotation") if payload.get("frontRotation") is not None else payload.get("rotation"),
    }


def _publish_companion_event(event_type: str, payload: dict[str, Any], *, session_id: str | None = "active") -> None:
    key = _companion_session_key(session_id)
    envelope = {"sessionId": key, **payload}
    companion_broker.publish({
        "type": event_type,
        "payload": envelope,
        "ts": utc_now_iso(),
    })


def _companion_session_key(session_id: str | None) -> str:
    normalized = (session_id or "active").strip()
    return normalized or "active"


def _companion_turn_from_segment(segment: dict[str, Any]) -> dict[str, Any]:
    source_lang = str(segment.get("language") or segment.get("sourceLang") or "en").lower()
    target_lang = str(segment.get("targetLang") or ("en" if source_lang != "en" else "")).lower()
    speaker_role = "SUSPECT" if str(segment.get("speakerRole") or segment.get("speaker") or "").upper() == "SUSPECT" else "OFFICER"
    translation = str(segment.get("translation") or "") if speaker_role == "SUSPECT" and source_lang != "en" else ""
    return {
        "ts": str(segment.get("ts") or utc_now_iso()),
        "speaker": str(segment.get("speaker") or speaker_role).upper(),
        "speakerRole": speaker_role,
        "sourceLang": source_lang,
        "targetLang": target_lang,
        "primaryLang": str(segment.get("primaryLang") or ("hi-IN" if speaker_role == "SUSPECT" else "en-US")),
        "altLangs": list(segment.get("altLangs") or ["en-US", "hi-IN"]),
        "transcript": str(segment.get("text") or segment.get("transcript") or ""),
        "translation": translation,
    }


def _companion_live_payload(session_id: str | None = "active") -> dict[str, Any]:
    key = _companion_session_key(session_id)
    state = companion_live_sessions.get(key) or {
        "sessionId": key,
        "turns": [],
        "status": "idle",
        "lastUpdated": None,
    }
    return {
        "sessionId": state.get("sessionId") or key,
        "turns": list(state.get("turns") or []),
        "status": state.get("status") or "idle",
        "lastUpdated": state.get("lastUpdated"),
    }


def _companion_transcription_turn_from_payload(payload: dict[str, Any]) -> dict[str, Any]:
    stt = payload.get("stt") if isinstance(payload.get("stt"), dict) else None
    lang = str(
        payload.get("lang")
        or payload.get("language")
        or (stt or {}).get("language")
        or ""
    ).lower()
    return {
        "ts": str(payload.get("ts") or utc_now_iso()),
        "speaker": str(payload.get("speaker") or _companion_current_speaker(payload.get("sessionId") or "active")).upper(),
        "text": str(payload.get("text") or payload.get("transcript") or ""),
        "lang": lang or None,
    }


def _companion_transcription_payload(session_id: str | None = "active") -> dict[str, Any]:
    key = _companion_session_key(session_id)
    state = companion_transcription_sessions.get(key) or {
        "sessionId": key,
        "turns": [],
        "status": "idle",
        "lastUpdated": None,
    }
    return {
        "sessionId": state.get("sessionId") or key,
        "turns": list(state.get("turns") or []),
        "status": state.get("status") or "idle",
        "lastUpdated": state.get("lastUpdated"),
    }


def _companion_publish_transcription_status(status: str, *, session_id: str | None = "active") -> dict[str, Any]:
    key = _companion_session_key(session_id)
    now_iso = utc_now_iso()
    state = companion_transcription_sessions.setdefault(key, {
        "sessionId": key,
        "turns": [],
        "status": status,
        "lastUpdated": now_iso,
    })
    state["sessionId"] = key
    state["status"] = status
    state["lastUpdated"] = now_iso
    payload = _companion_transcription_payload(key)
    companion_broker.publish({
        "type": "transcription:status",
        "payload": payload,
        "ts": now_iso,
    })
    return payload


def _companion_publish_transcription_update(entries: list[dict[str, Any]], *, session_id: str | None = "active", status: str | None = None) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    now_iso = utc_now_iso()
    turns = [_companion_transcription_turn_from_payload(item) for item in entries if str(item.get("text") or item.get("transcript") or "").strip()]
    state = companion_transcription_sessions.setdefault(key, {
        "sessionId": key,
        "turns": [],
        "status": status or "idle",
        "lastUpdated": now_iso,
    })
    state["sessionId"] = key
    state["turns"] = turns
    if status is not None:
        state["status"] = status
    elif not state.get("status"):
        state["status"] = "idle"
    state["lastUpdated"] = now_iso
    payload = _companion_transcription_payload(key)
    companion_broker.publish({
        "type": "transcription:update",
        "payload": payload,
        "ts": now_iso,
    })
    return payload


def _companion_append_transcription_turn(entry: dict[str, Any], *, session_id: str | None = "active", status: str | None = None) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    now_iso = utc_now_iso()
    turn = _companion_transcription_turn_from_payload(entry)
    if not turn["text"].strip():
        return _companion_transcription_payload(key)
    state = companion_transcription_sessions.setdefault(key, {
        "sessionId": key,
        "turns": [],
        "status": status or "idle",
        "lastUpdated": now_iso,
    })
    turns = list(state.get("turns") or [])
    turns.append(turn)
    state["sessionId"] = key
    state["turns"] = turns[-200:]
    if status is not None:
        state["status"] = status
    elif not state.get("status"):
        state["status"] = "idle"
    state["lastUpdated"] = now_iso
    payload = _companion_transcription_payload(key)
    companion_broker.publish({
        "type": "transcription:update",
        "payload": payload,
        "ts": now_iso,
    })
    return payload


def _companion_publish_status(status: str, *, session_id: str | None = "active") -> None:
    key = _companion_session_key(session_id)
    now_iso = utc_now_iso()
    state = companion_live_sessions.setdefault(key, {
        "sessionId": key,
        "turns": [],
        "status": status,
        "lastUpdated": now_iso,
    })
    state["sessionId"] = key
    state["status"] = status
    state["lastUpdated"] = now_iso
    companion_broker.publish({
        "type": "translator:status",
        "payload": _companion_live_payload(key),
        "ts": now_iso,
    })


def _companion_publish_update(segments: list[dict[str, Any]], *, session_id: str | None = "active", status: str | None = None) -> dict[str, Any]:
    key = _companion_session_key(session_id)
    now_iso = utc_now_iso()
    turns = [_companion_turn_from_segment(segment) for segment in segments]
    state = companion_live_sessions.setdefault(key, {
        "sessionId": key,
        "turns": [],
        "status": status or "idle",
        "lastUpdated": now_iso,
    })
    state["sessionId"] = key
    state["turns"] = turns
    if status is not None:
        state["status"] = status
    elif not state.get("status"):
        state["status"] = "idle"
    state["lastUpdated"] = now_iso
    payload = _companion_live_payload(key)
    companion_broker.publish({
        "type": "translator:update",
        "payload": payload,
        "ts": now_iso,
    })
    return payload


_TRANSLATOR_PREFIX = "/police-api/translator"
_STT_PREFIX = "/police-api/stt"


@app.middleware("http")
async def translator_path_prefix_shim(request: Request, call_next):
    path = request.scope.get("path", "")
    if path == _TRANSLATOR_PREFIX or path.startswith(f"{_TRANSLATOR_PREFIX}/"):
        suffix = path[len(_TRANSLATOR_PREFIX):]
        rewritten = f"/translator{suffix}" if suffix else "/translator"
        request.scope["path"] = rewritten
        request.scope["raw_path"] = rewritten.encode("utf-8")
    elif path == _STT_PREFIX or path.startswith(f"{_STT_PREFIX}/"):
        suffix = path[len(_STT_PREFIX):]
        rewritten = f"/stt{suffix}" if suffix else "/stt"
        request.scope["path"] = rewritten
        request.scope["raw_path"] = rewritten.encode("utf-8")
    elif path == "/police-api/companion" or path.startswith("/police-api/companion/"):
        suffix = path[len("/police-api/companion"):]
        rewritten = f"/companion{suffix}" if suffix else "/companion"
        request.scope["path"] = rewritten
        request.scope["raw_path"] = rewritten.encode("utf-8")
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:3002",
        "http://127.0.0.1:3002",
        "https://sigge-g771jw.tail047146.ts.net:3001",
        "https://sigge-g771jw.tail047146.ts.net:3002",
    ],
    allow_origin_regex=r"(https://.*:300[12]$|https?://(localhost|127\.0\.0\.1)(:\d+)?)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/police-api/stt/status")
@app.get("/stt/status")
def get_stt_status() -> JSONResponse:
    return JSONResponse(google_stt_engine.status_payload())


@app.get("/api/map-config")
def get_map_config() -> JSONResponse:
    return JSONResponse(read_map_config())


@app.put("/api/map-config")
def put_map_config(payload: dict[str, Any]) -> JSONResponse:
    return JSONResponse(write_map_config(payload))


@app.get("/police-api/scenario")
@app.get("/scenario")
def get_scenario() -> JSONResponse:
    return JSONResponse(read_map_config())


@app.put("/police-api/scenario")
@app.put("/scenario")
def put_scenario(payload: dict[str, Any]) -> JSONResponse:
    return JSONResponse(write_map_config(payload))


def _request_ip_candidates(request: Request) -> list[str]:
    candidates: list[str] = []

    if request.client and request.client.host:
        candidates.append(request.client.host)

    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        candidates.extend(part.strip() for part in forwarded_for.split(",") if part.strip())

    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        candidates.append(real_ip.strip())

    return candidates


def _is_local_request(request: Request) -> bool:
    for candidate in _request_ip_candidates(request):
        try:
            ip = ipaddress.ip_address(candidate)
        except ValueError:
            if candidate == "localhost":
                return True
            continue

        if ip.is_loopback:
            return True

    return False


def _is_tailnet_request(request: Request) -> bool:
    tailnet_range = ipaddress.ip_network("100.64.0.0/10")

    for candidate in _request_ip_candidates(request):
        try:
            ip = ipaddress.ip_address(candidate)
        except ValueError:
            continue

        if ip in tailnet_range:
            return True

    return False


@app.get("/police-api/handsfree/config")
@app.get("/handsfree/config")
def get_handsfree_config() -> JSONResponse:
    return JSONResponse(handsfree_config.as_payload())


@app.put("/police-api/handsfree/config")
@app.put("/handsfree/config")
def put_handsfree_config(
    payload: dict[str, Any],
    request: Request,
) -> JSONResponse:
    if not (_is_local_request(request) or _is_tailnet_request(request)):
        raise HTTPException(status_code=401, detail="Unauthorized")

    start_phrase = payload.get("startPhrase")
    end_phrase = payload.get("endPhrase")

    if not isinstance(start_phrase, str) or not isinstance(end_phrase, str):
        raise HTTPException(status_code=400, detail="startPhrase and endPhrase must be strings")

    updated = handsfree_config.set(start_phrase=start_phrase, end_phrase=end_phrase)
    return JSONResponse({"startPhrase": updated.start_phrase, "endPhrase": updated.end_phrase})


@app.get("/police-api/handsfree/status")
@app.get("/handsfree/status")
def get_handsfree_status() -> JSONResponse:
    return JSONResponse(engine.status())


@app.post("/police-api/handsfree/start")
@app.post("/handsfree/start")
def start_handsfree() -> JSONResponse:
    return JSONResponse(engine.start())


@app.post("/police-api/handsfree/stop")
@app.post("/handsfree/stop")
def stop_handsfree() -> JSONResponse:
    return JSONResponse(engine.stop())


@app.get("/police-api/handsfree/events")
@app.get("/handsfree/events")
async def stream_events() -> StreamingResponse:
    async def event_stream() -> Any:
        q = broker.subscribe()
        q.put({"type": "status", "payload": engine.status(), "ts": utc_now_iso()})

        try:
            while True:
                try:
                    event = await asyncio.to_thread(q.get, True, 15.0)
                    yield f"data: {json.dumps(event)}\\n\\n"
                except queue.Empty:
                    yield ": keepalive\\n\\n"
        finally:
            broker.unsubscribe(q)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get('/health')
@app.get('/police-api/health')
def healthcheck() -> JSONResponse:
    return JSONResponse({'ok': True})


@app.post('/police-api/companion/speaker')
@app.post('/companion/speaker')
def set_companion_speaker(payload: dict[str, Any]) -> JSONResponse:
    session_id = payload.get('sessionId') or 'active'
    speaker = payload.get('speaker')
    result = _companion_set_speaker(session_id, speaker)
    _publish_companion_event('companion:speaker', result, session_id=session_id)
    return JSONResponse(result)


@app.post("/police-api/handsfree/browser/start")
@app.post("/handsfree/browser/start")
def handsfree_browser_start() -> JSONResponse:
    session_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    now_iso = utc_now_iso()
    handsfree_browser_state.update({
        "running": True,
        "sessionId": session_id,
        "startedAt": now_iso,
        "stoppedAt": None,
        "chunksProcessed": 0,
        "lastTranscript": "",
        "lastError": None,
        "turns": [],
    })
    payload = engine.start_browser_session()
    _companion_publish_transcription_status("listening", session_id="active")
    return JSONResponse({"running": True, "sessionId": session_id, "source": "browser", **payload})


@app.post("/police-api/handsfree/browser/process")
@app.post("/handsfree/browser/process")
def handsfree_browser_process(payload: dict[str, Any]) -> JSONResponse:
    text = str(payload.get("text") or "").strip()
    audio_base64 = _first_payload_value(payload, "audioBase64", "audio_chunk_base64")
    stt_info: dict[str, Any] | None = None

    has_audio = isinstance(audio_base64, str) and bool(audio_base64.strip())
    if has_audio:
        stt_result = google_stt_engine.transcribe_base64_chunk(
            audio_base64=audio_base64,
            mime_type=_first_payload_value(payload, "mimeType", "mime_type", "contentType", "content_type"),
            encoding=_first_payload_value(payload, "encoding", "audioEncoding", "audio_encoding"),
            sample_rate_hz=_coerce_positive_int(_first_payload_value(payload, "sampleRateHz", "sample_rate_hz", "sampleRate", "sample_rate")),
            language_hints=_language_hints_from_payload(payload),
        )
        if not stt_result.get("ok"):
            stt_result = _normalize_stt_error_payload(stt_result)
            handsfree_browser_state["lastError"] = stt_result
            error_code = (((stt_result.get("error") or {}).get("code")) or "").strip()
            if error_code in {"bad_payload", "bad_audio"}:
                raise HTTPException(status_code=400, detail=stt_result)
            if error_code == "no_transcript":
                return JSONResponse({
                    "ok": True,
                    "text": "",
                    "input_type": "audio",
                    "stt": {
                        "provider": stt_result.get("provider"),
                        "error": stt_result.get("error"),
                    },
                    "status": engine.status(),
                    "source": "browser",
                    "result": "no_transcript",
                })
            raise HTTPException(status_code=503, detail=stt_result)

        text = str(stt_result.get("transcript") or "").strip()
        stt_info = {
            "provider": stt_result.get("provider"),
            "language": stt_result.get("language"),
            "confidence": stt_result.get("confidence"),
        }
        if not text:
            handsfree_browser_state["lastError"] = stt_result
            raise HTTPException(status_code=503, detail=stt_result)

    if not text:
        raise HTTPException(status_code=400, detail="text is required when audioBase64/audio_chunk_base64 is not provided")

    status_payload = engine.process_browser_transcript(text)
    now_iso = utc_now_iso()
    handsfree_browser_state["chunksProcessed"] = int(handsfree_browser_state.get("chunksProcessed", 0)) + 1
    handsfree_browser_state["lastTranscript"] = text
    handsfree_browser_state["lastError"] = None

    transcript_payload = {
        "ts": str(payload.get("ts") or now_iso),
        "text": text,
        "speaker": str(payload.get("speaker") or _companion_current_speaker(payload.get("sessionId") or "active")),
        "lang": str((stt_info or {}).get("language") or payload.get("lang") or payload.get("language") or "").lower() or None,
        "input_type": "audio" if stt_info else "text",
        "stt": stt_info,
        "source": "browser",
    }
    broker.publish({
        "type": "transcript",
        "payload": transcript_payload,
        "ts": now_iso,
    })
    turns = list(handsfree_browser_state.get("turns") or [])
    turns.append(transcript_payload)
    handsfree_browser_state["turns"] = turns[-200:]
    _companion_append_transcription_turn(transcript_payload, session_id="active", status="processing")

    return JSONResponse({
        "ok": True,
        "text": text,
        "input_type": "audio" if stt_info else "text",
        "stt": stt_info,
        "status": status_payload,
        "source": "browser",
    })


@app.post("/police-api/handsfree/browser/stop")
@app.post("/handsfree/browser/stop")
def handsfree_browser_stop() -> JSONResponse:
    now_iso = utc_now_iso()
    session_id = handsfree_browser_state.get("sessionId")
    handsfree_browser_state["running"] = False
    handsfree_browser_state["stoppedAt"] = now_iso
    payload = engine.stop_browser_session()
    _companion_publish_transcription_update(list(handsfree_browser_state.get("turns") or []), session_id="active", status="idle")
    _companion_publish_transcription_status("idle", session_id="active")
    return JSONResponse({
        "running": False,
        "sessionId": session_id,
        "source": "browser",
        "startedAt": handsfree_browser_state.get("startedAt"),
        "stoppedAt": now_iso,
        "chunksProcessed": handsfree_browser_state.get("chunksProcessed", 0),
        **payload,
    })


@app.get("/companion/live/latest")
@app.get("/police-api/companion/live/latest")
def get_companion_live_latest(sessionId: str = "active") -> JSONResponse:
    return JSONResponse(_companion_live_payload(sessionId))


@app.get("/companion/transcription/latest")
@app.get("/police-api/companion/transcription/latest")
def get_companion_transcription_latest(sessionId: str = "active") -> JSONResponse:
    return JSONResponse(_companion_transcription_payload(sessionId))


@app.get("/companion/stream")
@app.get("/police-api/companion/stream")
async def stream_companion_live(
    request: Request,
    sessionId: str = "active",
    deviceId: str | None = None,
    clientType: str = "phone",
) -> StreamingResponse:
    async def event_stream() -> Any:
        key = _companion_session_key(sessionId)
        device_key = str(deviceId or "").strip()
        client_type = _normalize_companion_client_type(clientType)
        if device_key:
            _register_companion_device(
                key,
                device_key,
                user_agent=request.headers.get("user-agent"),
                connected=True,
                client_type=client_type,
            )
        q = companion_broker.subscribe()
        snapshot = _companion_live_payload(key)
        transcription_snapshot = _companion_transcription_payload(key)
        q.put({"type": "translator:status", "payload": snapshot, "ts": utc_now_iso()})
        q.put({"type": "translator:update", "payload": snapshot, "ts": utc_now_iso()})
        q.put({"type": "transcription:status", "payload": transcription_snapshot, "ts": utc_now_iso()})
        q.put({"type": "transcription:update", "payload": transcription_snapshot, "ts": utc_now_iso()})
        nav_snapshot = _companion_get_nav(key, device_key)
        if nav_snapshot is not None:
            q.put({"type": "companion:nav", "payload": nav_snapshot, "ts": utc_now_iso()})
        ui_snapshot = _companion_get_ui(key, device_key)
        if ui_snapshot is not None:
            q.put({"type": "companion:ui", "payload": ui_snapshot, "ts": utc_now_iso()})

        try:
            while True:
                try:
                    event = await asyncio.to_thread(q.get, True, 15.0)
                    payload = event.get("payload") or {}
                    if _companion_session_key(str(payload.get("sessionId") or key)) != key:
                        continue
                    if device_key:
                        _touch_companion_device(key, device_key)
                    yield f"event: {event.get('type', 'message')}\n"
                    yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                except queue.Empty:
                    if device_key:
                        _touch_companion_device(key, device_key)
                    yield ": keepalive\n\n"
        finally:
            companion_broker.unsubscribe(q)
            if device_key:
                _set_companion_device_connection(key, device_key, connected=False)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/companion/devices")
@app.get("/police-api/companion/devices")
def get_companion_devices(sessionId: str = "active", clientType: str = "phone") -> JSONResponse:
    return JSONResponse(_companion_devices_payload(sessionId, client_type=clientType))


@app.post("/companion/devices/rename")
@app.post("/police-api/companion/devices/rename")
def rename_companion_device(payload: dict[str, Any]) -> JSONResponse:
    session_id = _companion_session_key(str(payload.get("sessionId") or "active"))
    device_id = str(payload.get("deviceId") or "").strip()
    nickname = str(payload.get("nickname") or "").strip()
    if not device_id:
        raise HTTPException(status_code=400, detail="deviceId is required")
    if not nickname:
        raise HTTPException(status_code=400, detail="nickname is required")
    devices = _companion_device_state(session_id)
    entry = devices.get(device_id) or _register_companion_device(session_id, device_id, connected=False)
    entry["nickname"] = nickname[:80]
    entry["lastSeen"] = utc_now_iso()
    return JSONResponse({
        "ok": True,
        "sessionId": session_id,
        "device": _serialize_companion_device(entry),
    })


@app.post("/companion/nav")
@app.post("/police-api/companion/nav")
def publish_companion_nav(payload: dict[str, Any]) -> JSONResponse:
    session_id = _companion_session_key(str(payload.get("sessionId") or "active"))
    device_id = str(payload.get("deviceId") or "").strip()
    route = str(payload.get("route") or "").strip()
    tab = payload.get("tab")

    if not device_id:
        raise HTTPException(status_code=400, detail="deviceId is required")
    if not route:
        raise HTTPException(status_code=400, detail="route is required")

    _register_companion_device(session_id, device_id, connected=True)
    nav_payload = _companion_set_nav(session_id, device_id, route, tab=str(tab) if isinstance(tab, str) else None)
    _publish_companion_event("companion:nav", nav_payload, session_id=session_id)
    return JSONResponse({"ok": True, **nav_payload})


@app.post("/companion/ui")
@app.post("/police-api/companion/ui")
def publish_companion_ui(payload: dict[str, Any]) -> JSONResponse:
    session_id = _companion_session_key(str(payload.get("sessionId") or "active"))
    device_id = str(payload.get("deviceId") or "").strip()

    if not device_id:
        raise HTTPException(status_code=400, detail="deviceId is required")

    _register_companion_device(session_id, device_id, connected=True)
    ui_payload = _companion_set_ui(session_id, device_id, payload)
    _publish_companion_event("companion:ui", ui_payload, session_id=session_id)
    return JSONResponse({"ok": True, **ui_payload})


@app.post("/companion/capture/request")
@app.post("/police-api/companion/capture/request")
def request_companion_capture(payload: dict[str, Any]) -> JSONResponse:
    session_id = _companion_session_key(str(payload.get("sessionId") or "active"))
    kind = str(payload.get("kind") or "id_scan").strip() or "id_scan"
    raw_device_id = payload.get("deviceId")
    device_id = str(raw_device_id).strip() if isinstance(raw_device_id, str) else None
    if device_id == "":
        device_id = None
    request_payload = {
        "sessionId": session_id,
        "deviceId": device_id,
        "kind": kind,
        "ts": utc_now_iso(),
    }
    state = _companion_id_scan_state(session_id)
    state["captureRequest"] = request_payload
    _publish_companion_event("capture:request", request_payload, session_id=session_id)
    return JSONResponse({"ok": True, **request_payload})


@app.post("/companion/id-scan/photo")
@app.post("/police-api/companion/id-scan/photo")
async def upload_companion_id_scan_photo(
    sessionId: str = "active",
    deviceId: str | None = None,
    file: UploadFile | None = File(default=None),
    photoBase64: str | None = Form(default=None),
) -> JSONResponse:
    session_id = _companion_session_key(sessionId)

    upload: UploadFile | None = file
    image_bytes: bytes | None = None
    mime_type: str | None = getattr(file, "content_type", None) if file else None

    if upload is not None:
        image_bytes = await upload.read()
        await upload.seek(0)
    elif isinstance(photoBase64, str) and photoBase64.strip():
        raw_value = photoBase64.strip()
        if raw_value.startswith("data:"):
            header, _, encoded = raw_value.partition(",")
            mime_match = re.match(r"data:(.*?);base64$", header)
            if mime_match:
                mime_type = mime_match.group(1)
            raw_value = encoded
        try:
            image_bytes = base64.b64decode(raw_value, validate=False)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid photoBase64 payload: {exc}") from exc

        class _MemoryUpload:
            filename = "id-scan-upload.jpg"
            async def read(self) -> bytes:
                assert image_bytes is not None
                return image_bytes
        upload = _MemoryUpload()  # type: ignore[assignment]

    if upload is None or image_bytes is None:
        raise HTTPException(status_code=422, detail="Provide multipart file or photoBase64")

    try:
        scan_payload = await _scan_uploaded_file(upload)
        if scan_payload is None:
            raise HTTPException(status_code=500, detail="Scanner returned no payload")
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    scan_id = datetime.now(timezone.utc).strftime("scan-%Y%m%dT%H%M%S%fZ")
    created_at = utc_now_iso()
    image_ref = _data_url_from_bytes(image_bytes, mime_type)
    state = _companion_id_scan_state(session_id)
    requested_device_id = str(deviceId or "").strip() or None
    capture_request = state.get("captureRequest") if isinstance(state.get("captureRequest"), dict) else None
    capture_device_id = str((capture_request or {}).get("deviceId") or "").strip() or None
    resolved_device_id = requested_device_id or capture_device_id
    result = _normalize_idscan_payload(
        scan_id,
        session_id,
        scan_payload,
        image_ref=image_ref,
        uploaded_at=created_at,
        device_id=resolved_device_id,
    )

    state["latest"] = result
    history = [item for item in state.get("history", []) if item.get("id") != scan_id]
    history.insert(0, result)
    state["history"] = history[:20]
    state["captureRequest"] = None

    _publish_companion_event("idscan:result", result, session_id=session_id)
    return JSONResponse(result)


@app.get("/companion/id-scan/latest")
@app.get("/police-api/companion/id-scan/latest")
def get_companion_id_scan_latest(sessionId: str = "active", deviceId: str | None = None) -> JSONResponse:
    state = _companion_id_scan_state(sessionId)
    session_key = _companion_session_key(sessionId)
    device_key = str(deviceId or "").strip()
    latest = state.get("latest")
    history = list(state.get("history") or [])

    if device_key:
        if isinstance(latest, dict) and str(latest.get("deviceId") or "") == device_key:
            return JSONResponse(latest)
        for item in history:
            if isinstance(item, dict) and str(item.get("deviceId") or "") == device_key:
                return JSONResponse(item)
        return JSONResponse({"sessionId": session_key, "deviceId": device_key, "latest": None, "history": []})

    if latest is None:
        return JSONResponse({"sessionId": session_key, "latest": None, "history": []})
    return JSONResponse(latest)


@app.get("/companion/id-scan/history")
@app.get("/police-api/companion/id-scan/history")
def get_companion_id_scan_history(sessionId: str = "active") -> JSONResponse:
    state = _companion_id_scan_state(sessionId)
    return JSONResponse({
        "sessionId": _companion_session_key(sessionId),
        "items": list(state.get("history") or []),
    })


@app.post("/companion/id-scan/clear")
@app.post("/police-api/companion/id-scan/clear")
def clear_companion_id_scan(sessionId: str = "active", payload: dict[str, Any] | None = None) -> JSONResponse:
    session_id = _companion_session_key(sessionId)
    state = _companion_id_scan_state(session_id)
    requested_scan_id = None
    if isinstance(payload, dict):
        raw_scan_id = payload.get("scanId")
        if isinstance(raw_scan_id, str) and raw_scan_id.strip():
            requested_scan_id = raw_scan_id.strip()

    history = list(state.get("history") or [])
    cleared_scan_id = requested_scan_id

    if requested_scan_id:
        history = [item for item in history if item.get("id") != requested_scan_id and item.get("scanId") != requested_scan_id]
        latest = state.get("latest")
        if latest and (latest.get("id") == requested_scan_id or latest.get("scanId") == requested_scan_id):
            state["latest"] = history[0] if history else None
    else:
        state["latest"] = None
        history = []

    state["history"] = history
    state["captureRequest"] = None

    _publish_companion_event("idscan:cleared", {
        "sessionId": session_id,
        "scanId": cleared_scan_id,
    }, session_id=session_id)

    return JSONResponse({
        "ok": True,
        "sessionId": session_id,
        "scanId": cleared_scan_id,
        "latest": state.get("latest"),
        "history": list(state.get("history") or []),
    })


@app.get("/translator/devices")
def get_translator_devices() -> JSONResponse:
    return JSONResponse({"devices": translator_engine.list_devices()})


def _translator_status_payload() -> dict[str, Any]:
    if browser_translator_state.get("running"):
        return {
            "running": True,
            "state": "listening",
            "session_id": browser_translator_state.get("sessionId"),
            "started_at": browser_translator_state.get("startedAt"),
            "stopped_at": browser_translator_state.get("stoppedAt"),
            "last_error": None,
            "last_transcript": browser_translator_state.get("lastTranscript") or "",
            "last_language": browser_translator_state.get("lastLanguage"),
            "last_translation": browser_translator_state.get("lastTranslation"),
            "segments_total": len(browser_translator_state.get("segments", [])),
            "foreign_segments_total": int(browser_translator_state.get("foreignSegments", 0)),
            "transcript_path": browser_translator_state.get("transcriptPath"),
            "foreign_path": browser_translator_state.get("foreignPath"),
            "source": "browser",
        }

    return translator_engine.status()


@app.get("/translator/status")
def get_translator_status() -> JSONResponse:
    return JSONResponse(_translator_status_payload())


@app.post("/translator/start")
def start_translator(payload: dict[str, Any] | None = None) -> JSONResponse:
    payload = payload or {}
    device = payload.get("deviceId")
    return JSONResponse(translator_engine.start(device=str(device) if device is not None else None))


@app.post("/translator/stop")
def stop_translator() -> JSONResponse:
    return JSONResponse(translator_engine.stop())


@app.get("/translator/events")
async def stream_translator_events() -> StreamingResponse:
    async def event_stream() -> Any:
        q = translator_broker.subscribe()
        q.put({"type": "translator_status", "payload": _translator_status_payload(), "ts": utc_now_iso()})

        try:
            while True:
                try:
                    event = await asyncio.to_thread(q.get, True, 15.0)
                    yield f"data: {json.dumps(event)}\\n\\n"
                except queue.Empty:
                    yield ": keepalive\\n\\n"
        finally:
            translator_broker.unsubscribe(q)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


def _read_latest_translator_meta() -> dict[str, Any]:
    latest_path = TRANSLATOR_STATE_DIR / "latest_session.json"
    if not latest_path.exists():
        raise HTTPException(status_code=404, detail="No finalized translator session available")
    return json.loads(latest_path.read_text(encoding="utf-8"))


@app.get("/translator/sessions/latest")
def get_latest_translator_session() -> JSONResponse:
    meta = _read_latest_translator_meta()
    transcript_path = Path(meta.get("transcriptPath", ""))
    foreign_path = Path(meta.get("foreignPath", ""))

    transcript_text = transcript_path.read_text(encoding="utf-8") if transcript_path.exists() else ""
    foreign_text = foreign_path.read_text(encoding="utf-8") if foreign_path.exists() else ""

    return JSONResponse({
        **meta,
        "transcriptText": transcript_text,
        "foreignText": foreign_text,
    })


@app.delete("/translator/sessions/latest")
def delete_latest_translator_session() -> JSONResponse:
    meta = _read_latest_translator_meta()
    session_id = str(meta.get("sessionId", ""))
    session_dir = TRANSLATOR_STATE_DIR / session_id if session_id else None

    if session_dir and session_dir.exists() and session_dir.is_dir():
        for path in sorted(session_dir.glob("**/*"), reverse=True):
            if path.is_file():
                path.unlink(missing_ok=True)
            elif path.is_dir():
                try:
                    path.rmdir()
                except OSError:
                    pass
        try:
            session_dir.rmdir()
        except OSError:
            pass

    latest_path = TRANSLATOR_STATE_DIR / "latest_session.json"
    if latest_path.exists():
        latest_path.unlink(missing_ok=True)

    return JSONResponse({"deleted": True, "sessionId": session_id})


@app.get("/translator/download/latest/transcript")
def download_latest_transcript() -> FileResponse:
    meta = _read_latest_translator_meta()
    transcript_path = Path(meta.get("transcriptPath", ""))
    if not transcript_path.exists():
        raise HTTPException(status_code=404, detail="Transcript file is missing")

    return FileResponse(path=str(transcript_path), filename=f"translator-transcript-{meta.get('sessionId', 'latest')}.txt", media_type="text/plain")


@app.get("/translator/download/latest/foreign")
def download_latest_foreign_segments() -> FileResponse:
    meta = _read_latest_translator_meta()
    foreign_path = Path(meta.get("foreignPath", ""))
    if not foreign_path.exists():
        raise HTTPException(status_code=404, detail="Foreign segments file is missing")

    return FileResponse(path=str(foreign_path), filename=f"translator-foreign-{meta.get('sessionId', 'latest')}.txt", media_type="text/plain")


@app.post("/translator/browser/start")
def translator_browser_start() -> JSONResponse:
    session_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    now_iso = utc_now_iso()
    browser_translator_state.update({
        "running": True,
        "sessionId": session_id,
        "segments": [],
        "foreignSegments": 0,
        "transcriptPath": None,
        "foreignPath": None,
        "startedAt": now_iso,
        "stoppedAt": None,
        "lastTranscript": "",
        "lastLanguage": None,
        "lastTranslation": None,
    })
    translator_broker.publish({"type": "translator_status", "payload": _translator_status_payload(), "ts": now_iso})
    _companion_publish_status("listening", session_id="active")
    return JSONResponse({"running": True, "sessionId": session_id, "state": "listening", "source": "browser"})


@app.post("/translator/browser/process")
def translator_browser_process(payload: dict[str, Any]) -> JSONResponse:
    text = str(payload.get("text") or "").strip()
    audio_base64 = _first_payload_value(payload, "audioBase64", "audio_chunk_base64")
    transcribe_only = bool(payload.get("transcribeOnly"))
    finalize = bool(payload.get("finalize"))
    stt_info: dict[str, Any] | None = None

    has_audio = isinstance(audio_base64, str) and bool(audio_base64.strip())
    if has_audio:
        stt_result = google_stt_engine.transcribe_base64_chunk(
            audio_base64=audio_base64,
            mime_type=_first_payload_value(payload, "mimeType", "mime_type", "contentType", "content_type"),
            encoding=_first_payload_value(payload, "encoding", "audioEncoding", "audio_encoding"),
            sample_rate_hz=_coerce_positive_int(_first_payload_value(payload, "sampleRateHz", "sample_rate_hz", "sampleRate", "sample_rate")),
            language_hints=_language_hints_from_payload(payload),
        )
        if not stt_result.get("ok"):
            stt_result = _normalize_stt_error_payload(stt_result)
            error_code = (((stt_result.get("error") or {}).get("code")) or "").strip()
            if error_code in {"bad_payload", "bad_audio"}:
                raise HTTPException(status_code=400, detail=stt_result)
            if error_code == "no_transcript":
                return JSONResponse({
                    "ok": True,
                    "text": "",
                    "input_type": "audio",
                    "stt": {
                        "provider": stt_result.get("provider"),
                        "error": stt_result.get("error"),
                    },
                    "source": "browser",
                    "result": "no_transcript",
                })
            raise HTTPException(status_code=503, detail=stt_result)

        text = str(stt_result.get("transcript") or "").strip()
        stt_info = {
            "provider": stt_result.get("provider"),
            "language": stt_result.get("language"),
            "confidence": stt_result.get("confidence"),
        }
        if not text:
            raise HTTPException(status_code=503, detail=stt_result)

    if transcribe_only:
        return JSONResponse({
            "ok": True,
            "transcript": text,
            "text": text,
            "input_type": "audio" if has_audio else "text",
            "stt": stt_info,
            "source": "browser",
            "result": "transcribe_only",
        })

    if not text:
        raise HTTPException(status_code=400, detail="text is required when audioBase64/audio_chunk_base64 is not provided")

    raw_role = str(payload.get("speakerRole") or payload.get("speaker") or "").upper()
    if raw_role in {"SUBJECT", "SUSPECT"}:
        speaker_role = "SUSPECT"
    else:
        speaker_role = "OFFICER"
    primary_lang = str(payload.get("primaryLang") or payload.get("primary_lang") or ("hi-IN" if speaker_role == "SUSPECT" else "en-US"))
    alt_langs_raw = payload.get("altLangs") or payload.get("alt_langs") or ["en-US", "hi-IN"]
    alt_langs = [str(item) for item in alt_langs_raw] if isinstance(alt_langs_raw, list) else ["en-US", "hi-IN"]

    segment = _build_translator_segment(
        text,
        ts=str(payload.get("ts") or "") or None,
        source="browser",
        speaker_role=speaker_role,
        primary_lang=primary_lang,
        alt_langs=alt_langs,
    )
    segment["speaker"] = speaker_role
    if stt_info is not None:
        segment["stt"] = stt_info
        segment["input_type"] = "audio"
    else:
        segment["input_type"] = "text"
    if finalize:
        segment["finalized"] = True

    browser_translator_state.setdefault("segments", []).append(segment)
    browser_translator_state["lastTranscript"] = text
    browser_translator_state["lastLanguage"] = segment["language"]
    browser_translator_state["lastTranslation"] = segment["translation"]
    if segment["is_foreign"]:
        browser_translator_state["foreignSegments"] = int(browser_translator_state.get("foreignSegments", 0)) + 1

    now_iso = utc_now_iso()
    translator_broker.publish({"type": "translator_segment", "payload": segment, "ts": now_iso})
    translator_broker.publish({"type": "translator_status", "payload": _translator_status_payload(), "ts": now_iso})
    _companion_publish_update(list(browser_translator_state.get("segments", [])), session_id="active", status="processing")
    return JSONResponse(segment)


@app.post("/translator/browser/stop")
def translator_browser_stop() -> JSONResponse:
    session_id = browser_translator_state.get("sessionId")
    if not session_id:
        return JSONResponse({"running": False, "sessionId": None})

    session_dir = TRANSLATOR_STATE_DIR / str(session_id)
    session_dir.mkdir(parents=True, exist_ok=True)

    segments = list(browser_translator_state.get("segments", []))
    jsonl_path = session_dir / "segments.jsonl"
    transcript_path = session_dir / "transcript.txt"
    foreign_path = session_dir / "foreign_segments.txt"

    transcript_lines: list[str] = []
    foreign_lines: list[str] = []
    with jsonl_path.open("w", encoding="utf-8") as jsonl_file:
        for segment in segments:
            jsonl_file.write(json.dumps(segment, ensure_ascii=False) + "\n")
            line = f"[{segment['ts']}] ({segment['language']}) {segment['text']}"
            if segment.get("translation"):
                line = f"{line}\n  → EN: {segment['translation']}"
            transcript_lines.append(line)
            if segment.get("is_foreign"):
                foreign_lines.append(line)

    transcript_path.write_text("\n".join(transcript_lines), encoding="utf-8")
    foreign_path.write_text("\n".join(foreign_lines), encoding="utf-8")

    now_iso = utc_now_iso()
    latest_meta = {
        "sessionId": session_id,
        "transcriptPath": str(transcript_path),
        "foreignPath": str(foreign_path),
        "jsonlPath": str(jsonl_path),
        "segments": len(segments),
        "foreignSegments": len(foreign_lines),
        "updatedAt": now_iso,
        "source": "browser",
    }
    (TRANSLATOR_STATE_DIR / "latest_session.json").write_text(json.dumps(latest_meta, ensure_ascii=False, indent=2), encoding="utf-8")

    browser_translator_state.update({
        "running": False,
        "transcriptPath": str(transcript_path),
        "foreignPath": str(foreign_path),
        "stoppedAt": now_iso,
    })

    translator_broker.publish({
        "type": "translator_status",
        "payload": {
            "running": False,
            "state": "idle",
            "session_id": session_id,
            "started_at": browser_translator_state.get("startedAt"),
            "stopped_at": now_iso,
            "last_transcript": browser_translator_state.get("lastTranscript") or "",
            "last_language": browser_translator_state.get("lastLanguage"),
            "last_translation": browser_translator_state.get("lastTranslation"),
            "segments_total": len(segments),
            "foreign_segments_total": len(foreign_lines),
            "transcript_path": str(transcript_path),
            "foreign_path": str(foreign_path),
            "source": "browser",
            **latest_meta,
        },
        "ts": now_iso,
    })
    _companion_publish_update(segments, session_id="active", status="idle")
    _companion_publish_status("idle", session_id="active")
    return JSONResponse({"running": False, "state": "idle", "source": "browser", **latest_meta})


async def _scan_uploaded_file(upload: UploadFile | None) -> dict[str, Any] | None:
    if upload is None:
        return None

    suffix = os.path.splitext(upload.filename or '')[1] or '.png'
    temp_path: str | None = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_path = temp_file.name
            content = await upload.read()
            temp_file.write(content)

        provider = (_OCR_PROVIDER or "vision").lower()
        with open(temp_path, 'rb') as fh:
            image_bytes = fh.read()

        if provider == 'vision':
            try:
                return _scan_with_vision(image_bytes)
            except Exception as exc:
                logger.warning("Vision OCR unavailable, falling back to Tesseract: %s", exc)
                return ID_Scanner(temp_path)

        return ID_Scanner(temp_path)
    finally:
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)


def _merge_scan_payloads(front_payload: dict[str, Any] | None, back_payload: dict[str, Any] | None) -> dict[str, Any]:
    payload = (front_payload or back_payload or {}).copy()

    identity_fields = [
        "surname",
        "givenNames",
        "nationality",
        "sex",
        "dateOfBirth",
        "personalNumber",
        "issuer",
        "dateIssued",
        "dateExpiry",
        "idReferenceNumber",
    ]

    for field in identity_fields:
        payload[field] = (front_payload or {}).get(field) or (back_payload or {}).get(field)

    payload["categories"] = (back_payload or {}).get("categories") or (front_payload or {}).get("categories")
    payload["licenseClasses"] = (back_payload or {}).get("licenseClasses") or (front_payload or {}).get("licenseClasses") or []
    payload["backTableRaw"] = (back_payload or {}).get("backTableRaw") or (front_payload or {}).get("backTableRaw") or []
    payload["photoBase64"] = (front_payload or {}).get("photoBase64") or (back_payload or {}).get("photoBase64")

    front_raw = (front_payload or {}).get("rawText") if front_payload else None
    back_raw = (back_payload or {}).get("rawText") if back_payload else None
    if isinstance(front_raw, str):
        payload["frontRawText"] = front_raw
    if isinstance(back_raw, str):
        payload["backRawText"] = back_raw

    raw_segments: list[str] = []
    if isinstance(front_raw, str) and front_raw.strip():
        raw_segments.append(f"[front]\n{front_raw.strip()}")
    if isinstance(back_raw, str) and back_raw.strip():
        raw_segments.append(f"[back]\n{back_raw.strip()}")
    payload["rawText"] = "\n\n".join(raw_segments)

    payload["frontRotation"] = (front_payload or {}).get("rotation")
    payload["backRotation"] = (back_payload or {}).get("rotation")

    front_structured = (front_payload or {}).get("structured") if front_payload else None
    back_structured = (back_payload or {}).get("structured") if back_payload else None
    payload["structured"] = front_structured or back_structured

    return payload


@app.post('/id-scanner/scan')
async def scan_swedish_id(
    file: UploadFile | None = File(default=None),
    front_file: UploadFile | None = File(default=None),
    back_file: UploadFile | None = File(default=None),
    sessionId: str | None = Form(default=None),
    deviceId: str | None = Form(default=None),
) -> JSONResponse:
    front_upload = front_file or file
    back_upload = back_file

    if front_upload is None and back_upload is None:
        raise HTTPException(status_code=422, detail='Provide file, front_file, or back_file')

    try:
        front_payload = await _scan_uploaded_file(front_upload)
        back_payload = await _scan_uploaded_file(back_upload)
        payload = _merge_scan_payloads(front_payload, back_payload)

        # Optional bridge: when sessionId is provided, mirror this mission-control
        # scan into companion state + SSE so phone clients see the result instantly.
        if isinstance(sessionId, str) and sessionId.strip():
            session_key = _companion_session_key(sessionId)
            scan_id = datetime.now(timezone.utc).strftime("scan-%Y%m%dT%H%M%S%fZ")
            created_at = utc_now_iso()
            image_ref: str
            photo_base64 = payload.get("photoBase64")
            if isinstance(photo_base64, str) and photo_base64.strip():
                image_ref = f"data:image/jpeg;base64,{photo_base64.strip()}"
            else:
                image_ref = ""

            result = _normalize_idscan_payload(
                scan_id,
                session_key,
                payload,
                image_ref=image_ref,
                uploaded_at=created_at,
                device_id=(str(deviceId).strip() or None) if isinstance(deviceId, str) else None,
            )
            state = _companion_id_scan_state(session_key)
            state["latest"] = result
            history = [item for item in state.get("history", []) if item.get("id") != scan_id]
            history.insert(0, result)
            state["history"] = history[:20]
            state["captureRequest"] = None
            _publish_companion_event("idscan:result", result, session_id=session_key)

        return JSONResponse(payload)
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f'Failed to scan ID image: {exc}') from exc


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("handsfree_companion.server:app", host="0.0.0.0", port=3003, reload=False)
