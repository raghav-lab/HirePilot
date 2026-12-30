import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class DeployConfigTests(unittest.TestCase):
    def test_scheduled_r2_refresh_requires_an_explicit_free_tier_enable_flag(self):
        workflow = (ROOT / ".github" / "workflows" / "refresh-cloudflare-cache.yml").read_text(encoding="utf-8")
        self.assertIn("if: ${{ vars.ENABLE_CLOUDFLARE_REFRESH == 'yes' }}", workflow)
        self.assertIn("schedule:", workflow)

    def test_config_binds_d1_and_r2_without_serializing_secrets(self):
        env = os.environ.copy()
        env.update({
            "CLOUDFLARE_API_TOKEN": "synthetic-token-never-written",
            "CLOUDFLARE_ACCOUNT_ID": "synthetic-account",
            "D1_DATABASE_ID": "synthetic-d1-id",
            "D1_DATABASE_NAME": "hirepilot-test",
            "APP_ORIGIN": "https://hirepilot.example.invalid",
            "R2_BUCKET_NAME": "hirepilot-public-board-cache",
            "GOOGLE_ID": "synthetic.apps.googleusercontent.com",
            "GOOGLE_SECRET": "synthetic-secret-never-written",
        })
        env.pop("GITHUB_ENV", None)
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "wrangler.jsonc"
            result = subprocess.run(
                [sys.executable, str(ROOT / "scripts" / "prepare_cloudflare_deploy.py"), str(output)],
                cwd=ROOT, env=env, capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            config_text = output.read_text(encoding="utf-8")
            config = json.loads(config_text)
            self.assertEqual(config["d1_databases"][0]["database_id"], "synthetic-d1-id")
            self.assertEqual(config["r2_buckets"][0], {"binding": "BOARD_CACHE", "bucket_name": "hirepilot-public-board-cache"})
            self.assertNotIn("synthetic-token-never-written", config_text)
            self.assertNotIn("synthetic-secret-never-written", config_text)

    def test_missing_configuration_is_rejected(self):
        env = os.environ.copy()
        for key in (
            "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "D1_DATABASE_ID",
            "D1_DATABASE_NAME", "APP_ORIGIN", "R2_BUCKET_NAME", "GOOGLE_ID", "GOOGLE_SECRET",
        ):
            env.pop(key, None)
        env.pop("GITHUB_ENV", None)
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "prepare_cloudflare_deploy.py")],
            cwd=ROOT, env=env, capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not configured", result.stderr)


if __name__ == "__main__":
    unittest.main()
