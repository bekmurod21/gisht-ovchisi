"""Imzo tekshiruvi sinovi: python -m pytest test_api.py  (yoki python test_api.py)"""
import hashlib
import hmac
import json
import os
import time
from urllib.parse import urlencode

os.environ.update(BOT_TOKEN="123:TEST", WEBAPP_URL="https://example.test/", DB_PATH=":memory:")

from fastapi.testclient import TestClient  # noqa: E402
import main  # noqa: E402


def sign(fields: dict, token="123:TEST") -> str:
    check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    return urlencode({**fields, "hash": hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()})


def init_data(age=0, token="123:TEST"):
    user = json.dumps({"id": 42, "first_name": "Ali"})
    return sign({"auth_date": str(int(time.time()) - age), "user": user}, token)


def test_scores():
    c = TestClient(main.app)
    assert c.post("/score", json={"init_data": init_data(), "score": 7}).status_code == 200
    assert c.post("/score", json={"init_data": init_data(), "score": 3}).status_code == 200  # past natija rekordni buzmaydi
    assert c.post("/score", json={"init_data": init_data(token="999:FAKE"), "score": 99}).status_code == 401
    assert c.post("/score", json={"init_data": init_data(age=2 * 86400), "score": 99}).status_code == 401
    assert c.get("/top").json() == [{"name": "Ali", "score": 7}]


def test_webhook_secret():
    c = TestClient(main.app)
    upd = {"update_id": 1}  # handler'ga tegmaydigan bo'sh update
    assert c.post("/webhook", json=upd).status_code == 403
    assert c.post("/webhook", json=upd, headers={"X-Telegram-Bot-Api-Secret-Token": "xato"}).status_code == 403
    ok = c.post("/webhook", json=upd, headers={"X-Telegram-Bot-Api-Secret-Token": main.WEBHOOK_SECRET})
    assert ok.status_code == 200


def test_users():
    import asyncio
    asyncio.run(main.db_user(5, "Vali", None, "vali", 100))
    asyncio.run(main.db_user(5, "Vali2", "Aka", None, 200))  # qayta /start: ism yangilanadi, first_seen qoladi
    assert main.db.execute("SELECT * FROM users").fetchall() == [(5, "Vali2", "Aka", None, 100, 200)]


if __name__ == "__main__":
    test_scores()
    test_webhook_secret()
    test_users()
    print("OK")
