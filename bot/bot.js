// SuvHosil Telegram bot
// Every morning at 06:00 (Tashkent) it sends each farmer a 7-day watering plan
// for their region and crop, built from the live Open-Meteo forecast.
// Run:  node bot.js        (Node 18 or newer, no packages to install)
// The bot token is read from the BOT_TOKEN environment variable or from bot/.env,
// and asked for once on first start. .env and data.json are never committed.

"use strict";
const fs = require("fs");
const path = require("path");
const readline = require("readline");

const DIR = __dirname;
const ENV_FILE = path.join(DIR, ".env");
const DATA_FILE = path.join(DIR, "data.json");
const SITE = "https://zikrullox08.github.io/suvhosil/";
const SEND_HOUR = 6; // Tashkent time, UTC+5

/* ---------------- token ---------------- */
function readToken() {
  if (process.env.BOT_TOKEN) return process.env.BOT_TOKEN.trim();
  try {
    const m = fs.readFileSync(ENV_FILE, "utf8").match(/^BOT_TOKEN=(.+)$/m);
    if (m) return m[1].trim();
  } catch (e) {}
  return null;
}
function askToken() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question("Paste the bot token from @BotFather and press Enter: ", (t) => {
      rl.close();
      t = (t || "").trim();
      fs.writeFileSync(ENV_FILE, "BOT_TOKEN=" + t + "\n");
      console.log("Saved to bot/.env (this file stays on this computer only).");
      resolve(t);
    });
  });
}

/* ---------------- storage ---------------- */
let db = { offset: 0, users: {} };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch (e) {}
function save() { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); }
function user(id) {
  if (!db.users[id]) db.users[id] = { lang: null, region: null, crop: null, lastWatered: null, subscribed: true, lastSent: null };
  return db.users[id];
}

/* ---------------- Uzbek Latin -> Cyrillic ---------------- */
const MAP = { a:"а",b:"б",c:"с",d:"д",e:"е",f:"ф",g:"г",h:"ҳ",i:"и",j:"ж",k:"к",l:"л",m:"м",n:"н",o:"о",p:"п",q:"қ",r:"р",s:"с",t:"т",u:"у",v:"в",x:"х",y:"й",z:"з",w:"в" };
const AP = "ʻ'‘`";
function toCyr(s) {
  if (Array.isArray(s)) return s.map(toCyr);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], lo = ch.toLowerCase(), up = ch !== lo, nx = (s[i + 1] || "").toLowerCase();
    let r = null, skip = 0;
    if ((lo === "o" || lo === "g") && s[i + 1] && AP.includes(s[i + 1])) { r = lo === "o" ? "ў" : "ғ"; skip = 1; }
    else if (lo === "s" && nx === "h") { r = "ш"; skip = 1; }
    else if (lo === "c" && nx === "h") { r = "ч"; skip = 1; }
    else if (lo === "y" && nx === "o" && s[i + 2] && AP.includes(s[i + 2])) { r = "й"; }
    else if (lo === "y" && nx && "aoue".includes(nx)) { r = { a: "я", o: "ё", u: "ю", e: "е" }[nx]; skip = 1; }
    else if (ch === "ʼ" || ch === "’") { r = "ъ"; }
    else if (lo === "e") { r = /[A-Za-zʻʼ‘’']/.test(s[i - 1] || "") ? "е" : "э"; }
    else if (MAP[lo]) { r = MAP[lo]; }
    if (r === null) { out += ch; continue; }
    out += up ? r.toUpperCase() : r; i += skip;
  }
  return out;
}

