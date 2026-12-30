"""Fetch every public ATS board and atomically publish fresh R2 cache objects."""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from discovery import fetch_board
from worker import load_public_boards

FIELDS = (
    "id", "title", "text", "location", "categories", "applyUrl", "absolute_url",
    "jobUrl", "hostedUrl", "employmentType", "salaryRange", "compensation",
    "descriptionPlain", "createdAt", "publishedAt", "updated_at", "descriptionText", "content",
)


def browser_payload(payload):
    """Keep the Cloudflare API shape while preserving every posting in the response."""
    if isinstance(payload, list):
        rows = payload
    elif isinstance(payload, dict) and isinstance(payload.get("jobs"), list):
        rows = payload["jobs"]
    else:
        rows = None
    if not isinstance(rows, list):
        raise ValueError("ATS response does not contain a posting list")
    output = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        output.append({
            key: value[:12000] if isinstance(value, str) else value
            for key, value in row.items()
            if key in FIELDS and value is not None
        })
    return output


def r2_upload(bucket, key, body, *, command=None, runner=subprocess.run, retries=3, delay=time.sleep):
    command = command or os.getenv("HIREPILOT_WRANGLER_BIN", "wrangler")
    config = os.getenv("WRANGLER_REFRESH_CONFIG", ".wrangler.refresh.jsonc")
    with tempfile.NamedTemporaryFile(prefix="hirepilot-r2-", suffix=".json") as file:
        file.write(body)
        file.flush()
        argv = [
            command, "r2", "object", "put", f"{bucket}/{key}", "--file", file.name,
            "--content-type", "application/json", "--remote", "--config", config,
        ]
        for attempt in range(max(1, min(int(retries), 5))):
            result = runner(argv, capture_output=True, text=True, check=False)
            if result.returncode == 0:
                return
            if attempt + 1 < retries:
                delay(min(1.0 * (2 ** attempt), 5.0))
    raise RuntimeError("R2 object upload failed")


def refresh_all(bucket, *, boards=None, fetcher=fetch_board, uploader=r2_upload, now=None):
    boards = load_public_boards() if boards is None else list(boards)
    fetched_at = int(time.time() * 1000) if now is None else int(now)
    refreshed = 0
    failures = []
    for provider, slug in boards:
        try:
            payload = browser_payload(fetcher(provider, slug))
            body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
            key = f"{provider}/{slug}"
            uploader(bucket, f"boards/{key}.json", body)
            metadata = json.dumps({"schema": 1, "fetched_at": fetched_at}, separators=(",", ":")).encode("ascii")
            uploader(bucket, f"meta/{key}.json", metadata)
            refreshed += 1
        except Exception as exc:
            failures.append((provider, slug, type(exc).__name__))
            print(f"board refresh failed for {provider}/{slug} ({type(exc).__name__})", file=sys.stderr)
    return {"catalog": len(boards), "refreshed": refreshed, "failed": len(failures), "failures": failures}


def main():
    bucket = os.getenv("R2_BUCKET_NAME", "")
    if not bucket or not os.getenv("CLOUDFLARE_API_TOKEN") or not os.getenv("CLOUDFLARE_ACCOUNT_ID"):
        sys.exit("R2 refresh needs a configured bucket, account ID, and scoped API token.")
    result = refresh_all(bucket)
    print(f"R2 public board refresh: {result['refreshed']}/{result['catalog']} boards updated; {result['failed']} failed.")
    return 1 if result["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
