#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from handsfree_companion.server import app


def _non_empty(value: object) -> bool:
    return isinstance(value, str) and value.strip() != ""


def _categories_are_letters_only(value: str | None) -> bool:
    if not value:
        return True
    tokens = [token.strip() for token in value.split(",") if token.strip()]
    return all(re.fullmatch(r"[A-Z0-9]+", token) for token in tokens)


def _scan_case(client: TestClient, *, front: Path | None = None, back: Path | None = None) -> dict:
    files: dict[str, tuple[str, bytes, str]] = {}
    if front:
        files["front_file"] = (front.name, front.read_bytes(), "image/jpeg")
    if back:
        files["back_file"] = (back.name, back.read_bytes(), "image/jpeg")

    response = client.post("/id-scanner/scan", files=files)
    if response.status_code != 200:
        raise RuntimeError(f"Scan failed ({response.status_code}): {response.text}")

    return response.json()


def main() -> int:
    parser = argparse.ArgumentParser(description="Integration test for front/back/both ID scanner uploads")
    parser.add_argument("--front", required=True, help="Path to front image")
    parser.add_argument("--back", required=True, help="Path to back image")
    args = parser.parse_args()

    front_path = Path(args.front).expanduser().resolve()
    back_path = Path(args.back).expanduser().resolve()

    if not front_path.exists():
        raise FileNotFoundError(f"Front image not found: {front_path}")
    if not back_path.exists():
        raise FileNotFoundError(f"Back image not found: {back_path}")

    client = TestClient(app)

    front_only = _scan_case(client, front=front_path)
    back_only = _scan_case(client, back=back_path)
    both = _scan_case(client, front=front_path, back=back_path)

    required_identity = [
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

    missing_in_both = [key for key in required_identity if not _non_empty(both.get(key))]
    if missing_in_both:
        raise AssertionError(f"Missing merged identity fields in BOTH case: {', '.join(missing_in_both)}")

    if both.get("sex") not in {"Male", "Female"}:
        raise AssertionError(f"Sex should be Male/Female in BOTH case, got: {both.get('sex')}")

    if not _categories_are_letters_only(both.get("categories")):
        raise AssertionError(f"Categories should be letter tokens only, got: {both.get('categories')}")

    for forbidden in ["placeOfBirth", "barcode", "restrictions"]:
        if forbidden in both:
            raise AssertionError(f"Forbidden field leaked in payload: {forbidden}")

    summary = {
        "front_only": {
            "surname": front_only.get("surname"),
            "givenNames": front_only.get("givenNames"),
            "categories": front_only.get("categories"),
            "rotation": front_only.get("frontRotation"),
        },
        "back_only": {
            "surname": back_only.get("surname"),
            "givenNames": back_only.get("givenNames"),
            "categories": back_only.get("categories"),
            "rotation": back_only.get("backRotation"),
        },
        "both": {
            "surname": both.get("surname"),
            "givenNames": both.get("givenNames"),
            "categories": both.get("categories"),
            "issuer": both.get("issuer"),
            "idReferenceNumber": both.get("idReferenceNumber"),
            "frontRotation": both.get("frontRotation"),
            "backRotation": both.get("backRotation"),
        },
    }

    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print("\n✅ Dual upload integration checks passed (front only, back only, both)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
