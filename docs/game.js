'use strict';

// ---------- Telegram ----------
const tg = window.Telegram && Telegram.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); // pastga surish Mini App'ni yopmasin
}
const theme = (tg && tg.themeParams) || {};
const COL = {
  bg: theme.bg_color || '#17212b',
  text: theme.text_color || '#ffffff',
  hint: theme.hint_color || '#8b9aa7',
};
const userName = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.first_name) || "O'yinchi";
const cloud = tg && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9') ? tg.CloudStorage : null;

// Sozlamalar shu qurilmaga tegishli (bulutga yozilmaydi: telefonda ovoz kerak, planshetda emas bo'lishi mumkin)
const settings = Object.assign({ sound: true, haptic: true }, JSON.parse(localStorage.getItem('settings') || '{}'));

function haptic(kind, style) {
  if (!settings.haptic) return;
  try {
    const h = tg.HapticFeedback;
    if (kind === 'impact') h.impactOccurred(style);
    else if (kind === 'notify') h.notificationOccurred(style);
    else h.selectionChanged();
  } catch (e) { /* Telegram'dan tashqarida */ }
}

// ---------- Ovoz (fayllarsiz, WebAudio) ----------
let ac = null, lastBeep = 0;
function beep(freq, dur = 0.06, vol = 0.05) {
  if (!settings.sound) return;
  const now = performance.now();
  if (now - lastBeep < 30) return; // bir kadrda o'nlab urilish bo'lishi mumkin
  lastBeep = now;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + dur);
  } catch (e) { /* ovoz yo'q */ }
}

// ---------- Maydon (hammasi katak birligida: 1 = bitta katak) ----------
const R = 0.13;      // shar radiusi
const PAD = 0.05;    // g'ishtlar orasidagi bo'shliq
const SPEED = 16;    // katak/soniya
const LEVELS = 30;
let COLS = 7, FLOOR = 10; // rejimga qarab o'zgaradi

// G'isht shakllari: kvadrat va to'g'ri burchagi ko'rsatilgan burchakda turgan uchburchaklar.
// Hammasi bir xil aylanish yo'nalishida (soat mili bo'yicha, y pastga) — ichkarini tekshirish shunga tayanadi.
const SHAPES = {
  sq: [[0, 0], [1, 0], [1, 1], [0, 1]],
  tl: [[0, 0], [1, 0], [0, 1]],
  tr: [[0, 0], [1, 0], [1, 1]],
  bl: [[0, 0], [1, 1], [0, 1]],
  br: [[1, 0], [1, 1], [0, 1]],
};
const MIRROR = { sq: 'sq', tl: 'tr', tr: 'tl', bl: 'br', br: 'bl' };
const TRIS = ['tl', 'tr', 'bl', 'br'];

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let W, H, cell, ox, oy;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const hud = 56, bottom = 84;
  cell = Math.min(W / COLS, (H - hud - bottom) / FLOOR);
  ox = (W - cell * COLS) / 2;
  oy = hud + (H - hud - bottom - cell * FLOOR) / 2;
}
addEventListener('resize', resize);
resize();

// ---------- Darajalar (o'zimizning generator: har daraja doim bir xil chiqadi) ----------
function makeLevel(n) {
  let s = n * 9301 + 49297;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cols = 9, rows = 6 + Math.min(4, Math.floor(n / 6));
  const balls = Math.min(60, 8 + n * 2);
  const dens = Math.min(0.65, 0.35 + n * 0.012);
  const bricks = [], picks = [];
  for (let r = 1; r <= rows; r++) {
    for (let c = 0; c < 5; c++) { // chap yarmi + o'rta ustun, o'ng tomoni ko'zgu
      const m = cols - 1 - c;
      if (rnd() < dens) {
        const shape = rnd() < 0.22 ? TRIS[Math.floor(rnd() * 4)] : 'sq';
        const hp = Math.max(1, Math.round(balls * (0.3 + rnd() * 0.9)));
        bricks.push({ c, r, hp, shape });
        if (m !== c) bricks.push({ c: m, r, hp, shape: MIRROR[shape] });
      } else if (rnd() < 0.08) {
        picks.push({ c, r });
        if (m !== c) picks.push({ c: m, r });
      }
    }
  }
  if (!bricks.length) bricks.push({ c: 4, r: 2, hp: balls, shape: 'sq' });
  const total = bricks.reduce((a, k) => a + k.hp, 0);
  // simulyatsiya: tasodifiy otadigan bot ~85% darajani o'tadi; 3 yulduz uchun aniq nishon kerak
  const maxShots = Math.ceil(total / (balls * 2)) + 4;
  return { cols, floor: 15, bricks, picks, balls, maxShots };
}