/* ---------------- data ---------------- */
const REGIONS = [
  { uz: "Toshkent", ru: "Ташкент", en: "Tashkent", c: [41.31, 69.28] },
  { uz: "Samarqand", ru: "Самарканд", en: "Samarkand", c: [39.65, 66.96] },
  { uz: "Fargʻona", ru: "Фергана", en: "Fergana", c: [40.38, 71.79] },
  { uz: "Andijon", ru: "Андижан", en: "Andijan", c: [40.78, 72.34] },
  { uz: "Namangan", ru: "Наманган", en: "Namangan", c: [41.0, 71.67] },
  { uz: "Buxoro", ru: "Бухара", en: "Bukhara", c: [39.77, 64.42] },
  { uz: "Navoiy", ru: "Навои", en: "Navoi", c: [40.10, 65.38] },
  { uz: "Qashqadaryo", ru: "Кашкадарья", en: "Kashkadarya", c: [38.86, 65.79] },
  { uz: "Surxondaryo", ru: "Сурхандарья", en: "Surkhandarya", c: [37.22, 67.28] },
  { uz: "Jizzax", ru: "Джизак", en: "Jizzakh", c: [40.12, 67.84] },
  { uz: "Sirdaryo", ru: "Сырдарья", en: "Syrdarya", c: [40.49, 68.78] },
  { uz: "Xorazm", ru: "Хорезм", en: "Khorezm", c: [41.55, 60.63] },
  { uz: "Qoraqalpogʻiston", ru: "Каракалпакстан", en: "Karakalpakstan", c: [42.46, 59.60] },
];
const CROPS = {
  cotton:  { uz: "Paxta",    ru: "Хлопок",  en: "Cotton",     kc: 1.15, raw: 60 },
  wheat:   { uz: "Bugʻdoy",  ru: "Пшеница", en: "Wheat",      kc: 1.10, raw: 55 },
  veg:     { uz: "Sabzavot", ru: "Овощи",   en: "Vegetables", kc: 1.05, raw: 30 },
  orchard: { uz: "Bogʻ",     ru: "Сад",     en: "Orchard",    kc: 0.95, raw: 70 },
};

