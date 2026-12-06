# 🧱 G'isht Ovchisi — Telegram Mini App

Sharlarni nishonga olib otasiz (barmoq bilan yoki pastdagi slayder bilan, qo'yib yuborganda otiladi),
ular g'ishtlardan qaytib, raqamni kamaytiradi (0 bo'lsa g'isht sinadi). Kvadrat va uchburchak g'ishtlar bor,
uchburchaklar sharni qiya qaytaradi. Yashil `+1` halqa sharlar sonini oshiradi.

**🎯 Darajalar (30 ta).** Maydon tayyor, g'ishtlar pastga tushmaydi. Maqsad — zarbalar tugamasdan hamma
g'ishtni sindirish. Kamroq zarbada tugatsangiz ko'proq yulduz (≤45% → ⭐⭐⭐, ≤70% → ⭐⭐).
Darajalar 3 ta to'plamda (`PACKS`): Boshlang'ich (bepul), O'rta (⭐ 15), Usta (⭐ 35). To'plam ichida
darajalar ilon yo'li xaritasida ketma-ket ochiladi; to'plamni tugatgach 🎁 +50 💎 sovg'a olinadi. Progress `localStorage` va Telegram CloudStorage'da saqlanadi.
Darajalarni `makeLevel(n)` yaratadi (ko'zgu-simmetrik, har safar bir xil). Zarbalar chegarasi simulyatsiya
bilan sozlangan: tasodifiy otadigan bot ~85% darajani o'tadi.

**♾️ Cheksiz rejim.** Har yurishdan keyin g'ishtlar bir qator pastga tushadi. Qizil chiziqdan o'tsa —
o'yin tugaydi. Ochko = yetib borilgan bosqich, reytingga shu yuboriladi.

**💯 100 shar.** Cheksiz rejimning varianti: boshidan 100 ta shar, `+1` bonuslari yo'q, g'ishtlar
12× kuchliroq (`HUNDRED_HP`, simulyatsiyada oddiy cheksiz rejim bilan bir xil qiyinlik). Rekordi
alohida (`best100`), reytingga yuborilmaydi.

**⚔️ Duel (multiplayer).** Navbatma-navbat raqobat, server shart emas: o'yinchi duel o'ynaydi va
"📤 Do'stga yuborish" bilan havola jo'natadi (`?startapp=d<seed>_<bosqich>_<ism>`). Do'st havolani
ochsa, Mini App to'g'ri duel ekranida ochiladi va u **xuddi shu g'ishtlar** bilan o'ynaydi (seed'li
tasodif). Kim uzoqroq bosqichga yetsa yutadi, g'alaba +20 💎 (har duel uchun bir marta). Kuchaytirgichlar
o'chiq. Ishlashi uchun BotFather'da `/newapp` bilan Mini App yarating va `docs/index.html` da
`window.APP_LINK = 'https://t.me/<BotUsername>/<app_nomi>'` ni yozing.
Natija havolada turadi, shuning uchun uni qo'lda o'zgartirish mumkin — do'stona o'yin uchun yetarli.

**⚙️ Sozlamalar.** Ovoz va tebranishni yoqish/o'chirish; shu qurilmada saqlanadi (`settings`).

**💎 Olmos va 🛒 do'kon.** Har g'alaba +5 💎, har yangi yulduz +10 💎, cheksiz rejimda bosqich/2 💎.
Do'konda 7 ta shar skini (rang, yaltirash, iz, kamalak) — `SKINS` ro'yxatida. Olmos, skinlar va progress
bitta `save` obyektida: `localStorage` + CloudStorage (bulutdagi olmos soni ustun turadi).

**🎁 Kunlik sovg'a** (menyuda): ketma-ket kunlar uchun 10→15→20→25→30→40→60 💎, bir kun o'tkazib
yuborilsa 1-kundan boshlanadi (telefon soatiga ishonadi).

**Tugmalar:** ⚡ chaqmoq (eng pastki qatorni yo'q qiladi), 💥 keyingi zarbada sharlar 2×. Ular
saqlanadigan zaxiradan sarflanadi: yangi o'yinchiga 3 tadan, keyin do'konda ×3 — 60 💎. Sharlar uchayotganda **⤓ Qaytarish** hammasini darhol qaytaradi.

## Fayllar

```
docs/               ← o'yin (statik, GitHub Pages shu papkani beradi), ~20 KB
  index.html        ← ekranlar, uslub, API_URL sozlamasi
  game.js           ← o'yin mantiqi, Telegram SDK, reyting so'rovlari
bot/
  main.py           ← aiogram 3 bot + FastAPI reyting (bitta jarayon)
  requirements.txt
  test_api.py       ← initData imzo tekshiruvi sinovi
```

## 1. O'yinni lokal sinash

```powershell
cd docs; python -m http.server 8080
```
Brauzerda `http://localhost:8080` (telefon ko'rinishi uchun DevTools → mobil rejim).

## 2. GitHub Pages'ga joylash

1. GitHub'da yangi repo oching (masalan `gisht-ovchisi`), shu papkani push qiling.
2. Repo → **Settings → Pages** → Source: *Deploy from a branch* → Branch: `main`, papka: `/docs` → Save.
3. 1–2 daqiqadan so'ng o'yin manzili: `https://<login>.github.io/gisht-ovchisi/`

## 3. Bot yaratish (BotFather)

1. [@BotFather](https://t.me/BotFather) → `/newbot` → nom va username bering → **token**ni saqlang.
2. (Ixtiyoriy, menyu tugmasi) `/mybots` → botingiz → **Bot Settings → Menu Button** → o'yin URL'ini kiriting.
3. (Ixtiyoriy, `t.me/bot/app` havola) `/newapp` → botni tanlang → nom, tavsif, 640×360 rasm → URL → qisqa nom.

`/start` dagi "▶️ O'ynash" tugmasi uchun 2–3-qadamlar shart emas — bot o'zi `web_app` tugmasini yuboradi.

## 4. Botni ishga tushirish

```powershell
cd bot
pip install -r requirements.txt
$env:BOT_TOKEN="123456:ABC..."
$env:WEBAPP_URL="https://<login>.github.io/gisht-ovchisi/"
$env:WEBAPP_ORIGIN="https://<login>.github.io"
python main.py
```

Bot polling bilan ishlaydi, reyting API esa `:8000` portda.

## 5. Reytingni yoqish

Mini App faqat **HTTPS** API'ga murojaat qila oladi, shuning uchun `bot/` ni HTTPS beradigan joyga qo'ying
(Render, Railway, Fly.io yoki nginx+certbot bilan VPS). Muhit o'zgaruvchilari — 4-qadamdagi kabi
(`PORT` ni hosting o'zi beradi). Keyin `docs/index.html` da:

```js
window.API_URL = 'https://sizning-server.onrender.com';
```

va qayta push qiling. Server natijani faqat Telegram imzolagan `initData` bilan qabul qiladi (24 soatdan eski bo'lmagan).

> Diqqat: Render bepul tarifida disk vaqtinchalik — `scores.db` qayta ishga tushganda o'chadi.
> Doimiy disk ulang yoki `DB_PATH` ni doimiy papkaga yo'naltiring.

Sinov: `pip install pytest httpx; python -m pytest test_api.py`

## Keyin qo'shish mumkin bo'lgan imkoniyatlar

- Qo'lda chizilgan darajalar (JSON) va 100 tagacha kengaytirish
- Maxsus g'ishtlar: portlovchi, gorizontal/vertikal lazer, ikki baravar ochko
- "Bekor qilish" (oxirgi zarbani qaytarish) — ichki valyuta bilan
- Nishon chizig'i birinchi g'ishtgacha qaytishni ham ko'rsatsin
- Ovozni o'chirish tugmasi, fon musiqasi
- Shar terilari (skin) va ichki valyuta, Telegram Stars orqali xaridlar
- Kunlik vazifalar va bonuslar
- Do'stlar reytingi, natijani ulashish (`switchInlineQuery`)
- Telegram CloudStorage orqali rekordni qurilmalar orasida sinxronlash
- Natijani server tomonida tekshirish (yurishlar jurnalini qayta o'ynatish) — hozir aqlli o'yinchi API'ga soxta ochko yubora oladi