// ---------- Saqlash ----------
// cheksiz rejimlar rekordi: 'endless' (reytingga ketadi) va 'hundred' (100 shar)
const BEST_KEY = { endless: 'best', hundred: 'best100' };
const bests = { endless: +localStorage.getItem('best') || 0, hundred: +localStorage.getItem('best100') || 0 };
const save = Object.assign(
  { prog: {}, gems: 0, owned: ['klassik'], skin: 'klassik', gifts: [], duelsWon: [],
    inv: { bolt: 3, boost: 3 }, daily: '', streak: 0 }, // yangi o'yinchiga 3 tadan kuchaytirgich sovg'a
  JSON.parse(localStorage.getItem('save') || 'null') ||
    { prog: JSON.parse(localStorage.getItem('prog') || '{}') }, // eski versiyadagi 'prog' kalitidan ko'chirish
);
const prog = save.prog; // {daraja: yulduzlar}
function persist() {
  const s = JSON.stringify(save);
  localStorage.setItem('save', s);
  if (cloud) cloud.setItem('save', s);
}
if (cloud) {
  cloud.getItem('save', (err, v) => { // boshqa qurilmadagi holat bilan birlashtirish
    if (err || !v) return;
    try {
      const c = JSON.parse(v);
      for (const k in c.prog) prog[k] = Math.max(prog[k] || 0, c.prog[k]);
      for (const id of c.owned || []) if (!save.owned.includes(id)) save.owned.push(id);
      for (const i of c.gifts || []) if (!save.gifts.includes(i)) save.gifts.push(i);
      if (c.inv) save.inv = c.inv; // olmos kabi: bulut — oxirgi yozilgan holat
      if ((c.daily || '') > save.daily) { save.daily = c.daily; save.streak = c.streak; }
      if (typeof c.gems === 'number') save.gems = c.gems; // bulut — oxirgi yozilgan holat (sarflangan olmos qaytib kelmasin)
      if (save.owned.includes(c.skin)) save.skin = c.skin;
      localStorage.setItem('save', JSON.stringify(save));
      refreshGems();
    } catch (e) { /* buzilgan qiymat */ }
  });
}

// ---------- Skinlar ----------
const SKINS = [
  { id: 'klassik', name: 'Klassik', color: '#ffffff', price: 0 },
  { id: 'muz', name: 'Muz', color: '#46e6ff', glow: true, price: 50 },
  { id: 'gul', name: 'Gul', color: '#ff4fa3', glow: true, price: 80 },
  { id: 'oltin', name: 'Oltin', color: '#ffd54a', glow: true, price: 120 },
  { id: 'zahar', name: 'Zahar', color: '#7dff6b', glow: true, trail: true, price: 150 },
  { id: 'olov', name: 'Olov', color: '#ff7a2f', glow: true, trail: true, price: 200 },
  { id: 'kamalak', name: 'Kamalak', color: null, glow: true, trail: true, price: 300 }, // rangi o'zgarib turadi
];
const skinOf = () => SKINS.find(s => s.id === save.skin) || SKINS[0];

// ---------- To'plamlar ----------
// To'plam yulduz bilan ochiladi; ichida darajalar ketma-ket ochiladi; tugatilsa sovg'a
const PACK_SIZE = 10, GIFT = 50;
const PACKS = [
  { name: "Boshlang'ich", from: 1, need: 0 },
  { name: "O'rta", from: 11, need: 15 },
  { name: 'Usta', from: 21, need: 35 },
];
let curPack = 0;
const totalStars = () => Object.values(prog).reduce((a, b) => a + b, 0);
const packIndex = n => Math.floor((n - 1) / PACK_SIZE);
function isUnlocked(n) {
  const p = PACKS[packIndex(n)];
  return !!p && totalStars() >= p.need && (n === p.from || (prog[n - 1] || 0) > 0);
}
const packDone = i => Array.from({ length: PACK_SIZE }, (_, j) => prog[PACKS[i].from + j] > 0).every(Boolean);

// ---------- O'yin holati ----------
let state = 'menu'; // menu | levels | aim | shoot | over
let g = null;
const parts = []; // portlash zarrachalari

function baseGame(mode, cols, floor, balls) {
  COLS = cols; FLOOR = floor;
  resize();
  parts.length = 0;
  g = { mode, turn: 0, balls, lx: COLS / 2, nextLx: null, bricks: [], picks: [], flying: [],
        toFire: 0, fireT: 0, ang: null, shotTime: 0, gained: 0, hits: 0, shots: 0,
        boost: false, rnd: Math.random };
}

// Seed'li tasodif (mulberry32): duelda ikkala o'yinchiga bir xil g'ishtlar chiqadi
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function startEndless() {
  baseGame('endless', 7, 10, 1);
  g.hpMul = 1;
  nextTurn();
}

// 100 shar: boshidan 100 ta shar, bonus yo'q, g'ishtlar HUNDRED_HP marta kuchliroq
const HUNDRED_HP = 12;
function startHundred() {
  baseGame('hundred', 7, 10, 100);
  g.hpMul = HUNDRED_HP;
  nextTurn();
}

// Duel: cheksiz rejim qoidalari, lekin g'ishtlar seed'dan; kuchaytirgichlar yo'q (adolat uchun)
function startDuel(seed, opp) {
  baseGame('duel', 7, 10, 1);
  Object.assign(g, { hpMul: 1, rnd: seeded(seed), seed, opp });
  nextTurn();
}

function startLevel(n) {
  const L = makeLevel(n);
  baseGame('level', L.cols, L.floor, L.balls);
  Object.assign(g, { level: n, bricks: L.bricks, picks: L.picks, maxShots: L.maxShots, hpRef: L.balls * 1.2 });
  state = 'aim';
}