const TX = {
  uz: {
    welcome: "Assalomu alaykum! Men SuvHosil botiman 💧🌱\nHar kuni ertalab dalangizni qachon va qancha sugʻorish kerakligini aytaman.\n\nTilni tanlang:",
    chooseLang: "Tilni tanlang:",
    chooseRegion: "Viloyatingizni tanlang:",
    chooseCrop: "Dalangizda qaysi ekin bor?",
    lastQ: "Oxirgi marta qachon sugʻordingiz?",
    lastOpts: ["Bugun", "1–2 kun oldin", "3–5 kun oldin", "Bir haftadan koʻp"],
    done: "Tayyor! ✅ Har kuni soat 06:00 da 7 kunlik sugʻorish rejasini yuboraman.",
    head: "💧 SuvHosil · {r} · {c}",
    water: "💧 sugʻoring", skip: "✅ shart emas", rain: "🌧 yomgʻir yetadi",
    early: " (erta tongda)", windy: " (shamol: tongda yoki kechqurun)",
    rainW: "yomgʻir", mm: "mm",
    sumWater: "👉 Sugʻorish kunlari: {d}.", sumNone: "👉 Keyingi 7 kunda sugʻorish shart emas.",
    note: "Hisob ob-havo, bugʻlanish va ekin ehtiyojiga asoslangan.",
    btnWatered: "💧 Bugun sugʻordim", btnPlan: "🔄 Yangilash", btnSettings: "⚙️ Sozlamalar",
    watered: "Yozib qoʻydim: bugun sugʻorildi ✅",
    photo: "📷 Surat uchun rahmat! Kasallikni aniqlash tez orada botga qoʻshiladi. Hozircha saytimizga qarang: " + SITE,
    help: "Buyruqlar:\n/plan — 7 kunlik sugʻorish rejasi\n/settings — viloyat, ekin yoki tilni oʻzgartirish\n/stop — kunlik xabarlarni toʻxtatish\n/start — qaytadan boshlash\n\nSayt: " + SITE,
    stop: "Kunlik xabarlar toʻxtatildi. Qayta yoqish uchun /start bosing.",
    wxErr: "Ob-havoni hozir yuklab boʻlmadi. Birozdan keyin /plan ni qayta bosing.",
    needSetup: "Avval sozlab olaylik: /start",
    today: "Bugun", days: ["Du", "Se", "Chor", "Pay", "Ju", "Shan", "Yak"],
    cmds: { plan: "7 kunlik sugʻorish rejasi", settings: "Viloyat, ekin, til", stop: "Kunlik xabarlarni toʻxtatish", help: "Yordam" },
  },
  ru: {
    welcome: "Здравствуйте! Я бот SuvHosil 💧🌱\nКаждое утро я подскажу, когда и сколько поливать ваше поле.\n\nВыберите язык:",
    chooseLang: "Выберите язык:",
    chooseRegion: "Выберите ваш регион:",
    chooseCrop: "Какая культура на поле?",
    lastQ: "Когда вы поливали в последний раз?",
    lastOpts: ["Сегодня", "1–2 дня назад", "3–5 дней назад", "Больше недели"],
    done: "Готово! ✅ Каждый день в 06:00 я буду присылать план полива на 7 дней.",
    head: "💧 SuvHosil · {r} · {c}",
    water: "💧 поливать", skip: "✅ не нужно", rain: "🌧 хватит дождя",
    early: " (рано утром)", windy: " (ветер: на рассвете или вечером)",
    rainW: "дождь", mm: "мм",
    sumWater: "👉 Поливать: {d}.", sumNone: "👉 В ближайшие 7 дней полив не нужен.",
    note: "Расчёт по прогнозу погоды, испарению и потребностям культуры.",
    btnWatered: "💧 Полил сегодня", btnPlan: "🔄 Обновить", btnSettings: "⚙️ Настройки",
    watered: "Записал: сегодня был полив ✅",
    photo: "📷 Спасибо за фото! Определение болезней скоро появится в боте. Пока загляните на наш сайт: " + SITE,
    help: "Команды:\n/plan — план полива на 7 дней\n/settings — изменить регион, культуру или язык\n/stop — отключить ежедневные сообщения\n/start — начать заново\n\nСайт: " + SITE,
    stop: "Ежедневные сообщения отключены. Чтобы включить снова, нажмите /start.",
    wxErr: "Не удалось загрузить погоду. Попробуйте /plan чуть позже.",
    needSetup: "Сначала настроим бота: /start",
    today: "Сегодня", days: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
    cmds: { plan: "План полива на 7 дней", settings: "Регион, культура, язык", stop: "Отключить сообщения", help: "Помощь" },
  },
  en: {
    welcome: "Hello! I'm the SuvHosil bot 💧🌱\nEvery morning I'll tell you when and how long to water your field.\n\nChoose a language:",
    chooseLang: "Choose a language:",
    chooseRegion: "Choose your region:",
    chooseCrop: "Which crop is in your field?",
    lastQ: "When did you last water?",
    lastOpts: ["Today", "1–2 days ago", "3–5 days ago", "Over a week ago"],
    done: "All set! ✅ Every day at 06:00 I'll send you a 7-day watering plan.",
    head: "💧 SuvHosil · {r} · {c}",
    water: "💧 water", skip: "✅ no water", rain: "🌧 rain is enough",
    early: " (early morning)", windy: " (windy: dawn or evening)",
    rainW: "rain", mm: "mm",
    sumWater: "👉 Water on: {d}.", sumNone: "👉 No watering needed in the next 7 days.",
    note: "Based on the weather forecast, evaporation and your crop's needs.",
    btnWatered: "💧 I watered today", btnPlan: "🔄 Refresh", btnSettings: "⚙️ Settings",
    watered: "Noted: watered today ✅",
    photo: "📷 Thanks for the photo! Disease detection is coming to the bot soon. Meanwhile, see our website: " + SITE,
    help: "Commands:\n/plan — 7-day watering plan\n/settings — change region, crop or language\n/stop — stop daily messages\n/start — start again\n\nWebsite: " + SITE,
    stop: "Daily messages are off. Press /start to turn them back on.",
    wxErr: "Couldn't load the weather right now. Try /plan again in a moment.",
    needSetup: "Let's set things up first: /start",
    today: "Today", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    cmds: { plan: "7-day watering plan", settings: "Region, crop, language", stop: "Stop daily messages", help: "Help" },
  },
};
// text for a user's language; "uzc" is Uzbek converted to Cyrillic
function t(lang, key) {
  const base = lang === "uzc" ? "uz" : (TX[lang] ? lang : "uz");
  const v = TX[base][key];
  if (lang !== "uzc") return v;
  // keep {placeholders} and links in Latin letters
  if (typeof v === "string") return v.split(/(\{[a-z]+\}|https?:\/\/\S+|\/[a-z]+\b)/).map((p, i) => (i % 2 ? p : toCyr(p))).join("");
  if (Array.isArray(v)) return toCyr(v);
  return v;
}
function nameOf(obj, lang) { const b = lang === "uzc" ? "uz" : lang; const v = obj[b] || obj.uz; return lang === "uzc" ? toCyr(v) : v; }

