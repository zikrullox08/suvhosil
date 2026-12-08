// SuvHosil bot: shared logic used by both the Cloudflare Worker (worker.mjs)
// and the local version (local.mjs). Storage and the bot token are passed in.

import { ensureTrial, notice, tarifText, buyButtons, trialText, planName } from "./trial.mjs";
import { FERT_CROPS, fertCropName, defaultFertCrop, seasonPlan, dueStage, reminder, fertText } from "./fert.mjs";

export const SITE = "https://zikrullox08.github.io/suvhosil/";

/* ---------------- Uzbek Latin -> Cyrillic ---------------- */
const MAP = { a:"а",b:"б",c:"с",d:"д",e:"е",f:"ф",g:"г",h:"ҳ",i:"и",j:"ж",k:"к",l:"л",m:"м",n:"н",o:"о",p:"п",q:"қ",r:"р",s:"с",t:"т",u:"у",v:"в",x:"х",y:"й",z:"з",w:"в" };
const AP = "ʻ'‘`";
export function toCyr(s) {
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
export const REGIONS = [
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
export const CROPS = {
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
    far: "~ 5–7-kunlar taxminiy, reja har kuni ertalab yangilanadi.",
    btnWatered: "💧 Bugun sugʻordim", btnPlan: "🔄 Yangilash", btnSettings: "⚙️ Sozlamalar",
    watered: "Yozib qoʻydim: bugun sugʻorildi ✅",
    photo: "📷 Surat uchun rahmat! Kasallikni aniqlash tez orada botga qoʻshiladi. Hozircha saytimizga qarang: " + SITE,
    heard: "🎙 Eshitdim: «%s»",
    voiceLong: "🎙 Ovozli xabar 1,5 daqiqadan qisqa boʻlsin. Qisqaroq qilib qayta yuboring.",
    voiceEmpty: "🎙 Ovozni tushunolmadim. Biroz balandroq va aniqroq gapirib, qayta yuboring.",
    voiceErr: "🎙 Ovozli xabarni hozir oʻqib boʻlmadi. Birozdan keyin qayta urinib koʻring yoki yozib yuboring.",
    aiErr: "Hozir javob bera olmadim. Birozdan keyin qayta soʻrang.",
    aiLimit: "Bugungi savollar limiti tugadi. Ertaga qayta soʻrang. Sugʻorish rejasi: /plan",
    help: "Savolingizni yozing yoki 🎙 ovozli xabar yuboring — AI agronom javob beradi. Barg suratini yuborsangiz, kasallikni tekshiraman.\n\nBuyruqlar:\n/plan — 7 kunlik sugʻorish rejasi\n/ogit — oʻgʻit rejasi: nima, qancha, qachon\n/tarif — tariflar va bepul oy\n/settings — viloyat, ekin yoki tilni oʻzgartirish\n/stop — kunlik xabarlarni toʻxtatish\n/start — qaytadan boshlash\n\nSayt: " + SITE,
    stop: "Kunlik xabarlar toʻxtatildi. Qayta yoqish uchun /start bosing.",
    wxErr: "Ob-havoni hozir yuklab boʻlmadi. Birozdan keyin /plan ni qayta bosing.",
    needSetup: "Avval sozlab olaylik: /start",
    today: "Bugun", days: ["Du", "Se", "Chor", "Pay", "Ju", "Shan", "Yak"],
    cmds: { plan: "7 kunlik sugʻorish rejasi", ogit: "Oʻgʻit rejasi", tarif: "Tariflar va bepul oy", settings: "Viloyat, ekin, til", stop: "Kunlik xabarlarni toʻxtatish", help: "Yordam" },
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
    far: "~ дни 5–7 приблизительные, план обновляется каждое утро.",
    btnWatered: "💧 Полил сегодня", btnPlan: "🔄 Обновить", btnSettings: "⚙️ Настройки",
    watered: "Записал: сегодня был полив ✅",
    photo: "📷 Спасибо за фото! Определение болезней скоро появится в боте. Пока загляните на наш сайт: " + SITE,
    heard: "🎙 Услышал: «%s»",
    voiceLong: "🎙 Голосовое сообщение должно быть короче 1,5 минуты. Запишите покороче.",
    voiceEmpty: "🎙 Не смог разобрать голос. Скажите чуть громче и чётче и отправьте снова.",
    voiceErr: "🎙 Не удалось прочитать голосовое сообщение. Попробуйте чуть позже или напишите текстом.",
    aiErr: "Сейчас не получилось ответить. Спросите чуть позже.",
    aiLimit: "Лимит вопросов на сегодня исчерпан. Спросите завтра. План полива: /plan",
    help: "Напишите вопрос или отправьте 🎙 голосовое — ответит ИИ-агроном. Пришлите фото листа — проверю на болезни.\n\nКоманды:\n/plan — план полива на 7 дней\n/ogit — план удобрений: что, сколько, когда\n/tarif — тарифы и бесплатный месяц\n/settings — изменить регион, культуру или язык\n/stop — отключить ежедневные сообщения\n/start — начать заново\n\nСайт: " + SITE,
    stop: "Ежедневные сообщения отключены. Чтобы включить снова, нажмите /start.",
    wxErr: "Не удалось загрузить погоду. Попробуйте /plan чуть позже.",
    needSetup: "Сначала настроим бота: /start",
    today: "Сегодня", days: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
    cmds: { plan: "План полива на 7 дней", ogit: "План удобрений", tarif: "Тарифы", settings: "Регион, культура, язык", stop: "Отключить сообщения", help: "Помощь" },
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
    far: "~ days 5–7 are approximate; the plan is updated every morning.",
    btnWatered: "💧 I watered today", btnPlan: "🔄 Refresh", btnSettings: "⚙️ Settings",
    watered: "Noted: watered today ✅",
    photo: "📷 Thanks for the photo! Disease detection is coming to the bot soon. Meanwhile, see our website: " + SITE,
    heard: "🎙 I heard: «%s»",
    voiceLong: "🎙 Please keep voice messages under 1.5 minutes.",
    voiceEmpty: "🎙 I couldn't make out the voice. Please speak a bit louder and clearer, then send it again.",
    voiceErr: "🎙 Couldn't read the voice message right now. Try again in a moment or type it.",
    aiErr: "Couldn't answer right now. Please ask again in a moment.",
    aiLimit: "Today's question limit is used up. Ask again tomorrow. Watering plan: /plan",
    help: "Type a question or send a 🎙 voice message — the AI agronomist will answer. Send a leaf photo and I'll check it for disease.\n\nCommands:\n/plan — 7-day watering plan\n/ogit — fertilizer plan: what, how much, when\n/tarif — plans and the free month\n/settings — change region, crop or language\n/stop — stop daily messages\n/start — start again\n\nWebsite: " + SITE,
    stop: "Daily messages are off. Press /start to turn them back on.",
    wxErr: "Couldn't load the weather right now. Try /plan again in a moment.",
    needSetup: "Let's set things up first: /start",
    today: "Today", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    cmds: { plan: "7-day watering plan", ogit: "Fertilizer plan", tarif: "Plans and prices", settings: "Region, crop, language", stop: "Stop daily messages", help: "Help" },
  },
};

// Text in a user's language; "uzc" is Uzbek converted to Cyrillic,
// keeping {placeholders}, links and /commands in Latin letters.
export function t(lang, key) {
  const base = lang === "uzc" ? "uz" : (TX[lang] ? lang : "uz");
  const v = TX[base][key];
  if (lang !== "uzc") return v;
  if (typeof v === "string") return v.split(/(\{[a-z]+\}|https?:\/\/\S+|\/[a-z]+\b)/).map((p, i) => (i % 2 ? p : toCyr(p))).join("");
  if (Array.isArray(v)) return toCyr(v);
  return v;
}
export function loc(lang, s) {
  if (lang !== "uzc") return s;
  return s.split(/(https?:\/\/\S+|(?<!\S)\/[a-z]+\b|\b[NPK]\b|SuvHosil|Telegram|\bID\b)/).map((p, i) => (i % 2 ? p : toCyr(p))).join("");
}
function nameOf(obj, lang) { const b = lang === "uzc" ? "uz" : lang; const v = obj[b] || obj.uz; return lang === "uzc" ? toCyr(v) : v; }

/* ---------------- dates (Tashkent is UTC+5, no daylight saving) ---------------- */
export function tashkentDate(d) { return new Date((d || new Date()).getTime() + 5 * 3600e3).toISOString().slice(0, 10); }
export function tashkentHour(d) { return ((d || new Date()).getUTCHours() + 5) % 24; }
function daysSince(iso) { if (!iso) return 3; return Math.max(0, Math.round((Date.parse(tashkentDate()) - Date.parse(iso)) / 864e5)); }

/* ---------------- weather + watering plan ---------------- */
export async function forecast(c) {
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + c[0] + "&longitude=" + c[1] +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration,wind_speed_10m_max&timezone=Asia%2FTashkent&forecast_days=7";
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("weather " + r.status);
  return (await r.json()).daily;
}

// Rain the plan can count on. Forecast rain is the least certain number, so it is
// discounted by its probability and ignored when the chance is below 40%.
export function rainCredit(rain, prob) {
  if (prob == null || isNaN(prob)) return 0.8 * rain;
  if (prob < 40) return 0;
  return 0.8 * rain * Math.min(1, prob / 100);
}

// Soil water levels per crop (volumetric water content, %): "full" is field capacity,
// "refill" is the level at which watering should start. Used with field sensors.
export const SOIL = {
  cotton:  { full: 34, refill: 22 },
  wheat:   { full: 32, refill: 20 },
  veg:     { full: 36, refill: 26 },
  orchard: { full: 35, refill: 24 },
};
const SENSOR_TX = {
  uz: "📡 Sensor ({n}): tuproq namligi {v}% · {a} daqiqa oldin",
  ru: "📡 Датчик ({n}): влажность почвы {v}% · {a} мин назад",
  en: "📡 Sensor ({n}): soil moisture {v}% · {a} min ago",
};

// sensor (optional): { vwc, ageMin, name } — the freshest reading from the farmer's field.
// With a sensor, today's water shortage comes from the real soil moisture instead of an estimate.
export function planText(u, d, sensor) {
  const lang = u.lang, crop = CROPS[u.crop], region = REGIONS[u.region];
  let def = Math.min(daysSince(u.lastWatered), 8) * crop.kc * Math.max(d.et0_fao_evapotranspiration[0] || 0, 2);
  let sensorLine = "";
  if (sensor && sensor.vwc != null) {
    const soil = SOIL[u.crop] || SOIL.cotton;
    def = Math.max(0, crop.raw * (soil.full - sensor.vwc) / (soil.full - soil.refill));
    const tpl = lang === "uzc" ? toCyr(SENSOR_TX.uz) : (SENSOR_TX[lang] || SENSOR_TX.uz);
    sensorLine = tpl.replace("{n}", sensor.name || "").replace("{v}", sensor.vwc).replace("{a}", sensor.ageMin) + "\n";
  }
  const lines = [], waterDays = [];
  for (let i = 0; i < d.time.length; i++) {
    const rain = +d.precipitation_sum[i] || 0, et0 = +d.et0_fao_evapotranspiration[i] || 0;
    const prob = d.precipitation_probability_max ? d.precipitation_probability_max[i] : null;
    def = Math.max(0, def + crop.kc * et0 - rainCredit(rain, prob));
    let st = "skip";
    if (def >= crop.raw) { st = "water"; def = 0; } else if (rain >= 5 && (prob == null || prob >= 60)) st = "rain";
    const dt = new Date(d.time[i] + "T00:00:00Z");
    const name = i === 0 ? t(lang, "today") : t(lang, "days")[(dt.getUTCDay() + 6) % 7];
    const tmax = Math.round(d.temperature_2m_max[i]), tmin = Math.round(d.temperature_2m_min[i]), wind = d.wind_speed_10m_max[i] || 0;
    let status = t(lang, st);
    if (st === "water") { waterDays.push(name); status += wind >= 25 ? t(lang, "windy") : (tmax >= 30 ? t(lang, "early") : ""); }
    lines.push(name + " " + d.time[i].slice(8, 10) + "." + d.time[i].slice(5, 7) + ": " + tmax + "°/" + tmin + "°, " +
      t(lang, "rainW") + " " + rain.toFixed(1) + " " + t(lang, "mm") + (prob != null && rain >= 0.5 ? " (" + prob + "%)" : "") + " — " + status + (i >= 4 ? " ~" : ""));
  }
  return t(lang, "head").replace("{r}", nameOf(region, lang)).replace("{c}", nameOf(crop, lang)) + "\n" + sensorLine + "\n" +
    lines.join("\n") + "\n\n" +
    (waterDays.length ? t(lang, "sumWater").replace("{d}", waterDays.join(", ")) : t(lang, "sumNone")) + "\n" +
    t(lang, "note") + "\n" + t(lang, "far");
}

/* ---------------- the bot ---------------- */
// store: { get(id) -> user|null, put(id, user), all() -> [[id, user], ...] }  (all async)
// onPhoto (optional): async ({ chat, user, photo, api, send }) => …  handles leaf photos.
// onLogin (optional): async ({ chat, from, code, user, send }) => …  website sign-in via /start login_<code>.
// getSensor (optional): async (chat) => { vwc, ageMin, name } | null  — the farmer's latest field reading.
// getAlerts (optional): async (user) => [{ id, text }]  — disease warnings for the farmer's region + crop.
// ask (optional): async ({ text, user }) => { reply, action }  — AI agronomist; action: watered | plan | settings | null.
// onVoice (optional): async ({ file_id, user, api }) => text  — speech to text for voice messages.
// onBuy (optional): async ({ chat, user, plan, from }) => …  a farmer asked for a paid plan (tell the owner).
export function createBot({ token, store, onPhoto, onLogin, getSensor, ask, onVoice, getAlerts, onBuy }) {
  async function api(method, params) {
    const r = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params || {}),
    });
    const j = await r.json().catch(() => ({ ok: false, description: "bad response" }));
    if (!j.ok) throw new Error(method + ": " + j.description);
    return j.result;
  }
  const send = (chat, text, extra) => api("sendMessage", Object.assign({ chat_id: chat, text, disable_web_page_preview: true }, extra || {}));
  const kb = (rows) => ({ reply_markup: { inline_keyboard: rows } });

  const langKb = () => kb([[{ text: "Oʻzbekcha", callback_data: "lang:uz" }, { text: "Ўзбекча", callback_data: "lang:uzc" }], [{ text: "Русский", callback_data: "lang:ru" }, { text: "English", callback_data: "lang:en" }]]);
  function regionKb(lang) {
    const rows = [];
    REGIONS.forEach((r, i) => { if (i % 2 === 0) rows.push([]); rows[rows.length - 1].push({ text: nameOf(r, lang), callback_data: "reg:" + i }); });
    return kb(rows);
  }
  const cropKb = (lang) => kb(Object.keys(CROPS).map((k) => [{ text: nameOf(CROPS[k], lang), callback_data: "crop:" + k }]));
  const lastKb = (lang) => kb(t(lang, "lastOpts").map((o, i) => [{ text: o, callback_data: "last:" + [0, 2, 4, 8][i] }]));
  const planKb = (lang) => kb([[{ text: t(lang, "btnWatered"), callback_data: "watered" }], [{ text: t(lang, "btnPlan"), callback_data: "plan" }, { text: t(lang, "btnSettings"), callback_data: "settings" }]]);

  // fertilizer plan (/ogit)
  const fertCropKb = (lang) => { const rows = []; FERT_CROPS.forEach((k, i) => { if (i % 2 === 0) rows.push([]); rows[rows.length - 1].push({ text: loc(lang, fertCropName(k, lang)), callback_data: "fc:" + k }); }); return kb(rows); };
  const fertHaKb = () => kb([[0.5, 1, 2], [3, 5, 10], [20, 50, 100]].map((r) => r.map((h) => ({ text: String(h).replace(".", ","), callback_data: "fh:" + h }))));
  const fertPlanKb = (lang) => kb([[{ text: loc(lang, fertText(lang, "btnCrop")), callback_data: "fcrop" }, { text: loc(lang, fertText(lang, "btnHa")), callback_data: "fha" }]]);
  async function fertStart(chat, u) {
    const f = u.fert || {};
    if (!f.crop) return send(chat, loc(u.lang, fertText(u.lang, "pickCrop")), fertCropKb(u.lang));
    if (!(f.ha > 0)) { u.awaitHa = true; await store.put(chat, u); return send(chat, loc(u.lang, fertText(u.lang, "pickHa")), fertHaKb()); }
    return send(chat, loc(u.lang, seasonPlan(f.crop, f.ha, u.lang, SITE)), fertPlanKb(u.lang));
  }
  async function setHa(chat, u, ha) {
    u.fert = Object.assign({}, u.fert, { ha: Math.round(ha * 100) / 100 }); u.awaitHa = false; await store.put(chat, u);
    return fertStart(chat, u);
  }
  // With the morning plan: once per feeding stage per season, for the farmer's fertilizer crop.
  async function fertReminder(chat, u) {
    const key = (u.fert && u.fert.crop) || defaultFertCrop(u.crop); if (!key) return;
    const today = tashkentDate(), s = dueStage(key, today); if (s < 0) return;
    const id = key + ":" + s + ":" + today.slice(0, 4), seen = u.fertSeen || [];
    if (seen.includes(id)) return;
    await send(chat, loc(u.lang, reminder(key, s, u.fert && u.fert.ha, u.lang)), kb([[{ text: loc(u.lang, fertText(u.lang, "btnFull")), callback_data: "fplan" }]]));
    u.fertSeen = [...seen, id].slice(-30); await store.put(chat, u);
  }

  // free trial and plans (/tarif)
  async function sendTarif(chat, u) {
    const rows = buyButtons(u.lang).map((row) => row.map((b) => ({ text: loc(u.lang, b.text), callback_data: b.callback_data })));
    return send(chat, loc(u.lang, tarifText(u, chat, u.lang, tashkentDate(), SITE)), kb(rows));
  }
  async function trialNotice(chat, u) {
    const today = tashkentDate(); let changed = ensureTrial(u, today);
    const note = notice(u, today, u.lang);
    if (note) { changed = true; await send(chat, loc(u.lang, note), kb([[{ text: loc(u.lang, trialText(u.lang, "btnTarif")), callback_data: "tarif" }]])); }
    if (changed) await store.put(chat, u);
  }

  const blank = () => ({ lang: null, region: null, crop: null, lastWatered: null, subscribed: true, lastSent: null });
  const ready = (u) => u.lang && u.region !== null && u.crop;

  async function sendPlan(chat, u, cache) {
    try {
      const key = u.region;
      let d = cache && cache[key];
      if (!d) { d = await forecast(REGIONS[u.region].c); if (cache) cache[key] = d; }
      const sensor = getSensor ? await getSensor(chat).catch(() => null) : null;
      await send(chat, planText(u, d, sensor), planKb(u.lang));
      if (getAlerts) {
        const seen = u.seenAlerts || [];
        const fresh = (await getAlerts(u).catch(() => [])).filter((a) => !seen.includes(a.id));
        for (const a of fresh) await send(chat, a.text).catch(() => {});
        if (fresh.length) { u.seenAlerts = [...seen, ...fresh.map((a) => a.id)].slice(-20); await store.put(chat, u); }
      }
      await fertReminder(chat, u).catch((e) => console.error("fert reminder", chat, e.message));
      await trialNotice(chat, u).catch((e) => console.error("trial notice", chat, e.message));
      return true;
    } catch (e) {
      console.error("plan failed for", chat, e.message);
      await send(chat, t(u.lang, "wxErr")).catch(() => {});
      return false;
    }
  }

  const typing = (chat) => api("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => {});

  // A typed or spoken question → AI agronomist. "heard" is the transcript of a voice message.
  async function answer(chat, u, q, heard) {
    typing(chat);
    const head = heard ? t(u.lang, "heard").replace("%s", q.length > 300 ? q.slice(0, 300) + "…" : q) + "\n\n" : "";
    let r;
    try { r = await ask({ text: q, user: u }); }
    catch (e) { console.error("ask failed", e.message); return send(chat, head + t(u.lang, e.message === "limit" ? "aiLimit" : "aiErr")); }
    if (r.action === "watered") {
      u.lastWatered = tashkentDate(); await store.put(chat, u);
      await send(chat, head + r.reply + "\n\n" + t(u.lang, "watered"));
      return ready(u) ? sendPlan(chat, u) : null;
    }
    if (r.action === "plan") { await send(chat, head + r.reply); return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup")); }
    if (r.action === "settings") { await send(chat, head + r.reply); return send(chat, t(u.lang, "chooseLang"), langKb()); }
    return send(chat, head + r.reply);
  }

  async function onVoiceMessage(chat, u, v) {
    if ((v.duration || 0) > 90) return send(chat, t(u.lang, "voiceLong"));
    typing(chat);
    let q;
    try { q = await onVoice({ file_id: v.file_id, user: u, api }); }
    catch (e) { console.error("voice failed", e.message); return send(chat, t(u.lang, e.message === "limit" ? "aiLimit" : "voiceErr")); }
    if (!q) return send(chat, t(u.lang, "voiceEmpty"));
    return answer(chat, u, q, true);
  }

  async function onMessage(m) {
    const chat = String(m.chat.id), u = (await store.get(chat)) || blank(), text = (m.text || "").trim();
    const login = text.match(/^\/start login_([a-f0-9]{16,64})$/);
    if (login && onLogin) {
      u.subscribed = true; await store.put(chat, u);
      await onLogin({ chat, from: m.from || {}, code: login[1], user: u, send });
      if (u.lang) return;
      return send(chat, TX.uz.welcome + "\n\n" + TX.ru.chooseLang, langKb());
    }
    if (text.startsWith("/start")) { u.subscribed = true; await store.put(chat, u); return send(chat, TX.uz.welcome + "\n\n" + TX.ru.chooseLang, langKb()); }
    if (!u.lang) { await store.put(chat, u); return send(chat, TX.uz.chooseLang + " / " + TX.ru.chooseLang, langKb()); }
    if (m.photo) return onPhoto ? onPhoto({ chat, user: u, photo: m.photo, api, send }) : send(chat, t(u.lang, "photo"));
    if (text.startsWith("/settings")) return send(chat, t(u.lang, "chooseLang"), langKb());
    if (text.startsWith("/stop")) { u.subscribed = false; await store.put(chat, u); return send(chat, t(u.lang, "stop")); }
    if (text.startsWith("/plan")) return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup"));
    if (text.startsWith("/ogit") || text.startsWith("/fert")) return fertStart(chat, u);
    if (text.startsWith("/tarif") || text.startsWith("/narx") || text.startsWith("/price")) return sendTarif(chat, u);
    if (u.awaitHa && text) {
      const m2 = text.replace(",", ".").match(/^\s*(\d+(?:\.\d+)?)\s*(ga|га|ha|gektar|гектар\S*)?\s*$/i);
      if (m2 && +m2[1] > 0 && +m2[1] <= 100000) return setHa(chat, u, +m2[1]);
      u.awaitHa = false; await store.put(chat, u);
    }
    if ((m.voice || m.audio) && onVoice && ask) return onVoiceMessage(chat, u, m.voice || m.audio);
    if (text && !text.startsWith("/") && ask) return answer(chat, u, text, false);
    return send(chat, t(u.lang, "help"));
  }

  async function onCallback(q) {
    const chat = String(q.message.chat.id), u = (await store.get(chat)) || blank(), [kind, val] = q.data.split(":");
    await api("answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
    if (kind === "lang") { u.lang = val; await store.put(chat, u); return send(chat, t(u.lang, "chooseRegion"), regionKb(u.lang)); }
    if (!u.lang) return send(chat, TX.uz.chooseLang, langKb());
    if (kind === "reg") { u.region = +val; await store.put(chat, u); return send(chat, t(u.lang, "chooseCrop"), cropKb(u.lang)); }
    if (kind === "crop") { u.crop = val; await store.put(chat, u); return send(chat, t(u.lang, "lastQ"), lastKb(u.lang)); }
    if (kind === "last") {
      const d = new Date(); d.setUTCDate(d.getUTCDate() - +val);
      u.lastWatered = tashkentDate(d); u.subscribed = true; await store.put(chat, u);
      ensureTrial(u, tashkentDate()); await store.put(chat, u);
      await send(chat, t(u.lang, "done") + "\n\n" + loc(u.lang, trialText(u.lang, "start")));
      return sendPlan(chat, u);
    }
    if (kind === "watered") { u.lastWatered = tashkentDate(); await store.put(chat, u); await send(chat, t(u.lang, "watered")); return sendPlan(chat, u); }
    if (kind === "plan") return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup"));
    if (kind === "settings") return send(chat, t(u.lang, "chooseLang"), langKb());
    if (kind === "fc" && FERT_CROPS.includes(val)) { u.fert = Object.assign({}, u.fert, { crop: val }); await store.put(chat, u); return fertStart(chat, u); }
    if (kind === "fh" && +val > 0) return setHa(chat, u, +val);
    if (kind === "fplan") return fertStart(chat, u);
    if (kind === "tarif") return sendTarif(chat, u);
    if (kind === "buy" && ["farmer", "pro", "cluster"].includes(val)) {
      const today = tashkentDate();
      if (u.buyAsked === today) return send(chat, loc(u.lang, trialText(u.lang, "askedAgain")));
      u.buyAsked = today; u.buyPlan = val; await store.put(chat, u);
      if (onBuy) await onBuy({ chat, user: u, plan: val, from: q.from || {} }).catch((e) => console.error("buy notify", e.message));
      const name = planName(val, u.lang);
      return send(chat, loc(u.lang, trialText(u.lang, "asked").split("{p}").join(name).split("{id}").join(chat)));
    }
    if (kind === "fcrop") return send(chat, loc(u.lang, fertText(u.lang, "pickCrop")), fertCropKb(u.lang));
    if (kind === "fha") { u.awaitHa = true; await store.put(chat, u); return send(chat, loc(u.lang, fertText(u.lang, "pickHa")), fertHaKb()); }
  }

  return {
    api,
    async handleUpdate(up) {
      if (up.message) return onMessage(up.message);
      if (up.callback_query) return onCallback(up.callback_query);
    },
    // Sends today's plan to farmers who haven't had it yet. `limit` caps how many
    // in one run (Cloudflare's free plan allows ~50 outgoing requests per run).
    async dailySend(limit) {
      const today = tashkentDate(), cache = {};
      let sent = 0;
      for (const [chat, u] of await store.all()) {
        if (!u.subscribed || !ready(u) || u.lastSent === today) continue;
        if (limit && sent >= limit) break;
        u.lastSent = today; await store.put(chat, u);
        await sendPlan(chat, u, cache);
        sent++;
      }
      return sent;
    },
    async setCommands() {
      for (const lang of ["uz", "ru", "en"]) {
        const c = TX[lang].cmds;
        const params = { commands: Object.keys(c).map((k) => ({ command: k, description: c[k] })) };
        if (lang !== "en") params.language_code = lang;
        await api("setMyCommands", params).catch(() => {});
      }
    },
  };
}