// Cheksiz va 100 shar rejimlari: har yurishda g'ishtlar pastga tushadi
function nextTurn() {
  const ROWS = FLOOR - 1;
  g.turn++;
  for (const b of g.bricks) b.r++;
  for (const p of g.picks) p.r++;
  g.picks = g.picks.filter(p => p.r < ROWS);
  if (g.bricks.some(b => b.r >= ROWS)) return g.mode === 'duel' ? duelOver() : endlessOver();

  // Fisher–Yates: sort(() => random) brauzerlarda turlicha ishlaydi, duelda g'ishtlar farq qilib qolardi
  const rnd = g.rnd, cols = [...Array(COLS).keys()];
  for (let i = cols.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cols[i], cols[j]] = [cols[j], cols[i]];
  }
  const n = 2 + Math.floor(rnd() * Math.min(4, 1 + g.turn / 5)); // 2..5 g'isht
  for (const c of cols.slice(0, n)) {
    const shape = rnd() < 0.15 ? TRIS[Math.floor(rnd() * 4)] : 'sq';
    const hp = g.turn * g.hpMul * (rnd() < 0.25 ? 2 : 1);
    g.bricks.push({ c, r: 0, hp, shape });
  }
  if (g.mode !== 'hundred') g.picks.push({ c: cols[n], r: 0 });
  state = 'aim';
  if (g.bricks.some(b => b.r === ROWS - 1)) haptic('notify', 'warning');
  syncUI();
}

function fire() {
  g.toFire = g.balls * (g.boost ? 2 : 1);
  if (g.boost) { save.inv.boost--; persist(); } // otilgan zahoti sarflanadi (chiqib ketilsa ham)
  g.fireT = 0;
  g.nextLx = null;
  g.shotTime = 0;
  state = 'shoot';
  haptic('impact', 'medium');
  syncUI();
}

function recall() {
  if (state !== 'shoot') return;
  g.toFire = 0;
  g.flying = []; // update() keyingi kadrda yurishni yakunlaydi
  haptic('impact', 'light');
}

function endTurn() {
  if (g.nextLx != null) g.lx = g.nextLx;
  g.balls += g.gained;
  g.gained = 0;
  g.ang = null;
  g.boost = false;
  if (g.mode !== 'level') return nextTurn();
  g.shots++;
  if (!g.bricks.length) return levelOver(true);
  if (g.shots >= g.maxShots) return levelOver(false);
  state = 'aim';
  syncUI();
}

function useBolt() {
  if (state !== 'aim' || save.inv.bolt <= 0 || !g.bricks.length) return;
  save.inv.bolt--;
  persist();
  const low = Math.max(...g.bricks.map(k => k.r));
  for (const k of g.bricks) if (k.r === low) { g.hits += k.hp; k.hp = 0; burst(k); }
  g.bricks = g.bricks.filter(k => k.hp > 0);
  haptic('impact', 'heavy');
  beep(220, 0.25, 0.08);
  if (g.mode === 'level' && !g.bricks.length) return levelOver(true);
  syncUI();
}

function toggleBoost() {
  if (state !== 'aim' || save.inv.boost <= 0) return;
  g.boost = !g.boost;
  haptic('select');
  syncUI();
}

// ---------- Natija ----------
function showOver(title, big, sub, canNext) {
  $('share').classList.toggle('hidden', g.mode !== 'duel');
  $('ovTitle').textContent = title;
  $('final').textContent = big;
  $('rec').textContent = sub;
  $('next').classList.toggle('hidden', !canNext);
  $('over').classList.remove('hidden');
  syncUI();
}

function endlessOver() {
  state = 'over';
  const score = g.turn;
  const best = bests[g.mode];
  const record = score > best;
  if (record) { bests[g.mode] = score; localStorage.setItem(BEST_KEY[g.mode], score); }
  const reward = Math.floor(score / 2);
  save.gems += reward;
  persist();
  haptic('notify', record ? 'success' : 'error');
  beep(140, 0.4, 0.08);
  showOver("O'yin tugadi", score,
           `${record ? '🎉 Yangi rekord!' : `Bosqich · eng yaxshi: ${bests[g.mode]}`} · +${reward} 💎`, false);
  if (g.mode === 'endless') submitScore(score); // reyting faqat klassik cheksiz rejim uchun
}

const DUEL_WIN = 20;
function duelOver() {
  state = 'over';
  const score = g.turn, opp = g.opp;
  let title = "Natijangiz tayyor!", reward = Math.floor(score / 2);
  if (opp) {
    const won = score > opp.score;
    title = won ? `🏆 Siz yutdingiz! ${opp.name}: ${opp.score}`
          : score === opp.score ? `🤝 Durang! ${opp.name}: ${opp.score}`
          : `😕 ${opp.name} yutdi: ${opp.score}`;
    if (won && !save.duelsWon.includes(g.seed)) { // bitta duel uchun bonus bir marta
      save.duelsWon = [...save.duelsWon, g.seed].slice(-100);
      reward += DUEL_WIN;
    }
    haptic('notify', won ? 'success' : 'error');
  } else {
    haptic('notify', 'success');
  }
  save.gems += reward;
  persist();
  beep(opp && score > opp.score ? 880 : 300, 0.3, 0.07);
  showOver(title, score, `Bosqich · +${reward} 💎 · endi do'stingizga yuboring`, false);
}

