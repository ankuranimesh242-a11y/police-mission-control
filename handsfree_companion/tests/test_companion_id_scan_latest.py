from __future__ import annotations

import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from handsfree_companion.server import app, companion_id_scan_sessions


class CompanionIdScanLatestTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)
        companion_id_scan_sessions.clear()

    def test_latest_can_be_filtered_by_device_id(self) -> None:
        with patch("handsfree_companion.server.ID_Scanner", return_value={"givenNames": "ANNA", "surname": "ANDERSSON", "rawText": "ocr"}):
            self.client.post(
                "/police-api/companion/capture/request",
                json={"sessionId": "active", "kind": "id_scan", "deviceId": "device-a"},
            )
            first_upload = self.client.post(
                "/police-api/companion/id-scan/photo?sessionId=active",
                files={"file": ("front-a.jpg", b"front-a", "image/jpeg")},
            )
            self.assertEqual(first_upload.status_code, 200)

            self.client.post(
                "/police-api/companion/capture/request",
                json={"sessionId": "active", "kind": "id_scan", "deviceId": "device-b"},
            )
            second_upload = self.client.post(
                "/police-api/companion/id-scan/photo?sessionId=active",
                files={"file": ("front-b.jpg", b"front-b", "image/jpeg")},
            )
            self.assertEqual(second_upload.status_code, 200)

        latest_all = self.client.get("/police-api/companion/id-scan/latest?sessionId=active")
        self.assertEqual(latest_all.status_code, 200)
        self.assertEqual(latest_all.json().get("deviceId"), "device-b")

        latest_device_a = self.client.get("/police-api/companion/id-scan/latest?sessionId=active&deviceId=device-a")
        self.assertEqual(latest_device_a.status_code, 200)
        self.assertEqual(latest_device_a.json().get("deviceId"), "device-a")

    def test_upload_query_device_id_tags_latest_payload(self) -> None:
        with patch("handsfree_companion.server.ID_Scanner", return_value={"givenNames": "MIA", "surname": "SVENSSON", "rawText": "ocr"}):
            response = self.client.post(
                "/police-api/companion/id-scan/photo?sessionId=active&deviceId=device-query",
                files={"file": ("front.jpg", b"front", "image/jpeg")},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json().get("deviceId"), "device-query")


if __name__ == "__main__":
    unittest.main()
