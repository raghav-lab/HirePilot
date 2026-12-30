"""Build an ignored Wrangler config from GitHub production environment values."""
import json
import os
import pathlib
import sys
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parents[1]
required = (
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "D1_DATABASE_ID",
    "D1_DATABASE_NAME",
    "APP_ORIGIN",
    "R2_BUCKET_NAME",
    "GOOGLE_ID",
    "GOOGLE_SECRET",
)
missing = [name for name in required if not os.getenv(name)]
if missing:
    sys.exit("Cloudflare deployment is not configured; set the required production environment values.")

origin = urlparse(os.environ["APP_ORIGIN"])
if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or origin.path not in ("", "/") or origin.query or origin.fragment:
    sys.exit("APP_ORIGIN must be an HTTPS origin without a path or query.")

config = json.loads((ROOT / "wrangler.jsonc").read_text(encoding="utf-8"))
config["account_id"] = os.environ["CLOUDFLARE_ACCOUNT_ID"]
config["d1_databases"] = [{
    "binding": "DB",
    "database_name": os.environ["D1_DATABASE_NAME"],
    "database_id": os.environ["D1_DATABASE_ID"],
}]
config["r2_buckets"] = [{
    "binding": "BOARD_CACHE",
    "bucket_name": os.environ["R2_BUCKET_NAME"],
}]
config["vars"] = dict(config.get("vars", {}), APP_ORIGIN=os.environ["APP_ORIGIN"], GOOGLE_ID=os.environ["GOOGLE_ID"])
path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".wrangler.deploy.jsonc"
path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
github_env = os.getenv("GITHUB_ENV")
if github_env:
    with open(github_env, "a", encoding="utf-8") as file:
        file.write("WRANGLER_CONFIG=.wrangler.deploy.jsonc\n")
print("Cloudflare configuration prepared without writing secrets to the generated file.")
