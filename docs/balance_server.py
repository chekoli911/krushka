#!/usr/bin/env python3
"""Minimal HTTPS-facing balance API for Krushka + Arena-Collection.

Run on the owner's Mac next to the Arena-Collection bot. Expose via
Cloudflare Tunnel or ngrok, then set BALANCE_API_URL in wallet.mjs.

  export BOT_TOKEN='…'          # BotFather token — never commit
  export BALANCE_HOST=127.0.0.1
  export BALANCE_PORT=8787
  python3 docs/balance_server.py

Wire get_balance / apply_spend / apply_credit to the real Arena-Collection store.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

# Origins allowed to call this API from the browser (GitHub Pages game).
ALLOWED_ORIGINS = {
    "https://chekoli911.github.io",
    "http://127.0.0.1:8000",
    "http://localhost:8000",
}


# ---------------------------------------------------------------------------
# Arena-Collection storage stubs — replace with real reads/writes.
# ---------------------------------------------------------------------------

# In-memory demo store so the server is runnable before wiring the bot DB.
_DEMO: dict[int, int] = {}


def get_balance(tg_id: int) -> int:
    """Return coin balance for Telegram user id.

    Owner: load from Arena-Collection local storage (folder/DB next to the bot).
    """
    return int(_DEMO.get(tg_id, 0))


def apply_spend(tg_id: int, amount: int) -> int | None:
    """Deduct coins. Return new balance, or None if not enough / unknown user."""
    balance = get_balance(tg_id)
    if amount <= 0 or balance < amount:
        return None
    _DEMO[tg_id] = balance - amount
    return _DEMO[tg_id]


def apply_credit(tg_id: int, amount: int) -> int:
    """Add coins. Return new balance."""
    balance = get_balance(tg_id) + amount
    _DEMO[tg_id] = balance
    return balance


# ---------------------------------------------------------------------------
# Telegram WebApp initData validation
# https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
# ---------------------------------------------------------------------------


def validate_init_data(init_data: str, bot_token: str) -> dict[str, Any] | None:
    if not init_data or not bot_token:
        return None
    try:
        parsed = dict(urllib.parse.parse_qsl(init_data, keep_blank_values=True))
    except Exception:
        return None
    received = parsed.pop("hash", None)
    if not received:
        return None
    data_check = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received):
        return None
    user_raw = parsed.get("user")
    if not user_raw:
        return None
    try:
        user = json.loads(user_raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(user.get("id"), int):
        return None
    return user


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------


class Handler(BaseHTTPRequestHandler):
    server_version = "KrushkaBalance/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        print("%s - %s" % (self.address_string(), fmt % args))

    def _origin(self) -> str:
        return self.headers.get("Origin", "")

    def _cors(self) -> None:
        origin = self._origin()
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, X-Telegram-Init-Data, Accept",
        )
        self.send_header("Access-Control-Max-Age", "86400")

    def _json(self, code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any] | None:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 65536:
            return None
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None
        return data if isinstance(data, dict) else None

    def _auth_user(self) -> tuple[dict[str, Any] | None, int]:
        token = os.environ.get("BOT_TOKEN", "").strip()
        if not token:
            return None, 500
        init_data = self.headers.get("X-Telegram-Init-Data", "")
        user = validate_init_data(init_data, token)
        if not user:
            return None, 401
        return user, 200

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.rstrip("/") != "/balance":
            self._json(404, {"error": "not_found"})
            return
        user, status = self._auth_user()
        if status != 200 or user is None:
            self._json(status if status != 200 else 401, {"error": "unauthorized"})
            return
        qs = urllib.parse.parse_qs(parsed.query)
        try:
            tg_id = int((qs.get("tg_id") or [""])[0])
        except (TypeError, ValueError):
            self._json(400, {"error": "bad_tg_id"})
            return
        if tg_id != user["id"]:
            self._json(403, {"error": "tg_id_mismatch"})
            return
        try:
            balance = get_balance(tg_id)
        except Exception as exc:  # noqa: BLE001 — surface stub/storage failures
            self.log_message("get_balance failed: %s", exc)
            self._json(500, {"error": "storage"})
            return
        if not isinstance(balance, int) or balance < 0:
            self._json(500, {"error": "bad_balance"})
            return
        self._json(200, {"balance": balance})

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path not in ("/spend", "/credit"):
            self._json(404, {"error": "not_found"})
            return
        user, status = self._auth_user()
        if status != 200 or user is None:
            self._json(status if status != 200 else 401, {"error": "unauthorized"})
            return
        body = self._read_json()
        if not body:
            self._json(400, {"error": "bad_json"})
            return
        try:
            tg_id = int(body.get("tg_id"))
            amount = int(body.get("amount"))
        except (TypeError, ValueError):
            self._json(400, {"error": "bad_fields"})
            return
        if tg_id != user["id"] or amount <= 0:
            self._json(403 if tg_id != user["id"] else 400, {"error": "rejected"})
            return
        try:
            if path == "/spend":
                new_balance = apply_spend(tg_id, amount)
                if new_balance is None:
                    self._json(409, {"error": "insufficient"})
                    return
            else:
                new_balance = apply_credit(tg_id, amount)
        except Exception as exc:  # noqa: BLE001
            self.log_message("mutate failed: %s", exc)
            self._json(500, {"error": "storage"})
            return
        self._json(200, {"balance": int(new_balance)})


def main() -> None:
    if not os.environ.get("BOT_TOKEN", "").strip():
        raise SystemExit("Set BOT_TOKEN in the environment (BotFather token).")
    host = os.environ.get("BALANCE_HOST", "127.0.0.1")
    port = int(os.environ.get("BALANCE_PORT", "8787"))
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"Krushka balance API on http://{host}:{port}")
    print("Expose with: cloudflared tunnel --url http://%s:%s" % (host, port))
    httpd.serve_forever()


if __name__ == "__main__":
    main()