// start_param: d<seed>_<bosqich>_<ism base64url> — Telegram faqat [A-Za-z0-9_-] ruxsat beradi
const b64u = str => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = str => decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/'))));
function parseDuel(p) {
  const m = /^d(\d{1,9})_(\d{1,4})_(.*)$/.exec(p || '');
  if (!m) return null;
  let name = "Do'stingiz";
  try { name = unb64u(m[3]).slice(0, 20) || name; } catch (e) { /* buzilgan ism */ }
  return { seed: +m[1], score: +m[2], name };
}
function shareDuel() {
  const param = `d${g.seed}_${g.turn}_${b64u(userName.slice(0, 20))}`;
  const link = window.APP_LINK ? `${window.APP_LINK}?startapp=${param}`
                               : `${location.origin}${location.pathname}?tgWebAppStartParam=${param}`;
  const text = `⚔️ G'isht Ovchisi dueli! Men ${g.turn}-bosqichgacha yetdim — xuddi shu g'ishtlar bilan o'tib ko'r!`;
  if (tg && tg.platform !== 'unknown') {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
  } else { // Telegram'dan tashqarida (sinov): havolani nusxalash
    navigator.clipboard && navigator.clipboard.writeText(link).catch(() => {});
    $('rec').textContent = 'Havola nusxalandi: ' + link;
  }
}

function starsFor(shots, maxShots) {
  const r = shots / maxShots;
  return r <= 0.45 ? 3 : r <= 0.7 ? 2 : 1;
}

function levelOver(win) {
  state = 'over';
  if (win) {
    const st = starsFor(g.shots, g.maxShots);
    const prev = prog[g.level] || 0;
    const reward = 5 + 10 * Math.max(0, st - prev); // har g'alabaga 5, har yangi yulduzga 10
    if (st > prev) prog[g.level] = st;
    save.gems += reward;
    persist();
    haptic('notify', 'success');
    beep(880, 0.3, 0.07);
    showOver(`Daraja ${g.level} o'tildi!`, '⭐'.repeat(st) + '☆'.repeat(3 - st),
             `${g.shots} zarba · ${g.hits} ochko · +${reward} 💎`, isUnlocked(g.level + 1));
  } else {
    haptic('notify', 'error');
    beep(140, 0.4, 0.08);
    showOver('Zarbalar tugadi', '😕', `${g.bricks.length} ta g'isht qoldi`, false);
  }
}

// ---------- Fizika ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function fixAngle(b) {
  // shar gorizontal "osilib" qolmasin
  if (Math.abs(b.vy) < 0.15) {
    b.vy = b.vy < 0 ? -0.15 : 0.15;
    const l = Math.hypot(b.vx, b.vy);
    b.vx /= l; b.vy /= l;
  }
}

function polyOf(k) {
  const s = 1 - 2 * PAD;
  return SHAPES[k.shape].map(([x, y]) => [k.c + PAD + x * s, k.r + PAD + y * s]);
}

// Shar va qavariq ko'pburchak: urilsa qaytaradi va true (zarar) beradi
function collide(b, k) {
  if (b.x + R < k.c || b.x - R > k.c + 1 || b.y + R < k.r || b.y - R > k.r + 1) return false;
  const pts = polyOf(k);
  let best = Infinity, bx = 0, by = 0, inside = true;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [qx, qy] = pts[(i + 1) % pts.length];
    const ex = qx - ax, ey = qy - ay;
    if (ex * (b.y - ay) - ey * (b.x - ax) < 0) inside = false;
    const t = clamp(((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
    const cx = ax + ex * t, cy = ay + ey * t;
    const d = (b.x - cx) ** 2 + (b.y - cy) ** 2;
    if (d < best) { best = d; bx = cx; by = cy; }
  }
  if (!inside && best >= R * R) return false;
  let nx = b.x - bx, ny = b.y - by;
  const l = Math.hypot(nx, ny) || 1;
  nx /= l; ny /= l;
  if (inside) { nx = -nx; ny = -ny; }
  if (!nx && !ny) ny = 1;
  const dot = b.vx * nx + b.vy * ny;
  b.x = bx + nx * R;
  b.y = by + ny * R;
  if (dot >= 0) return false; // allaqachon uzoqlashyapti
  b.vx -= 2 * dot * nx;
  b.vy -= 2 * dot * ny;
  fixAngle(b);
  return true;
}

function step(b, d) {
  b.x += b.vx * d;
  b.y += b.vy * d;
  if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); fixAngle(b); }
  if (b.x > COLS - R) { b.x = COLS - R; b.vx = -Math.abs(b.vx); fixAngle(b); }
  if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy); }
  if (b.y >= FLOOR - R && b.vy > 0) {
    b.done = true;
    if (g.nextLx == null) g.nextLx = clamp(b.x, R, COLS - R); // birinchi qaytgan shar yangi joyni belgilaydi
    return;
  }

  for (const k of g.bricks) {
    if (k.hp > 0 && collide(b, k)) {
      k.hp--;
      g.hits++;
      if (k.hp <= 0) {
        haptic('impact', 'light');
        beep(660 + Math.random() * 200, 0.08);
        burst(k);
      } else {
        beep(330 + Math.random() * 60, 0.03, 0.03);
      }
      break;
    }
  }

  for (const p of g.picks) {
    if (p.taken) continue;
    if (Math.hypot(b.x - (p.c + 0.5), b.y - (p.r + 0.5)) < R + 0.25) {
      p.taken = true;
      g.gained++;
      haptic('select');
      beep(990, 0.1);
    }
  }
}

