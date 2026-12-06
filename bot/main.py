"""Bot (/start + "O'ynash" tugmasi) va reyting API bitta jarayonda."""
import asyncio
import os
import sqlite3
import time

import uvicorn
from aiogram import Bot, Dispatcher
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo
from aiogram.utils.web_app import safe_parse_webapp_init_data
from fastapi import FastAPI, HTTPException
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
INIT_DATA_MAX_AGE = 24 * 3600

# check_same_thread=False: endpointlar async, ya'ni bitta event-loop oqimida navbat bilan ishlaydi —
# bir vaqtda ikki oqimdan murojaat bo'lmaydi; faqat loop import qilingan oqimdan farq qilishi mumkin
db = sqlite3.connect(os.getenv("DB_PATH", "scores.db"), check_same_thread=False)
db.execute("CREATE TABLE IF NOT EXISTS scores (user_id INTEGER PRIMARY KEY, name TEXT, score INTEGER)")

# ---------- Bot ----------
dp = Dispatcher()


@dp.message(CommandStart())
async def start(message: Message):
    kb = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="▶️ O'ynash", web_app=WebAppInfo(url=WEBAPP_URL)),
    ]])
    await message.answer(
        f"Salom, {message.from_user.first_name}! 👋\n\n"
        "🧱 G'isht Ovchisi — sharlarni otib, g'ishtlarni sindiring.\n"
        "G'ishtlar pastga yetib kelmasin!",
        reply_markup=kb,
    )


# ---------- Reyting API ----------
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=[WEBAPP_ORIGIN], allow_methods=["GET", "POST"], allow_headers=["*"])


class ScoreIn(BaseModel):
    init_data: str
    score: int = Field(ge=0, le=100_000)


# async def: hammasi bitta event-loop oqimida ishlaydi, sqlite ulanishini oqimlar bo'lishmaydi
@app.post("/score")
async def post_score(body: ScoreIn):
    try:
        data = safe_parse_webapp_init_data(BOT_TOKEN, body.init_data)  # HMAC imzo tekshiruvi
    except ValueError:
        raise HTTPException(401, "initData noto'g'ri")
    if time.time() - data.auth_date.timestamp() > INIT_DATA_MAX_AGE or not data.user:
        raise HTTPException(401, "initData eskirgan")
    db.execute(
        "INSERT INTO scores VALUES (?, ?, ?) ON CONFLICT(user_id) "
        "DO UPDATE SET name = excluded.name, score = MAX(score, excluded.score)",
        (data.user.id, data.user.first_name, body.score),
    )
    db.commit()
    return {"ok": True}


@app.get("/top")
async def top():
    rows = db.execute("SELECT name, score FROM scores ORDER BY score DESC LIMIT 10")
    return [{"name": n, "score": s} for n, s in rows]


async def main():
    server = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000"))))
    await asyncio.gather(dp.start_polling(Bot(BOT_TOKEN)), server.serve())


if __name__ == "__main__":
    asyncio.run(main())
