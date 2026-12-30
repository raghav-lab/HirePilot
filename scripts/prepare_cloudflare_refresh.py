"""Write a minimal ignored Wrangler config for the scheduled R2 cache writer."""
import json
import os
from pathlib import Path

account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "")
if not account_id:
    raise SystemExit("CLOUDFLARE_ACCOUNT_ID is required for R2 refresh configuration.")
target = Path(os.getenv("WRANGLER_REFRESH_CONFIG", ".wrangler.refresh.jsonc"))
target.write_text(json.dumps({"name": "hirepilot-board-cache-uploader", "account_id": account_id}, indent=2) + "\n", encoding="utf-8")
print("R2 refresh configuration prepared without serializing the API token.")
