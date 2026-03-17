import unittest

from handsfree_companion.server import _extract_swedish_id_fields, _extract_swedish_id_fields_with_debug


class IdScannerParserTests(unittest.TestCase):
    def test_parser_uses_required_field_names_and_omits_removed_fields(self) -> None:
        text = """
        1. ANDERSSON
        2. ANNA MARIA
        3. 1990-01-01 SWE
        4a. 2015-06-06
        4b. 2025-06-06
        4c. TRANSPORTSTYRELSEN
        4d. REF123456
        5. 900101-1234
        9. AM (2010-09-15), B (2010-09-15)
        """
        payload = _extract_swedish_id_fields(text)

        self.assertEqual(payload["issuer"], "TRANSPORTSTYRELSEN")
        self.assertEqual(payload["idReferenceNumber"], "REF123456")
        self.assertEqual(payload["categories"], "AM, B")
        self.assertEqual(payload["sex"], "Male")
        self.assertEqual(payload["nationality"], "Sweden")

        self.assertNotIn("placeOfBirth", payload)
        self.assertNotIn("restrictions", payload)
        self.assertNotIn("authority", payload)
        self.assertNotIn("referenceNumber", payload)

    def test_parser_derives_nationality_from_swedish_license_signals(self) -> None:
        text = """
        KÖRKORT
        1. TESTSSON
        2. ERIK
        4c. TRANSPORTSTYRELSEN
        5. 850101-2468
        """

        payload = _extract_swedish_id_fields(text)

        self.assertEqual(payload["nationality"], "Sweden")
        self.assertEqual(payload["sex"], "Female")

    def test_parser_keeps_categories_letters_only(self) -> None:
        text = """
        9. AM (2010-09-15), B (2011-10-20), BE
        """

        payload = _extract_swedish_id_fields(text)
        self.assertEqual(payload["categories"], "AM, B, BE")

    def test_parser_handles_compact_stacked_labels(self) -> None:
        text = """
        KÖRKORT
        1. WIDMARK
        2. TOR SIGVARD PROSPEROR
        3. 1992-08-08 -
        4a. 2010-09-16 4c. Transportstyrelsen
        4b. 2020-09-16 4d. 234211195
        5. 920808-0433
        7. Sigge Widmark
        """

        payload = _extract_swedish_id_fields_with_debug(text)
        fields = payload["structured"]["fields"]

        self.assertEqual(fields["1_last_name"], "WIDMARK")
        self.assertEqual(fields["4c_issuing_authority"], "Transportstyrelsen")
        self.assertEqual(fields["4d_personal_number"], "234211195")
        self.assertEqual(fields["5_license_number"], "920808-0433")
        self.assertTrue(fields["7_signature_present"])

    def test_parser_strips_header_tokens_from_given_names_field_only(self) -> None:
        text = """
        1. SVERIGE
        2. KÖRKORT SWEDEN ANNA MARIA
        3. 1990-01-01 SWE
        """

        payload = _extract_swedish_id_fields(text)
        self.assertEqual(payload["surname"], "SVERIGE")
        self.assertEqual(payload["givenNames"], "ANNA MARIA")


if __name__ == "__main__":
    unittest.main()