function burst(k) {
  const color = brickColor(0.5);
  for (let i = 0; i < 10; i++) {
    parts.push({ x: k.c + 0.5, y: k.r + 0.5, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, life: 0.5, color });
  }
}

function update(dt) {
  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  if (state !== 'shoot') return;

  g.shotTime += dt;
  const mul = Math.min(4, 1 + Math.floor(g.shotTime / 6)); // uzoq cho'zilgan yurishni tezlashtirish
  g.fireT -= dt * mul;
  while (g.toFire > 0 && g.fireT <= 0) {
    g.flying.push({ x: g.lx, y: FLOOR - R, vx: Math.cos(g.ang), vy: Math.sin(g.ang) });
    g.toFire--;
    g.fireT += g.balls > 60 ? 0.03 : 0.05; // 100 sharni ham tez otib tugatish
  }

  const dist = SPEED * mul * dt;
  const steps = Math.ceil(dist / 0.08); // qadam < R, shar g'ishtdan o'tib ketmaydi
  for (let s = 0; s < steps; s++) {
    for (const b of g.flying) if (!b.done) step(b, dist / steps);
  }
  g.flying = g.flying.filter(b => !b.done);
  g.bricks = g.bricks.filter(k => k.hp > 0);
  g.picks = g.picks.filter(p => !p.taken);

  if (g.mode === 'level' && !g.bricks.length) { g.toFire = 0; g.flying = []; } // hammasi sindi — kutish shart emas
  if (g.toFire === 0 && g.flying.length === 0) endTurn();
}

// ---------- Boshqaruv ----------
const $ = id => document.getElementById(id);
const slider = $('slider');
let aiming = false;

function setAng(a) {
  g.ang = clamp(a, -Math.PI + 0.14, -0.14);
  slider.value = 180 + g.ang * 180 / Math.PI;
}
function aimAt(e) {
  const x = (e.clientX - ox) / cell, y = (e.clientY - oy) / cell;
  const dx = x - g.lx, dy = y - FLOOR;
  if (dy > -0.3) { g.ang = null; return; } // barmoq shardan pastda — bekor
  setAng(Math.atan2(dy, dx));
}
cv.addEventListener('pointerdown', e => { if (state === 'aim') { aiming = true; aimAt(e); } });
cv.addEventListener('pointermove', e => { if (aiming && state === 'aim') aimAt(e); });
cv.addEventListener('pointerup', () => {
  if (aiming && state === 'aim' && g.ang != null) fire();
  aiming = false;
});
cv.addEventListener('pointercancel', () => { aiming = false; if (g) g.ang = null; });

slider.addEventListener('input', () => { if (state === 'aim') g.ang = -(180 - slider.value) * Math.PI / 180; });
slider.addEventListener('change', () => { if (state === 'aim' && g.ang != null) fire(); }); // slayderni qo'yib yuborish = otish
$('recall').onclick = recall;
$('bolt').onclick = useBolt;
$('boost').onclick = toggleBoost;

function syncUI() {
  const playing = state === 'aim' || state === 'shoot';
  $('bar').classList.toggle('hidden', !playing);
  if (g) for (const id of ['bolt', 'boost']) $(id).style.visibility = g.mode === 'duel' ? 'hidden' : '';
  $('exit').classList.toggle('hidden', !playing);
  if (!g) return;
  slider.classList.toggle('hidden', state !== 'aim');
  $('recall').classList.toggle('hidden', state !== 'shoot');
  $('bolt').lastChild.textContent = save.inv.bolt;
  $('boost').lastChild.textContent = save.inv.boost;
  $('bolt').disabled = state !== 'aim' || save.inv.bolt <= 0;
  $('boost').disabled = state !== 'aim' || save.inv.boost <= 0;
  $('boost').classList.toggle('on', g.boost);
}

// ---------- Chizish ----------
function brickColor(t, a = 1) {
  // t: 0..1, kuchsizdan kuchliga: firuza → yashil → sariq → qizil
  return `hsla(${170 - 170 * t}, 90%, 60%, ${a})`;
}

function path(pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, ox + x * cell, oy + y * cell));
  ctx.closePath();
}

