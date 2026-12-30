"""Google OIDC login and opaque PostgreSQL-backed sessions for remote FastAPI."""
import hashlib
import base64
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

SESSION_SECONDS = 7 * 24 * 60 * 60
OAUTH_SECONDS = 5 * 60
SESSION_COOKIE = "__Host-hirepilot-session"
STATE_COOKIE = "__Host-hirepilot-oauth-state"
NONCE_COOKIE = "__Host-hirepilot-oauth-nonce"
VERIFIER_COOKIE = "__Host-hirepilot-oauth-verifier"


class PostgresAuthStore:
    """Persist account identity and token hashes, never profile or OAuth tokens."""

    def __init__(self, pool):
        self.pool = pool

    def create_user(self, subject):
        with self.pool.connection() as conn:
            row = conn.execute(
                "INSERT INTO hirepilot_users (google_subject) VALUES (%s) "
                "ON CONFLICT (google_subject) DO UPDATE SET google_subject = EXCLUDED.google_subject "
                "RETURNING user_id::text",
                (subject,),
            ).fetchone()
        return row[0]

    def create_session(self, token_hash, user_id, expires_at):
        with self.pool.connection() as conn:
            conn.execute(
                "DELETE FROM hirepilot_sessions WHERE expires_at <= %s", (datetime.now(timezone.utc),)
            )
            conn.execute(
                "INSERT INTO hirepilot_sessions (token_hash, user_id, expires_at) VALUES (%s, %s, %s)",
                (token_hash, user_id, expires_at),
            )

    def resolve_session(self, token_hash, now):
        with self.pool.connection() as conn:
            row = conn.execute(
                "SELECT user_id::text FROM hirepilot_sessions WHERE token_hash = %s AND expires_at > %s",
                (token_hash, now),
            ).fetchone()
        return row[0] if row else None

    def revoke_session(self, token_hash):
        with self.pool.connection() as conn:
            conn.execute("DELETE FROM hirepilot_sessions WHERE token_hash = %s", (token_hash,))

    def ping(self):
        with self.pool.connection() as conn:
            conn.execute("SELECT user_id FROM hirepilot_users LIMIT 1")


def configured(origin, host, database_ready):
    return bool(
        os.getenv("HIREPILOT_AUTH_MODE", "local") == "google"
        and os.getenv("GOOGLE_CLIENT_ID", "").strip()
        and os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
        and origin.startswith("https://")
        and origin.removeprefix("https://") == host
        and database_ready
    )


def digest(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def _cookie(response, name, value, max_age):
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )


def _clear_oauth(response):
    for name in (STATE_COOKIE, NONCE_COOKIE, VERIFIER_COOKIE):
        _cookie(response, name, "", 0)


def start_login(origin):
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    params = urlencode({
        "client_id": os.environ["GOOGLE_CLIENT_ID"],
        "redirect_uri": origin + "/auth/callback",
        "response_type": "code",
        "scope": "openid email",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    })
    response = RedirectResponse("https://accounts.google.com/o/oauth2/v2/auth?" + params, status_code=303)
    for name, value in ((STATE_COOKIE, state), (NONCE_COOKIE, nonce), (VERIFIER_COOKIE, verifier)):
        _cookie(response, name, value, OAUTH_SECONDS)
    return response


def exchange_code(code, origin, verifier):
    response = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "code": code,
            "client_id": os.environ["GOOGLE_CLIENT_ID"],
            "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
            "redirect_uri": origin + "/auth/callback",
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        },
        timeout=10,
        follow_redirects=False,
    )
    if response.status_code != 200:
        raise ValueError("OAuth code exchange failed")
    payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("id_token"), str):
        raise ValueError("OAuth ID token is missing")
    return payload["id_token"]


def verify_identity(token, client_id, expected_nonce):
    claims = id_token.verify_oauth2_token(token, GoogleRequest(), client_id)
    if claims.get("nonce") != expected_nonce or claims.get("email_verified") not in (True, "true"):
        raise ValueError("Google identity was not verified")
    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject or len(subject) > 255:
        raise ValueError("Google subject is invalid")
    return subject


def finish_login(request: Request, origin, store):
    state = request.cookies.get(STATE_COOKIE, "")
    nonce = request.cookies.get(NONCE_COOKIE, "")
    verifier = request.cookies.get(VERIFIER_COOKIE, "")
    code = request.query_params.get("code", "")
    query_state = request.query_params.get("state", "")
    if (
        not re.fullmatch(r"[A-Za-z0-9_-]{43}", state)
        or not re.fullmatch(r"[A-Za-z0-9_-]{43}", nonce)
        or not re.fullmatch(r"[A-Za-z0-9_-]{64}", verifier)
        or not code or len(code) > 2048 or not code.isascii()
        or not re.fullmatch(r"[A-Za-z0-9_-]{43}", query_state)
        or not secrets.compare_digest(state, query_state)
    ):
        response = JSONResponse({"error": "Google sign-in could not be completed."}, status_code=400)
        _clear_oauth(response)
        return response
    try:
        client_id = os.environ["GOOGLE_CLIENT_ID"]
        token = exchange_code(code, origin, verifier)
        subject = verify_identity(token, client_id, nonce)
    except Exception:
        response = JSONResponse({"error": "Google sign-in could not be completed."}, status_code=502)
        _clear_oauth(response)
        return response
    try:
        user_id = store.create_user(subject)
        session = secrets.token_urlsafe(32)
        expires = datetime.now(timezone.utc) + timedelta(seconds=SESSION_SECONDS)
        store.create_session(digest(session), user_id, expires)
    except Exception:
        response = JSONResponse({"error": "Account session storage is unavailable."}, status_code=503)
        _clear_oauth(response)
        return response
    response = RedirectResponse("/", status_code=303, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
    _clear_oauth(response)
    _cookie(response, SESSION_COOKIE, session, SESSION_SECONDS)
    return response


def current_user(request: Request, store):
    token = request.cookies.get(SESSION_COOKIE, "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", token):
        return None
    return store.resolve_session(digest(token), datetime.now(timezone.utc))


def logout(request: Request, store):
    token = request.cookies.get(SESSION_COOKIE, "")
    if re.fullmatch(r"[A-Za-z0-9_-]{43,128}", token):
        store.revoke_session(digest(token))
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    _cookie(response, SESSION_COOKIE, "", 0)
    return response