/* ---------------- Telegram API ---------------- */
let TOKEN = null;
async function api(method, params) {
  const r = await fetch("https://api.telegram.org/bot" + TOKEN + "/" + method, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params || {}),
  });
  const j = await r.json().catch(() => ({ ok: false, description: "bad response" }));
  if (!j.ok) throw new Error(method + ": " + j.description);
  return j.result;
}
const send = (chat, text, extra) => api("sendMessage", Object.assign({ chat_id: chat, text, disable_web_page_preview: true }, extra || {}));
const kb = (rows) => ({ reply_markup: { inline_keyboard: rows } });

/* ---------------- keyboards ---------------- */
const langKb = () => kb([[{ text: "Oʻzbekcha", callback_data: "lang:uz" }, { text: "Ўзбекча", callback_data: "lang:uzc" }], [{ text: "Русский", callback_data: "lang:ru" }, { text: "English", callback_data: "lang:en" }]]);
function regionKb(lang) {
  const rows = [];
  REGIONS.forEach((r, i) => { if (i % 2 === 0) rows.push([]); rows[rows.length - 1].push({ text: nameOf(r, lang), callback_data: "reg:" + i }); });
  return kb(rows);
}
const cropKb = (lang) => kb(Object.keys(CROPS).map((k) => [{ text: nameOf(CROPS[k], lang), callback_data: "crop:" + k }]));
const lastKb = (lang) => kb(t(lang, "lastOpts").map((o, i) => [{ text: o, callback_data: "last:" + [0, 2, 4, 8][i] }]));
const planKb = (lang) => kb([[{ text: t(lang, "btnWatered"), callback_data: "watered" }], [{ text: t(lang, "btnPlan"), callback_data: "plan" }, { text: t(lang, "btnSettings"), callback_data: "settings" }]]);

/* ---------------- watering plan ---------------- */
function tashkentDate(d) { const x = new Date((d || new Date()).getTime() + 5 * 3600e3); return x.toISOString().slice(0, 10); }
function daysSince(iso) { if (!iso) return 3; return Math.max(0, Math.round((Date.parse(tashkentDate()) - Date.parse(iso)) / 864e5)); }

async function forecast(c) {
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + c[0] + "&longitude=" + c[1] +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration,wind_speed_10m_max&timezone=Asia%2FTashkent&forecast_days=7";
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("weather " + r.status);
  return (await r.json()).daily;
}

async function planText(u) {
  const lang = u.lang, crop = CROPS[u.crop], region = REGIONS[u.region];
  const d = await forecast(region.c);
  let def = Math.min(daysSince(u.lastWatered), 8) * crop.kc * Math.max(d.et0_fao_evapotranspiration[0] || 0, 2);
  const lines = [], waterDays = [];
  for (let i = 0; i < d.time.length; i++) {
    const rain = +d.precipitation_sum[i] || 0, et0 = +d.et0_fao_evapotranspiration[i] || 0;
    def = Math.max(0, def + crop.kc * et0 - 0.8 * rain);
    let st = "skip";
    if (def >= crop.raw) { st = "water"; def = 0; } else if (rain >= 5) st = "rain";
    const dt = new Date(d.time[i] + "T00:00:00Z");
    const name = i === 0 ? t(lang, "today") : t(lang, "days")[(dt.getUTCDay() + 6) % 7];
    const tmax = Math.round(d.temperature_2m_max[i]), tmin = Math.round(d.temperature_2m_min[i]), wind = d.wind_speed_10m_max[i] || 0;
    let status = t(lang, st);
    if (st === "water") { waterDays.push(name); status += wind >= 25 ? t(lang, "windy") : (tmax >= 30 ? t(lang, "early") : ""); }
    lines.push(name + " " + d.time[i].slice(8, 10) + "." + d.time[i].slice(5, 7) + ": " + tmax + "°/" + tmin + "°, " +
      t(lang, "rainW") + " " + rain.toFixed(1) + " " + t(lang, "mm") + " — " + status);
  }
  return t(lang, "head").replace("{r}", nameOf(region, lang)).replace("{c}", nameOf(crop, lang)) + "\n\n" +
    lines.join("\n") + "\n\n" +
    (waterDays.length ? t(lang, "sumWater").replace("{d}", waterDays.join(", ")) : t(lang, "sumNone")) + "\n" +
    t(lang, "note");
}

