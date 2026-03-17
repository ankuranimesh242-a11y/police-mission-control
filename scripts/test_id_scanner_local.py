#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from handsfree_companion.server import ID_Scanner


def non_empty(value: object) -> bool:
    return isinstance(value, str) and value.strip() != ""


def main() -> int:
    parser = argparse.ArgumentParser(description="Run local OCR scanner against front/back Swedish license images.")
    parser.add_argument(
        "--front",
        default="local_fixtures/license_front.jpg",
        help="Path to front-side license image",
    )
    parser.add_argument(
        "--back",
        default="local_fixtures/license_back.jpg",
        help="Path to back-side license image",
    )
    args = parser.parse_args()

    front_path = Path(args.front).expanduser().resolve()
    back_path = Path(args.back).expanduser().resolve()

    if not front_path.exists():
        raise FileNotFoundError(f"Front image not found: {front_path}")
    if not back_path.exists():
        raise FileNotFoundError(f"Back image not found: {back_path}")

    front = ID_Scanner(str(front_path))
    back = ID_Scanner(str(back_path))

    front.pop("photoBase64", None)
    back.pop("photoBase64", None)
    if isinstance(front.get("rawText"), str):
        front["rawText"] = front["rawText"][:500]
    if isinstance(back.get("rawText"), str):
        back["rawText"] = back["rawText"][:500]

    merged = {
        "surname": front.get("surname") or back.get("surname"),
        "givenNames": front.get("givenNames") or back.get("givenNames"),
        "dateOfBirth": front.get("dateOfBirth") or back.get("dateOfBirth"),
        "personalNumber": front.get("personalNumber") or back.get("personalNumber"),
        "sex": front.get("sex") or back.get("sex"),
        "nationality": front.get("nationality") or back.get("nationality"),
        "dateExpiry": front.get("dateExpiry") or back.get("dateExpiry"),
        "issuer": front.get("issuer") or back.get("issuer"),
        "categories": front.get("categories") or back.get("categories"),
        "idReferenceNumber": front.get("idReferenceNumber") or back.get("idReferenceNumber"),
        "licenseClasses": front.get("licenseClasses") or back.get("licenseClasses") or [],
        "backTableRaw": front.get("backTableRaw") or back.get("backTableRaw") or [],
    }

    print("=== FRONT ===")
    print(json.dumps(front, indent=2, ensure_ascii=False))
    print("\n=== BACK ===")
    print(json.dumps(back, indent=2, ensure_ascii=False))
    print("\n=== MERGED ===")
    print(json.dumps(merged, indent=2, ensure_ascii=False))

    required = ["surname", "givenNames", "dateOfBirth", "personalNumber", "sex", "nationality", "dateExpiry", "issuer"]
    missing = [key for key in required if not non_empty(merged.get(key))]
    if missing:
        raise AssertionError(f"Missing required extracted fields: {', '.join(missing)}")

    if merged.get("sex") not in {"Male", "Female"}:
        raise AssertionError(f"Expected sex to be Male/Female, got: {merged.get('sex')}")

    categories = merged.get("categories")
    if non_empty(categories) and any(char.isdigit() for char in str(categories)):
        raise AssertionError(f"Expected categories to contain only category letters, got: {categories}")

    print("\n✅ Assertions passed: required fields are non-empty and normalized")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
