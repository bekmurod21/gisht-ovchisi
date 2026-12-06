"""Bot (/start + "O'ynash" tugmasi) va reyting API bitta jarayonda.

Lokal: polling + SQLite. Render'da (RENDER_EXTERNAL_URL bor): webhook + Postgres (DATABASE_URL).
Webhook kerak, chunki bepul Render servisi uxlaydi — kiruvchi so'rov uni uyg'otadi, polling esa yo'q.
"""
import asyncio
import hashlib
import os
import sqlite3
import time
from contextlib import asynccontextmanager

import uvicorn
from aiogram import Bot, Dispatcher
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, Update, WebAppInfo
from aiogram.utils.web_app import safe_parse_webapp_init_data
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# bot/.env dagi KALIT=qiymat qatorlarini o'qish (muhit o'zgaruvchilari ustun turadi)
_env = os.path.join(os.path.dirname(__file__), ".env")
if os.path.exists(_env):
    for _line in open(_env, encoding="utf-8"):
        _k, _, _v = _line.strip().partition("=")
        if _k and not _k.startswith("#"):
            os.environ.setdefault(_k.strip(), _v.strip())

BOT_TOKEN = os.environ["BOT_TOKEN"]
WEBAPP_URL = os.environ["WEBAPP_URL"]                    # https://<login>.github.io/<repo>/
WEBAPP_ORIGIN = os.getenv("WEBAPP_ORIGIN", "*")          # https://<login>.github.io
WEBHOOK_BASE = os.getenv("RENDER_EXTERNAL_URL")          # Render o'zi beradi; bo'lmasa — polling
DATABASE_URL = os.getenv("DATABASE_URL")                 # Postgres; bo'lmasa — SQLite
# Telegram secret_token faqat [A-Za-z0-9_-] qabul qiladi; tokendan hosil qilamiz — alohida sozlama kerak emas
WEBHOOK_SECRET = hashlib.sha256(BOT_TOKEN.encode()).hexdigest()
INIT_DATA_MAX_AGE = 24 * 3600

# ---------- Ma'lumotlar bazasi ----------
SCHEMA = "CREATE TABLE IF NOT EXISTS scores (user_id BIGINT PRIMARY KEY, name TEXT, score INTEGER)"
USERS_SCHEMA = (
    "CREATE TABLE IF NOT EXISTS users (user_id BIGINT PRIMARY KEY, first_name TEXT, last_name TEXT, "
    "username TEXT, first_seen BIGINT, last_seen BIGINT)"
)
# birinchi /start vaqti saqlanadi; ism, username va oxirgi tashrif yangilanadi
USER_UPSERT = (
    "INSERT INTO users VALUES ({0}1, {0}2, {0}3, {0}4, {0}5, {0}5) ON CONFLICT (user_id) DO UPDATE SET "
    "first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, "
    "username = EXCLUDED.username, last_seen = EXCLUDED.last_seen"
)
TOP_SQL = "SELECT name, score FROM scores ORDER BY score DESC LIMIT 10"

if DATABASE_URL:
    import asyncpg

    pool = None

    async def db_init():
        global pool
        pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=3)
        await pool.execute(SCHEMA)
        await pool.execute(USERS_SCHEMA)

    async def db_user(uid, first, last, username, now):
        await pool.execute(USER_UPSERT.format("$"), uid, first, last, username, now)

    async def db_save(uid, name, score):
        await pool.execute(
            "INSERT INTO scores VALUES ($1, $2, $3) ON CONFLICT (user_id) "
            "DO UPDATE SET name = EXCLUDED.name, score = GREATEST(scores.score, EXCLUDED.score)",
            uid, name, score,
        )

    async def db_top():
        return [{"name": r["name"], "score": r["score"]} for r in await pool.fetch(TOP_SQL)]
else:
    # check_same_thread=False: endpointlar async, bitta event-loop oqimida navbat bilan ishlaydi
    db = sqlite3.connect(os.getenv("DB_PATH", "scores.db"), check_same_thread=False)
    db.execute(SCHEMA)
    db.execute(USERS_SCHEMA)

    async def db_user(uid, first, last, username, now):
        db.execute(USER_UPSERT.format("?"), (uid, first, last, username, now))
        db.commit()

    async def db_init():
        pass

    async def db_save(uid, name, score):
        db.execute(
            "INSERT INTO scores VALUES (?, ?, ?) ON CONFLICT(user_id) "
            "DO UPDATE SET name = excluded.name, score = MAX(score, excluded.score)",
            (uid, name, score),
        )
        db.commit()

    async def db_top():
        return [{"name": n, "score": s} for n, s in db.execute(TOP_SQL)]

# ---------- Bot ----------
bot = Bot(BOT_TOKEN)
dp = Dispatcher()


@dp.message(CommandStart())
async def start(message: Message):
    u = message.from_user
    await db_user(u.id, u.first_name, u.last_name, u.username, int(time.time()))
    kb = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="▶️ O'ynash", web_app=WebAppInfo(url=WEBAPP_URL)),
    ]])
    await message.answer(
        f"Salom, {message.from_user.first_name}! 👋\n\n"
        "🧱 G'isht Ovchisi — sharlarni otib, g'ishtlarni sindiring.\n"
        "G'ishtlar pastga yetib kelmasin!",
        reply_markup=kb,
    )


# ---------- API ----------
@asynccontextmanager
async def lifespan(_app):
    await db_init()
    if WEBHOOK_BASE:
        await bot.set_webhook(f"{WEBHOOK_BASE}/webhook", secret_token=WEBHOOK_SECRET)
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[WEBAPP_ORIGIN], allow_methods=["GET", "POST"], allow_headers=["*"])


@app.get("/")
async def health():
    return {"ok": True}


@app.post("/webhook")
async def webhook(request: Request, x_telegram_bot_api_secret_token: str | None = Header(None)):
    if x_telegram_bot_api_secret_token != WEBHOOK_SECRET:  # faqat Telegram yubora oladi
        raise HTTPException(403)
    update = Update.model_validate(await request.json(), context={"bot": bot})
    await dp.feed_update(bot, update)
    return {"ok": True}


class ScoreIn(BaseModel):
    init_data: str
    score: int = Field(ge=0, le=100_000)


@app.post("/score")
async def post_score(body: ScoreIn):
    try:
        data = safe_parse_webapp_init_data(BOT_TOKEN, body.init_data)  # HMAC imzo tekshiruvi
    except ValueError:
        raise HTTPException(401, "initData noto'g'ri")
    if time.time() - data.auth_date.timestamp() > INIT_DATA_MAX_AGE or not data.user:
        raise HTTPException(401, "initData eskirgan")
    await db_save(data.user.id, data.user.first_name, body.score)
    return {"ok": True}


@app.get("/top")
async def top():
    return await db_top()


async def main():
    server = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000"))))
    if WEBHOOK_BASE:
        await server.serve()
    else:
        # Render'da webhook o'rnatilgan bo'lsa, Telegram polling'ni "Conflict" bilan rad etadi —
        # bir vaqtda bitta joyda ishlatish kerak
        await asyncio.gather(dp.start_polling(bot), server.serve())


if __name__ == "__main__":
    asyncio.run(main())
