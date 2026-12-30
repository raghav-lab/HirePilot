import json
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from scripts.refresh_cloudflare_r2 import browser_payload, refresh_all, r2_upload
from worker import load_public_boards


class R2RefreshTests(unittest.TestCase):
    def test_payload_preserves_postings_and_matches_worker_shape(self):
        payload = {"jobs": [
            {"id": "synthetic-1", "title": "Developer", "descriptionPlain": "x" * 12001, "privateField": "discard"},
            {"id": "synthetic-2", "text": "Analyst"},
            {"id": "synthetic-3"},
        ]}
        result = browser_payload(payload)
        self.assertEqual(len(result), 3)
        self.assertEqual(result[0]["descriptionPlain"], "x" * 12000)
        self.assertNotIn("privateField", result[0])
        self.assertEqual(result[1]["text"], "Analyst")
        self.assertEqual(browser_payload([]), [])
        with self.assertRaises(ValueError):
            browser_payload({"error": "not a job list"})

    def test_refresh_attempts_catalog_and_writes_data_then_freshness(self):
        boards = load_public_boards()
        writes = []
        def fetcher(provider, slug):
            return {"jobs": [{"id": provider + "-" + slug, "title": "Synthetic role"}]}
        def upload(bucket, key, body):
            writes.append((bucket, key, body))
        result = refresh_all("private-test-bucket", boards=boards, fetcher=fetcher, uploader=upload, now=1234)
        self.assertEqual(result, {"catalog": 107, "refreshed": 107, "failed": 0, "failures": []})
        self.assertEqual(len(writes), 214)
        self.assertEqual(writes[0][1], f"boards/{boards[0][0]}/{boards[0][1]}.json")
        self.assertEqual(writes[1][1], f"meta/{boards[0][0]}/{boards[0][1]}.json")
        self.assertEqual(json.loads(writes[1][2]), {"schema": 1, "fetched_at": 1234})

    def test_failed_refresh_does_not_write_over_previous_r2_snapshot(self):
        writes = []
        result = refresh_all(
            "private-test-bucket", boards=[("ashby", "synthetic-board")],
            fetcher=lambda *_: (_ for _ in ()).throw(TimeoutError("synthetic")),
            uploader=lambda *values: writes.append(values), now=1234,
        )
        self.assertEqual(result["failed"], 1)
        self.assertEqual(writes, [])

    def test_wrangler_upload_retries_without_printing_failure_details(self):
        calls = []
        def runner(argv, **kwargs):
            calls.append((argv, kwargs))
            return SimpleNamespace(returncode=1 if len(calls) == 1 else 0, stderr="synthetic secret")
        r2_upload("private-test-bucket", "boards/lever/test.json", b"[]", runner=runner, delay=lambda _: None)
        self.assertEqual(len(calls), 2)
        self.assertIn("--remote", calls[-1][0])
        self.assertNotIn("synthetic secret", repr(calls))


if __name__ == "__main__":
    unittest.main()
