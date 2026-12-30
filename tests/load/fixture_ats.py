"""Loopback-only ATS fixture; never contacts an employer or stores user data."""
import json
import re
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

requests_seen = 0
counter_lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        global requests_seen
        path = urlsplit(self.path).path
        if path == "/__stats":
            with counter_lock:
                count = requests_seen
            body = json.dumps({"requests": count}).encode()
        else:
            pieces = path.strip("/").split("/")
            if len(pieces) != 2 or pieces[0] not in {"greenhouse", "lever", "ashby"} or not re.fullmatch(r"[a-z0-9-]{1,90}", pieces[1]):
                self.send_error(404)
                return
            with counter_lock:
                requests_seen += 1
            body = json.dumps({"jobs": [
                {
                    "id": f"fixture-{i:04d}",
                    "title": f"Synthetic Graduate Engineer 2027 {i}",
                    "location": "Bengaluru, India",
                    "employmentType": "Full time",
                    "jobUrl": f"https://example.invalid/jobs/{i}",
                    "descriptionPlain": "Synthetic load-test content. No employer or applicant data.",
                    "salaryRange": {"min": 600000, "max": 900000, "currency": "INR"},
                }
                for i in range(300)
            ]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


ThreadingHTTPServer(("127.0.0.1", int(os.getenv("HIREPILOT_FIXTURE_PORT", "9040"))), Handler).serve_forever()
