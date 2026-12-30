import os
import json
import time
import unittest
import uuid
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from google.auth import exceptions as google_exceptions
from google.auth import jwt as google_jwt
from google.auth.crypt import RSASigner
import rsa

import auth
import server
from discovery import PostgresBoardStore


@unittest.skipUnless(os.getenv("HP_TEST_DATABASE_URL"), "HP_TEST_DATABASE_URL is not configured")
class GoogleAuthIntegration(unittest.TestCase):
    def setUp(self):
        self.store = PostgresBoardStore(os.environ["HP_TEST_DATABASE_URL"])
        self.store.ensure_schema()
        self.subjects = []
        self.client = TestClient(server.app, base_url="https://hirepilot-auth.test")
        self.env_patch = patch.dict(os.environ, {
            "HIREPILOT_AUTH_MODE": "google",
            "GOOGLE_CLIENT_ID": "synthetic-client.apps.googleusercontent.com",
            "GOOGLE_CLIENT_SECRET": "synthetic-only-secret",
        })
        self.host_patch = patch.object(server, "HOST", "hirepilot-auth.test")
        self.origin_patch = patch.object(server, "ALLOWED_ORIGIN", "https://hirepilot-auth.test")
        self.pg_patch = patch.object(server.discovery, "pg", self.store)
        self.config_patch = patch.object(server.discovery, "database_configured", True)
        for item in (self.env_patch, self.host_patch, self.origin_patch, self.pg_patch, self.config_patch):
            item.start()
            self.addCleanup(item.stop)
        self.headers = {"Origin": "https://hirepilot-auth.test", "X-HirePilot": "1"}

    def tearDown(self):
        if self.subjects:
            with self.store.pool.connection() as conn:
                conn.execute("DELETE FROM hirepilot_users WHERE google_subject = ANY(%s)", (self.subjects,))
        self.store.close()

    def login(self, client, subject):
        self.subjects.append(subject)
        start = client.get("/auth/login", follow_redirects=False)
        self.assertEqual(start.status_code, 303)
        location = urlparse(start.headers["location"])
        query = parse_qs(location.query)
        self.assertEqual(location.hostname, "accounts.google.com")
        self.assertEqual(query["scope"], ["openid email"])
        self.assertEqual(query["code_challenge_method"], ["S256"])
        state = query["state"][0]
        nonce = query["nonce"][0]
        self.assertEqual(client.cookies.get(auth.STATE_COOKIE), state)
        self.assertTrue(client.cookies.get(auth.VERIFIER_COOKIE))
        with patch("auth.exchange_code", return_value="synthetic-id-token") as exchange, \
                patch("auth.verify_identity", return_value=subject) as verify:
            callback = client.get("/auth/callback", params={"code": "synthetic-code", "state": state}, follow_redirects=False)
        self.assertEqual(callback.status_code, 303)
        self.assertEqual(exchange.call_args.args[1], "https://hirepilot-auth.test")
        self.assertEqual(verify.call_args.args[2], nonce)
        self.assertIn(auth.SESSION_COOKIE, client.cookies)
        return client.get("/api/session").json()

    def test_registration_sessions_account_isolation_and_logout(self):
        one = self.login(self.client, "synthetic-google-subject-" + uuid.uuid4().hex)
        self.assertTrue(one["signedIn"])
        self.assertTrue(one["accountId"])
        self.assertEqual(self.client.post("/api/resume", headers=self.headers, content=b"not a resume").status_code, 422)

        other_client = TestClient(server.app, base_url="https://hirepilot-auth.test")
        other = self.login(other_client, "synthetic-google-subject-" + uuid.uuid4().hex)
        self.assertNotEqual(one["accountId"], other["accountId"])
        self.assertEqual(other_client.get("/api/session").json()["accountId"], other["accountId"])

        response = self.client.post("/auth/logout", headers=self.headers)
        self.assertEqual(response.status_code, 204)
        self.assertFalse(self.client.get("/api/session").json()["signedIn"])
        self.assertEqual(self.client.post("/api/resume", headers=self.headers, content=b"not a resume").status_code, 401)
        self.assertTrue(other_client.get("/api/session").json()["signedIn"])
        other_client.close()

    def test_protected_api_rejects_anonymous_and_state_mismatch(self):
        self.assertEqual(self.client.post("/api/resume", headers=self.headers, content=b"not a resume").status_code, 401)
        start = self.client.get("/auth/login", follow_redirects=False)
        self.assertEqual(start.status_code, 303)
        response = self.client.get("/auth/callback", params={"code": "synthetic-code", "state": "wrong"}, follow_redirects=False)
        self.assertEqual(response.status_code, 400)
        self.assertFalse(self.client.get("/api/session").json()["signedIn"])


class GoogleTokenValidation(unittest.TestCase):
    def test_nonce_and_verified_email_are_required(self):
        claims = {"sub": "synthetic-sub", "nonce": "nonce-value", "email_verified": True}
        with patch("auth.id_token.verify_oauth2_token", return_value=claims):
            self.assertEqual(auth.verify_identity("token", "client-id", "nonce-value"), "synthetic-sub")
            with self.assertRaises(ValueError):
                auth.verify_identity("token", "client-id", "different-nonce")
        claims["email_verified"] = False
        with patch("auth.id_token.verify_oauth2_token", return_value=claims):
            with self.assertRaises(ValueError):
                auth.verify_identity("token", "client-id", "nonce-value")

    def test_google_library_checks_signature_audience_and_issuer(self):
        public_key, private_key = rsa.newkeys(1024)
        signer = RSASigner.from_string(private_key.save_pkcs1(), key_id="synthetic-key")
        claims = {
            "iss": "https://accounts.google.com",
            "aud": "synthetic-client",
            "iat": int(time.time()),
            "exp": int(time.time()) + 300,
            "sub": "signed-synthetic-subject",
            "nonce": "signed-nonce",
            "email_verified": True,
        }
        signed = google_jwt.encode(signer, claims)

        class SyntheticRequest:
            def __call__(self, _url, method="GET", **_kwargs):
                if method != "GET":
                    raise AssertionError("Verifier should only fetch public certificates")
                return type("SyntheticResponse", (), {
                    "status": 200,
                    "headers": {},
                    "data": json.dumps({"synthetic-key": public_key.save_pkcs1().decode()}).encode(),
                })()

        with patch("auth.GoogleRequest", return_value=SyntheticRequest()):
            self.assertEqual(auth.verify_identity(signed, "synthetic-client", "signed-nonce"), "signed-synthetic-subject")
            with self.assertRaises(ValueError):
                auth.verify_identity(signed, "different-client", "signed-nonce")
            wrong_issuer = google_jwt.encode(signer, {**claims, "iss": "https://wrong.example"})
            with self.assertRaises(google_exceptions.GoogleAuthError):
                auth.verify_identity(wrong_issuer, "synthetic-client", "signed-nonce")
            expired = google_jwt.encode(signer, {**claims, "exp": int(time.time()) - 1})
            with self.assertRaises(ValueError):
                auth.verify_identity(expired, "synthetic-client", "signed-nonce")