async function sendPlan(chat, u) {
  try { await send(chat, await planText(u), planKb(u.lang)); }
  catch (e) { console.error("plan failed for", chat, e.message); await send(chat, t(u.lang, "wxErr")).catch(() => {}); }
}

/* ---------------- handlers ---------------- */
const ready = (u) => u.lang && u.region !== null && u.crop;

async function onMessage(m) {
  const chat = m.chat.id, u = user(chat), text = (m.text || "").trim();
  if (text.startsWith("/start")) { u.subscribed = true; save(); return send(chat, TX.uz.welcome + "\n\n" + TX.ru.chooseLang, langKb()); }
  if (!u.lang) { return send(chat, TX.uz.chooseLang + " / " + TX.ru.chooseLang, langKb()); }
  if (m.photo) return send(chat, t(u.lang, "photo"));
  if (text.startsWith("/settings")) return send(chat, t(u.lang, "chooseLang"), langKb());
  if (text.startsWith("/stop")) { u.subscribed = false; save(); return send(chat, t(u.lang, "stop")); }
  if (text.startsWith("/plan")) return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup"));
  return send(chat, t(u.lang, "help"));
}

async function onCallback(q) {
  const chat = q.message.chat.id, u = user(chat), [kind, val] = q.data.split(":");
  await api("answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
  if (kind === "lang") { u.lang = val; save(); return send(chat, t(u.lang, "chooseRegion"), regionKb(u.lang)); }
  if (!u.lang) return send(chat, TX.uz.chooseLang, langKb());
  if (kind === "reg") { u.region = +val; save(); return send(chat, t(u.lang, "chooseCrop"), cropKb(u.lang)); }
  if (kind === "crop") { u.crop = val; save(); return send(chat, t(u.lang, "lastQ"), lastKb(u.lang)); }
  if (kind === "last") {
    const d = new Date(); d.setUTCDate(d.getUTCDate() - +val); u.lastWatered = tashkentDate(d); u.subscribed = true; save();
    await send(chat, t(u.lang, "done"));
    return sendPlan(chat, u);
  }
  if (kind === "watered") { u.lastWatered = tashkentDate(); save(); await send(chat, t(u.lang, "watered")); return sendPlan(chat, u); }
  if (kind === "plan") return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup"));
  if (kind === "settings") return send(chat, t(u.lang, "chooseLang"), langKb());
}

/* ---------------- daily 06:00 send ---------------- */
async function dailyTick() {
  const now = new Date(), hourTk = (now.getUTCHours() + 5) % 24, today = tashkentDate(now);
  if (hourTk < SEND_HOUR) return;
  for (const [chat, u] of Object.entries(db.users)) {
    if (!u.subscribed || !ready(u) || u.lastSent === today) continue;
    u.lastSent = today; save();
    await sendPlan(chat, u);
  }
}

/* ---------------- main loop ---------------- */
async function setCommands() {
  for (const lang of ["uz", "ru", "en"]) {
    const c = TX[lang].cmds;
    await api("setMyCommands", { commands: Object.keys(c).map((k) => ({ command: k, description: c[k] })), language_code: lang === "en" ? undefined : lang }).catch(() => {});
  }
}

async function main() {
  TOKEN = readToken() || (await askToken());
  const me = await api("getMe");
  console.log("SuvHosil bot is running as @" + me.username + ". Press Ctrl+C to stop.");
  await setCommands();
  setInterval(() => dailyTick().catch((e) => console.error("daily:", e.message)), 60 * 1000);
  for (;;) {
    try {
      const ups = await api("getUpdates", { offset: db.offset, timeout: 30, allowed_updates: ["message", "callback_query"] });
      for (const up of ups) {
        db.offset = up.update_id + 1; save();
        try {
          if (up.message) await onMessage(up.message);
          else if (up.callback_query) await onCallback(up.callback_query);
        } catch (e) { console.error("update failed:", e.message); }
      }
    } catch (e) {
      console.error("polling:", e.message);
      if (/Unauthorized|Not Found/.test(e.message)) { console.error("The bot token is wrong. Delete bot/.env and start again."); process.exit(1); }
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { planText, t, toCyr };
