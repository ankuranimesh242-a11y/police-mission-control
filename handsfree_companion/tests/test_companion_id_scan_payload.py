from __future__ import annotations

import unittest

from handsfree_companion.server import _normalize_idscan_payload


class CompanionIdScanPayloadTests(unittest.TestCase):
    def test_normalized_payload_keeps_all_detail_fields_for_companion_latest(self) -> None:
        payload = {
            "surname": "ANDERSSON",
            "givenNames": "ANNA MARIA",
            "dateOfBirth": "1990-01-01",
            "nationality": "Sweden",
            "sex": "Female",
            "dateIssued": "2015-06-06",
            "dateExpiry": "2025-06-06",
            "issuer": "Transportstyrelsen",
            "idReferenceNumber": "REF123456",
            "personalNumber": "900101-1234",
            "categories": "AM, B",
            "rawText": "ocr text",
        }

        result = _normalize_idscan_payload(
            "scan-1",
            "active",
            payload,
            image_ref="data:image/jpeg;base64,abc",
            uploaded_at="2026-03-11T18:00:00Z",
        )

        fields = result["fields"]
        self.assertEqual(fields["surname"], "ANDERSSON")
        self.assertEqual(fields["givenNames"], "ANNA MARIA")
        self.assertEqual(fields["dateOfBirth"], "1990-01-01")
        self.assertEqual(fields["nationality"], "Sweden")
        self.assertEqual(fields["sex"], "Female")
        self.assertEqual(fields["dateIssued"], "2015-06-06")
        self.assertEqual(fields["dateExpiry"], "2025-06-06")
        self.assertEqual(fields["issuer"], "Transportstyrelsen")
        self.assertEqual(fields["idReference"], "REF123456")
        self.assertEqual(fields["idReferenceNumber"], "REF123456")
        self.assertEqual(fields["personalNumber"], "900101-1234")
        self.assertEqual(fields["categories"], "AM, B")


if __name__ == "__main__":
    unittest.main()