function draw() {
  ctx.fillStyle = COL.bg;
  ctx.fillRect(0, 0, W, H);
  if (!g || !['aim', 'shoot', 'over'].includes(state)) return;

  // maydon
  ctx.fillStyle = '#0b0e1a';
  ctx.fillRect(ox, oy, cell * COLS, cell * FLOOR);
  ctx.strokeStyle = '#46e6ff';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#46e6ff';
  ctx.shadowBlur = 8;
  ctx.strokeRect(ox, oy, cell * COLS, cell * FLOOR);
  ctx.shadowBlur = 0;
  if (g.mode !== 'level') {
    ctx.strokeStyle = 'rgba(255,80,80,0.6)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(ox, oy + (FLOOR - 1) * cell); ctx.lineTo(ox + COLS * cell, oy + (FLOOR - 1) * cell);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // HUD
  ctx.fillStyle = COL.text;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const hy = oy - 22, left = Math.max(ox + 4, 56);
  ctx.textAlign = 'left';
  ctx.fillText(g.mode === 'level' ? `Daraja ${g.level}` : `${g.mode === 'hundred' ? '💯 ' : ''}Bosqich ${g.turn}`, left, hy);
  ctx.textAlign = 'right';
  ctx.fillStyle = COL.hint;
  if (g.mode === 'level') {
    const st = starsFor(g.shots + 1, g.maxShots); // shu zarbada tugatsa olinadigan yulduz
    ctx.fillText(`${'★'.repeat(st)}${'☆'.repeat(3 - st)}  ${g.maxShots - g.shots} zarba`, ox + COLS * cell - 4, hy);
  } else {
    ctx.fillText(g.mode === 'duel' ? (g.opp ? `⚔️ ${g.opp.name}: ${g.opp.score}` : '⚔️ Duel') : `🏆 ${bests[g.mode]}`, ox + COLS * cell - 4, hy);
  }

  // g'ishtlar (neon)
  ctx.textAlign = 'center';
  ctx.lineWidth = 2;
  const ref = g.mode === 'level' ? g.hpRef : g.turn * 2 * g.hpMul;
  for (const k of g.bricks) {
    const pts = polyOf(k);
    const t = Math.min(1, k.hp / ref);
    path(pts);
    ctx.fillStyle = brickColor(t, 0.18);
    ctx.fill();
    ctx.strokeStyle = brickColor(t);
    ctx.shadowColor = brickColor(t);
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.floor(cell * (k.shape === 'sq' ? 0.34 : 0.26))}px system-ui, sans-serif`;
    ctx.fillText(k.hp, ox + cx * cell, oy + cy * cell + 1);
  }

  // bonuslar
  const pulse = 0.2 + 0.04 * Math.sin(performance.now() / 150);
  ctx.font = `bold ${Math.floor(cell * 0.2)}px system-ui, sans-serif`;
  for (const p of g.picks) {
    const x = ox + (p.c + 0.5) * cell, y = oy + (p.r + 0.5) * cell;
    ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = '#7dff6b';
    ctx.lineWidth = 3;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, pulse * cell, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillText('+1', x, y + 1);
  }

  // zarrachalar
  for (const p of parts) {
    ctx.globalAlpha = Math.max(0, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.fillRect(ox + p.x * cell - 3, oy + p.y * cell - 3, 6, 6);
  }
  ctx.globalAlpha = 1;

  // nishon chizig'i (devorlardan qaytishi bilan)
  if (state === 'aim' && g.ang != null) {
    let x = g.lx, y = FLOOR - R, vx = Math.cos(g.ang), vy = Math.sin(g.ang);
    ctx.fillStyle = '#fff';
    for (let i = 1; i <= 36 && y > 0; i++) {
      x += vx * 0.3; y += vy * 0.3;
      if (x < R || x > COLS - R) { vx = -vx; x = clamp(x, R, COLS - R); }
      ctx.globalAlpha = 1 - i / 38;
      ctx.beginPath();
      ctx.arc(ox + x * cell, oy + y * cell, cell * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // sharlar (tanlangan skin bo'yicha; shadowBlur o'rniga shaffof doira — 60 ta sharda ham tez)
  const sk = skinOf(), hue = performance.now() / 8;
  const ballColor = i => sk.color || `hsl(${(hue + i * 25) % 360}, 100%, 60%)`;
  const r = R * cell;
  ctx.lineCap = 'round';
  g.flying.forEach((b, i) => {
    const x = ox + b.x * cell, y = oy + b.y * cell, col = ballColor(i);
    ctx.fillStyle = ctx.strokeStyle = col;
    if (sk.trail) {
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = r * 1.4;
      ctx.beginPath();
      ctx.moveTo(x - b.vx * cell * 0.7, y - b.vy * cell * 0.7);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    if (sk.glow) {
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(x, y, r * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });
  if (g.toFire > 0 || state === 'aim') {
    const lx = ox + g.lx * cell, ly = oy + (FLOOR - R) * cell;
    ctx.fillStyle = ballColor(0);
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(lx, ly, r * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    const n = state === 'aim' ? g.balls * (g.boost ? 2 : 1) : g.toFire;
    ctx.fillText(`×${n}`, lx + (g.lx > COLS / 2 ? -26 : 26), ly);
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------- Reyting (ixtiyoriy server, cheksiz rejim uchun) ----------
const API = window.API_URL;

async function submitScore(score) {
  if (!API || !tg || !tg.initData) return;
  try {
    await fetch(API + '/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ init_data: tg.initData, score }),
    });
  } catch (e) { /* tarmoq xatosi — rekord baribir lokalda saqlangan */ }
}

async function loadTop() {
  if (!API) return;
  try {
    const rows = await (await fetch(API + '/top')).json();
    const ol = $('top');
    ol.replaceChildren(...rows.map(r => {
      const li = document.createElement('li');
      li.textContent = r.name; // textContent: ismlarda HTML bo'lishi mumkin
      const s = document.createElement('span');
      s.textContent = r.score;
      li.append(s);
      return li;
    }));
    $('topBox').classList.toggle('hidden', rows.length === 0);
  } catch (e) { /* server o'chiq */ }
}

// ---------- Ekranlar ----------
function hideScreens() {
  for (const id of ['menu', 'levels', 'over', 'shop', 'duel', 'settings']) $(id).classList.add('hidden');
}
function refreshGems() {
  $('gems').textContent = `💎 ${save.gems}`;
  refreshDaily();
  if (state === 'shop') renderShop();
}

function showShop() {
  state = 'shop';
  hideScreens();
  $('shop').classList.remove('hidden');
  renderShop();
  syncUI();
}
const POWERS = [
  { id: 'bolt', icon: '⚡', name: 'Chaqmoq', desc: "Eng pastki qatorni yo'q qiladi", pack: 3, price: 60 },
  { id: 'boost', icon: '💥', name: 'Ikki baravar', desc: 'Bitta zarbada sharlar 2×', pack: 3, price: 60 },
];
function buyPower(p) {
  if (save.gems < p.price) return;
  save.gems -= p.price;
  save.inv[p.id] += p.pack;
  persist();
  haptic('notify', 'success');
  beep(880, 0.2, 0.07);
  renderShop();
}
function renderShop() {
  $('shopGems').textContent = `💎 ${save.gems}`;
  $('powers').replaceChildren(...POWERS.map(p => {
    const card = document.createElement('div');
    card.className = 'skin';
    const icon = document.createElement('div');
    icon.className = 'icon';
    icon.textContent = p.icon;
    const name = document.createElement('div');
    name.textContent = `${p.name} ×${p.pack}`;
    const desc = document.createElement('small');
    desc.textContent = `${p.desc} · sizda: ${save.inv[p.id]}`;
    const btn = document.createElement('button');
    btn.textContent = `💎 ${p.price}`;
    btn.disabled = save.gems < p.price;
    btn.onclick = () => buyPower(p);
    card.append(icon, name, desc, btn);
    return card;
  }));
  $('skins').replaceChildren(...SKINS.map(s => {
    const card = document.createElement('div');
    card.className = 'skin';
    const dot = document.createElement('div');
    dot.className = 'dot';
    dot.style.background = s.color || 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)';
    if (s.glow) dot.style.boxShadow = `0 0 14px ${s.color || '#fff'}`;
    const name = document.createElement('div');
    name.textContent = s.name + (s.trail ? ' ✨' : '');
    const btn = document.createElement('button');
    if (save.skin === s.id) {
      btn.textContent = '✓ Tanlangan';
      btn.disabled = true;
    } else if (save.owned.includes(s.id)) {
      btn.textContent = 'Tanlash';
      btn.onclick = () => { save.skin = s.id; persist(); haptic('select'); renderShop(); };
    } else {
      btn.textContent = `💎 ${s.price}`;
      btn.disabled = save.gems < s.price;
      btn.onclick = () => buy(s);
    }
    card.append(dot, name, btn);
    return card;
  }));
}
function buy(s) {
  if (save.gems < s.price || save.owned.includes(s.id)) return;
  save.gems -= s.price;
  save.owned.push(s.id);
  save.skin = s.id;
  persist();
  haptic('notify', 'success');
  beep(880, 0.2, 0.07);
  renderShop();
}
// ---------- Kunlik sovg'a: ketma-ket kunlar o'sib boradi, 1 kun o'tkazib yuborilsa 1-kundan ----------
// shortcut: telefon soatiga ishonadi (soatni surib aldash mumkin) — server bo'lganda serverda tekshirish
const DAILY = [10, 15, 20, 25, 30, 40, 60];
const dayStr = ms => new Date(ms).toLocaleDateString('sv'); // YYYY-MM-DD, mahalliy vaqt
function dailyState() {
  if (save.daily === dayStr(Date.now())) return null;
  const streak = save.daily === dayStr(Date.now() - 864e5) ? save.streak % DAILY.length : 0;
  return { streak, reward: DAILY[streak] };
}
function claimDaily() {
  const d = dailyState();
  if (!d) return;
  save.daily = dayStr(Date.now());
  save.streak = d.streak + 1;
  save.gems += d.reward;
  persist();
  haptic('notify', 'success');
  beep(990, 0.3, 0.08);
  refreshGems();
}
function refreshDaily() {
  const d = dailyState(), b = $('daily');
  b.disabled = !d;
  b.classList.toggle('ready', !!d);
  b.textContent = d ? `🎁 Kunlik sovg'a: ${d.streak + 1}-kun, +${d.reward} 💎`
                    : `🎁 Ertaga yana keling · ${save.streak}-kun`;
}

function showMenu() {
  state = 'menu';
  hideScreens();
  $('menu').classList.remove('hidden');
  $('hello').textContent = `Salom, ${userName}! 👋`;
  $('best').textContent = [bests.endless && `♾️ rekord: ${bests.endless}`, bests.hundred && `💯 rekord: ${bests.hundred}`]
    .filter(Boolean).join(' · ');
  refreshGems();
  syncUI();
  loadTop();
}
// pack: 0, 1, 2 ... — yoki eng oxirgi ochiq to'plam
function showLevels(pack) {
  state = 'levels';
  hideScreens();
  $('levels').classList.remove('hidden');
  curPack = pack ?? PACKS.reduce((last, p, i) => (totalStars() >= p.need ? i : last), 0);
  renderLevels();
  syncUI();
}
function renderLevels() {
  const ts = totalStars();
  $('starsTotal').textContent = `⭐ ${ts}  ·  💎 ${save.gems}`;
  $('packs').replaceChildren(...PACKS.map((p, i) => {
    const b = document.createElement('button');
    b.textContent = ts >= p.need ? p.name : `🔒 ${p.name}\n⭐ ${p.need}`;
    b.classList.toggle('on', i === curPack);
    b.onclick = () => { curPack = i; haptic('select'); renderLevels(); };
    return b;
  }));

  const p = PACKS[curPack];
  const claimed = save.gifts.includes(curPack), done = packDone(curPack);
  const gift = $('gift');
  gift.textContent = claimed ? "🎁 Sovg'a olingan ✓" : done ? `🎁 Sovg'ani olish: +${GIFT} 💎` : `🎁 To'plamni tugating: +${GIFT} 💎`;
  gift.disabled = claimed || !done;
  gift.classList.toggle('ready', done && !claimed);
  $('packLock').textContent = ts >= p.need ? '' : `Bu to'plamni ochish uchun ⭐ ${p.need} kerak (sizda ${ts})`;

  // ilon yo'li: pastki qator chapdan o'ngga, keyingisi o'ngdan chapga, ... (pastdan yuqoriga)
  const rows = [];
  for (let row = 0; row < PACK_SIZE / 5; row++) {
    const ns = Array.from({ length: 5 }, (_, j) => p.from + row * 5 + j);
    rows.unshift(row % 2 ? ns.reverse() : ns);
  }
  const cur = Array.from({ length: PACK_SIZE }, (_, i) => p.from + i).find(n => isUnlocked(n) && !prog[n]);
  $('grid').replaceChildren(...rows.flat().map(n => {
    const b = document.createElement('button');
    const open = isUnlocked(n);
    b.disabled = !open;
    b.classList.toggle('cur', n === cur);
    b.textContent = n;
    const s = document.createElement('small');
    s.textContent = '\n' + (open ? '★'.repeat(prog[n] || 0) + '☆'.repeat(3 - (prog[n] || 0)) : '🔒');
    b.append(s);
    b.onclick = () => play(() => startLevel(n));
    return b;
  }));
}
function claimGift(i) {
  if (save.gifts.includes(i) || !packDone(i)) return;
  save.gifts.push(i);
  save.gems += GIFT;
  persist();
  haptic('notify', 'success');
  beep(990, 0.3, 0.08);
  renderLevels();
}
function play(startFn) {
  hideScreens();
  haptic('impact', 'light');
  startFn();
  syncUI();
}

$('playLevels').onclick = () => showLevels();
$('playEndless').onclick = () => play(startEndless);
$('playHundred').onclick = () => play(startHundred);
$('levelsBack').onclick = showMenu;
$('openShop').onclick = showShop;
$('daily').onclick = claimDaily;
$('shopBack').onclick = showMenu;
$('next').onclick = () => play(() => startLevel(g.level + 1));
$('again').onclick = () => play(() => ({ level: () => startLevel(g.level), endless: startEndless, hundred: startHundred,
                                           duel: () => startDuel(g.seed, g.opp) })[g.mode]());
$('toMenu').onclick = () => (g.mode === 'level' ? showLevels(packIndex(g.level)) : showMenu());
$('gift').onclick = () => claimGift(curPack);
$('exit').onclick = showMenu;
function showDuel(opp) {
  state = 'duel';
  hideScreens();
  $('duel').classList.remove('hidden');
  $('duelInfo').textContent = opp ? `⚔️ ${opp.name} sizni duelga chaqirdi! Uning natijasi: ${opp.score}-bosqich. Xuddi shu g'ishtlar bilan undan o'ting!`
                                  : '';
  $('duelAccept').classList.toggle('hidden', !opp);
  $('duelAccept').onclick = () => play(() => startDuel(opp.seed, opp));
  syncUI();
}
$('playDuel').onclick = () => showDuel(null);

function showSettings() {
  state = 'settings';
  hideScreens();
  $('settings').classList.remove('hidden');
  $('setSound').checked = settings.sound;
  $('setHaptic').checked = settings.haptic;
  syncUI();
}
for (const [id, key] of [['setSound', 'sound'], ['setHaptic', 'haptic']]) {
  $(id).onchange = () => {
    settings[key] = $(id).checked;
    localStorage.setItem('settings', JSON.stringify(settings));
    haptic('select'); // yoqilganini darhol his qilish/eshitish uchun
    beep(660, 0.08);
  };
}
$('openSettings').onclick = showSettings;
$('settingsBack').onclick = showMenu;
$('duelNew').onclick = () => play(() => startDuel(Math.floor(Math.random() * 1e9), null));
$('duelBack').onclick = showMenu;
$('share').onclick = shareDuel;

// Duel havolasi orqali ochilgan bo'lsa — to'g'ri duel ekraniga
const incoming = parseDuel((tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) ||
                           new URLSearchParams(location.search).get('tgWebAppStartParam'));
showMenu();
if (incoming) showDuel(incoming);
