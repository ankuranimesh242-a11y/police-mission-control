from __future__ import annotations

import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from handsfree_companion.server import app


class IdScannerUploadsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_legacy_file_upload_still_supported(self) -> None:
        with patch("handsfree_companion.server.ID_Scanner") as scanner:
            scanner.return_value = {
                "givenNames": "ANNA",
                "surname": "ANDERSSON",
                "rawText": "front text",
                "categories": "B",
                "licenseClasses": [],
                "backTableRaw": [],
                "photoBase64": "abc",
                "rotation": 0,
            }

            response = self.client.post(
                "/id-scanner/scan",
                files={"file": ("front.jpg", b"front", "image/jpeg")},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body.get("givenNames"), "ANNA")
        self.assertEqual(body.get("rawText"), "[front]\nfront text")

    def test_back_only_upload_is_accepted(self) -> None:
        with patch("handsfree_companion.server.ID_Scanner") as scanner:
            scanner.return_value = {
                "categories": "AM, B",
                "rawText": "back text",
                "licenseClasses": [{"class": "B", "field10From": None, "field11Until": None, "field12Codes": None}],
                "backTableRaw": ["B 2010-01-01"],
                "photoBase64": "back-photo",
                "rotation": 180,
            }

            response = self.client.post(
                "/id-scanner/scan",
                files={"back_file": ("back.jpg", b"back", "image/jpeg")},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body.get("categories"), "AM, B")
        self.assertEqual(body.get("rawText"), "[back]\nback text")

    def test_front_and_back_merge_prioritizes_identity_from_front_and_categories_from_back(self) -> None:
        front_payload = {
            "givenNames": "ANNA",
            "surname": "ANDERSSON",
            "nationality": "Sweden",
            "sex": "Female",
            "dateOfBirth": "1990-01-01",
            "personalNumber": "900101-1234",
            "issuer": "TRANSPORTSTYRELSEN",
            "dateIssued": "2015-06-06",
            "dateExpiry": "2025-06-06",
            "idReferenceNumber": "REF-FRONT",
            "categories": "B",
            "licenseClasses": [],
            "backTableRaw": [],
            "photoBase64": "front-photo",
            "rawText": "front text",
            "rotation": 90,
        }
        back_payload = {
            "givenNames": "WRONG",
            "surname": "WRONG",
            "categories": "AM, B",
            "licenseClasses": [{"class": "AM", "field10From": "2010-01-01", "field11Until": None, "field12Codes": None}],
            "backTableRaw": ["AM 2010-01-01"],
            "photoBase64": "back-photo",
            "rawText": "back text",
            "rotation": 0,
        }

        with patch("handsfree_companion.server.ID_Scanner", side_effect=[front_payload, back_payload]):
            response = self.client.post(
                "/id-scanner/scan",
                files={
                    "front_file": ("front.jpg", b"front", "image/jpeg"),
                    "back_file": ("back.jpg", b"back", "image/jpeg"),
                },
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()

        self.assertEqual(body.get("givenNames"), "ANNA")
        self.assertEqual(body.get("surname"), "ANDERSSON")
        self.assertEqual(body.get("idReferenceNumber"), "REF-FRONT")
        self.assertEqual(body.get("categories"), "AM, B")
        self.assertEqual(len(body.get("licenseClasses") or []), 1)
        self.assertIn("[front]", body.get("rawText", ""))
        self.assertIn("[back]", body.get("rawText", ""))
        self.assertEqual(body.get("frontRotation"), 90)
        self.assertEqual(body.get("backRotation"), 0)


if __name__ == "__main__":
    unittest.main()
