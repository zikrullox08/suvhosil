// SuvHosil bot: shared logic used by both the Cloudflare Worker (worker.mjs)
// and the local version (local.mjs). Storage and the bot token are passed in.

import { findEvents, warningText } from "./wxalerts.mjs";
import { weeklyText } from "./weekly.mjs";
import { inviteLink, shareUrl, inviteMessage, referText, creditInviter } from "./refer.mjs";
import { cleanHa, haForCrop, logWater, fieldsOf, saveFields, syncMain, newFieldId, cleanName, fieldLimit, fieldText, fieldName, fill } from "./fields.mjs";
import { ensureTrial, notice, tarifText, buyButtons, trialText, planName, status } from "./trial.mjs";
import { FERT_CROPS, fertCropName, defaultFertCrop, seasonPlan, dueStage, reminder, fertText, stageName } from "./fert.mjs";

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
    help: "Savolingizni yozing yoki 🎙 ovozli xabar yuboring — AI agronom javob beradi. Barg suratini yuborsangiz, kasallikni tekshiraman.\n\nBuyruqlar:\n/plan — 7 kunlik sugʻorish rejasi\n/ogit — oʻgʻit rejasi: nima, qancha, qachon\n/tarif — tariflar va bepul oy\n/dala — dalalarim: qoʻshish, nom berish, oʻchirish\n/taklif — qoʻshnilarni taklif qilish: 15 ta = +1 oy bepul\n/settings — viloyat, ekin yoki tilni oʻzgartirish\n/stop — kunlik xabarlarni toʻxtatish\n/start — qaytadan boshlash\n\nSayt: " + SITE,
    stop: "Kunlik xabarlar toʻxtatildi. Qayta yoqish uchun /start bosing.",
    wxErr: "Ob-havoni hozir yuklab boʻlmadi. Birozdan keyin /plan ni qayta bosing.",
    needSetup: "Avval sozlab olaylik: /start",
    today: "Bugun", days: ["Du", "Se", "Chor", "Pay", "Ju", "Shan", "Yak"],
    cmds: { plan: "7 kunlik sugʻorish rejasi", ogit: "Oʻgʻit rejasi", dala: "Dalalarim", taklif: "Qoʻshnini taklif qilish", tarif: "Tariflar va bepul oy", settings: "Viloyat, ekin, til", stop: "Kunlik xabarlarni toʻxtatish", help: "Yordam" },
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
    help: "Напишите вопрос или отправьте 🎙 голосовое — ответит ИИ-агроном. Пришлите фото листа — проверю на болезни.\n\nКоманды:\n/plan — план полива на 7 дней\n/ogit — план удобрений: что, сколько, когда\n/tarif — тарифы и бесплатный месяц\n/dala — мои поля: добавить, переименовать, удалить\n/taklif — пригласить соседей: 15 = +1 месяц бесплатно\n/settings — изменить регион, культуру или язык\n/stop — отключить ежедневные сообщения\n/start — начать заново\n\nСайт: " + SITE,
    stop: "Ежедневные сообщения отключены. Чтобы включить снова, нажмите /start.",
    wxErr: "Не удалось загрузить погоду. Попробуйте /plan чуть позже.",
    needSetup: "Сначала настроим бота: /start",
    today: "Сегодня", days: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
    cmds: { plan: "План полива на 7 дней", ogit: "План удобрений", dala: "Мои поля", taklif: "Пригласить соседа", tarif: "Тарифы", settings: "Регион, культура, язык", stop: "Отключить сообщения", help: "Помощь" },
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
    help: "Type a question or send a 🎙 voice message — the AI agronomist will answer. Send a leaf photo and I'll check it for disease.\n\nCommands:\n/plan — 7-day watering plan\n/ogit — fertilizer plan: what, how much, when\n/tarif — plans and the free month\n/dala — my fields: add, rename, delete\n/taklif — invite neighbours: 15 = +1 free month\n/settings — change region, crop or language\n/stop — stop daily messages\n/start — start again\n\nWebsite: " + SITE,
    stop: "Daily messages are off. Press /start to turn them back on.",
    wxErr: "Couldn't load the weather right now. Try /plan again in a moment.",
    needSetup: "Let's set things up first: /start",
    today: "Today", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    cmds: { plan: "7-day watering plan", ogit: "Fertilizer plan", dala: "My fields", taklif: "Invite a neighbour", tarif: "Plans and prices", settings: "Region, crop, language", stop: "Stop daily messages", help: "Help" },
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
  return s.split(/(https?:\/\/\S+|\{[a-z]+\}|(?<![A-Za-z0-9\u0400-\u04FF])\/[a-z]+\b|\b[NPK]\b|SuvHosil|Telegram|\bID\b)/).map((p, i) => (i % 2 ? p : toCyr(p))).join("");
}
function nameOf(obj, lang) { const b = lang === "uzc" ? "uz" : lang; const v = obj[b] || obj.uz; return lang === "uzc" ? toCyr(v) : v; }

/* ---------------- dates (Tashkent is UTC+5, no daylight saving) ---------------- */
export function tashkentDate(d) { return new Date((d || new Date()).getTime() + 5 * 3600e3).toISOString().slice(0, 10); }
export function tashkentHour(d) { return ((d || new Date()).getUTCHours() + 5) % 24; }
function daysSince(iso) { if (!iso) return 3; return Math.max(0, Math.round((Date.parse(tashkentDate()) - Date.parse(iso)) / 864e5)); }

/* ---------------- weather + watering plan ---------------- */
// The last 6 days, today and the next 6 days in one list (13 days), for the Sunday summary.
export async function weekWeather(c) {
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + c[0] + "&longitude=" + c[1] +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration,wind_speed_10m_max&timezone=Asia%2FTashkent&past_days=6&forecast_days=7";
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("weather " + r.status);
  return (await r.json()).daily;
}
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
  const lang = u.lang, crop = CROPS[u.crop], region = REGIONS[u.region], p = planCalc(u, d, sensor);
  return t(lang, "head").replace("{r}", nameOf(region, lang)).replace("{c}", nameOf(crop, lang)) + "\n" + p.sensorLine + "\n" +
    p.lines.join("\n") + "\n\n" +
    (p.waterDays.length ? t(lang, "sumWater").replace("{d}", p.waterDays.join(", ")) : t(lang, "sumNone")) + "\n" +
    t(lang, "note") + "\n" + t(lang, "far");
}
// The day-by-day water balance of one field (u.crop, u.lastWatered, u.lang) against the forecast d.
export function planCalc(u, d, sensor) {
  const lang = u.lang, crop = CROPS[u.crop];
  let def = Math.min(daysSince(u.lastWatered), 8) * crop.kc * Math.max(d.et0_fao_evapotranspiration[0] || 0, 2);
  let sensorLine = "";
  if (sensor && sensor.vwc != null) {
    const soil = SOIL[u.crop] || SOIL.cotton;
    def = Math.max(0, crop.raw * (soil.full - sensor.vwc) / (soil.full - soil.refill));
    const tpl = lang === "uzc" ? toCyr(SENSOR_TX.uz) : (SENSOR_TX[lang] || SENSOR_TX.uz);
    sensorLine = tpl.replace("{n}", sensor.name || "").replace("{v}", sensor.vwc).replace("{a}", sensor.ageMin) + "\n";
  }
  const lines = [], waterDays = [], days = [];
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
    days.push({ date: d.time[i], st, tmax, tmin, rain: Math.round(rain * 10) / 10, prob: prob == null ? null : prob });
    lines.push(name + " " + d.time[i].slice(8, 10) + "." + d.time[i].slice(5, 7) + ": " + tmax + "°/" + tmin + "°, " +
      t(lang, "rainW") + " " + rain.toFixed(1) + " " + t(lang, "mm") + (prob != null && rain >= 0.5 ? " (" + prob + "%)" : "") + " — " + status + (i >= 4 ? " ~" : ""));
  }
  return { lines, waterDays, sensorLine, days };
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
  function regionKb(lang, pre) {
    const rows = [];
    REGIONS.forEach((r, i) => { if (i % 2 === 0) rows.push([]); rows[rows.length - 1].push({ text: nameOf(r, lang), callback_data: (pre || "reg") + ":" + i }); });
    return kb(rows);
  }
  const cropKb = (lang, pre) => kb(Object.keys(CROPS).map((k) => [{ text: nameOf(CROPS[k], lang), callback_data: (pre || "crop") + ":" + k }]));
  const lastKb = (lang, pre) => kb(t(lang, "lastOpts").map((o, i) => [{ text: o, callback_data: (pre || "last") + ":" + [0, 2, 4, 8][i] }]));
  const planKb = (lang, multi) => kb(multi
    ? [[{ text: t(lang, "btnWatered"), callback_data: "watered" }], [{ text: loc(lang, fieldText(lang, "btnDetail")), callback_data: "fdet" }, { text: loc(lang, fieldText(lang, "btnFields")), callback_data: "fields" }], [{ text: t(lang, "btnPlan"), callback_data: "plan" }, { text: t(lang, "btnSettings"), callback_data: "settings" }]]
    : [[{ text: t(lang, "btnWatered"), callback_data: "watered" }], [{ text: t(lang, "btnPlan"), callback_data: "plan" }, { text: t(lang, "btnSettings"), callback_data: "settings" }]]);

  // fertilizer plan (/ogit)
  const fertCropKb = (lang) => { const rows = []; FERT_CROPS.forEach((k, i) => { if (i % 2 === 0) rows.push([]); rows[rows.length - 1].push({ text: loc(lang, fertCropName(k, lang)), callback_data: "fc:" + k }); }); return kb(rows); };
  const fertHaKb = () => kb([[0.5, 1, 2], [3, 5, 10], [20, 50, 100]].map((r) => r.map((h) => ({ text: String(h).replace(".", ","), callback_data: "fh:" + h }))));
  const fertPlanKb = (lang) => kb([[{ text: loc(lang, fertText(lang, "btnCrop")), callback_data: "fcrop" }, { text: loc(lang, fertText(lang, "btnHa")), callback_data: "fha" }]]);
  async function fertStart(chat, u) {
    const f = u.fert || {};
    if (!f.crop) return send(chat, loc(u.lang, fertText(u.lang, "pickCrop")), fertCropKb(u.lang));
    if (!(f.ha > 0)) { const fh = haForCrop(u, f.crop, defaultFertCrop); if (fh > 0) { u.fert = Object.assign({}, f, { ha: fh }); await store.put(chat, u); return fertStart(chat, u); } }
    if (!(f.ha > 0)) { u.awaitHa = true; await store.put(chat, u); return send(chat, loc(u.lang, fertText(u.lang, "pickHa")), fertHaKb()); }
    return send(chat, loc(u.lang, seasonPlan(f.crop, f.ha, u.lang, SITE)), fertPlanKb(u.lang));
  }
  async function setHa(chat, u, ha) {
    u.fert = Object.assign({}, u.fert, { ha: Math.round(ha * 100) / 100 }); u.awaitHa = false; await store.put(chat, u);
    return fertStart(chat, u);
  }
  // With the morning plan: once per feeding stage per season, for the farmer's fertilizer crop.
  async function fertReminder(chat, u) {
    const keys = [...new Set([u.fert && u.fert.crop, ...fieldsOf(u).map((f) => defaultFertCrop(f.crop))].filter(Boolean))];
    const today = tashkentDate();
    for (const key of keys) {
      const s = dueStage(key, today); if (s < 0) continue;
      const id = key + ":" + s + ":" + today.slice(0, 4), seen = u.fertSeen || [];
      if (seen.includes(id)) continue;
      const ha = haForCrop(u, key, defaultFertCrop) || (u.fert && u.fert.crop === key ? u.fert.ha : 0);
      await send(chat, loc(u.lang, reminder(key, s, ha, u.lang)), kb([[{ text: loc(u.lang, fertText(u.lang, "btnFull")), callback_data: "fplan" }]]));
      u.fertSeen = [...seen, id].slice(-30); await store.put(chat, u);
    }
  }

  // Frost and heat warnings for every field whose crop is in a sensitive stage; each event once
  // (one message per kind, region and date, listing the fields it touches).
  async function wxWarnings(chat, u, cache) {
    const list = fieldsOf(u), groups = {}, multi = list.length > 1;
    for (let i = 0; i < list.length; i++) {
      const x = list[i], d = await regionForecast(x.region, cache);
      for (const ev of findEvents(x.crop, d)) {
        const key = ev.kind + ":" + x.region + ":" + ev.date;
        const label = (multi ? fname(x, i, u.lang) + " · " : nameOf(REGIONS[x.region], u.lang) + " · ") + cropName(x.crop, u.lang);
        if (!groups[key]) groups[key] = { ev, fields: [] };
        groups[key].fields.push({ label, crop: x.crop });
        if (ev.kind === "frost" ? ev.t < groups[key].ev.t : ev.t > groups[key].ev.t) groups[key].ev = ev;
      }
    }
    const seen = u.wxSeen || [], fresh = Object.keys(groups).filter((k) => !seen.includes(k));
    for (const k of fresh) {
      const g = groups[k];
      // field names stay as the farmer typed them; only the warning text is converted for Cyrillic
      const text = loc(u.lang, warningText(g.ev, g.fields.map((f, j) => ({ label: "\u0000" + j + "\u0000", crop: f.crop })), u.lang))
        .replace(/\u0000(\d+)\u0000/g, (m, j) => g.fields[+j].label);
      await send(chat, text);
    }
    if (fresh.length) { u.wxSeen = [...seen, ...fresh].slice(-40); await store.put(chat, u); }
  }

  // The Sunday summary for one farmer. Weather: the last 6 days + today (index 6) + the next 6 days.
  async function weeklyMessage(u, cache) {
    const list = fieldsOf(u), today = tashkentDate(), lang = u.lang, days = t(lang, "days");
    const dayName = (iso) => days[(new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7];
    const fields = [];
    let from = today, to = today;
    for (let i = 0; i < list.length; i++) {
      const x = list[i], key = "w" + x.region;
      if (!cache[key]) cache[key] = await weekWeather(REGIONS[x.region].c);
      const d = cache[key], ti = d.time.indexOf(today) > -1 ? d.time.indexOf(today) : 6, past = [];
      for (let k = Math.max(0, ti - 6); k <= ti; k++) past.push(k);
      from = d.time[past[0]]; to = d.time[ti];
      const rain = past.reduce((s, k) => s + (+d.precipitation_sum[k] || 0), 0);
      const crop = CROPS[x.crop] || CROPS.cotton;
      let hot = past[0]; past.forEach((k) => { if ((+d.temperature_2m_max[k] || -99) > (+d.temperature_2m_max[hot] || -99)) hot = k; });
      const tmins = past.map((k) => +d.temperature_2m_min[k]).filter((v) => !isNaN(v)), tmaxs = past.map((k) => +d.temperature_2m_max[k]).filter((v) => !isNaN(v));
      const waterings = (u.wlog || []).filter((w) => w.f === x.id && w.d >= from && w.d <= to).length;
      // next week: the water balance from tomorrow on
      const next = {}; Object.keys(d).forEach((k) => { if (Array.isArray(d[k])) next[k] = d[k].slice(ti + 1, ti + 8); });
      const nextDays = next.time && next.time.length ? planCalc({ lang, crop: x.crop, lastWatered: x.lastWatered }, next).days.filter((q) => q.st === "water").map((q) => dayName(q.date)) : [];
      // a feeding stage starting in the coming week (only crops the guide covers)
      let fertStage = "";
      const fk = (u.fert && u.fert.crop && defaultFertCrop(x.crop) === null && i === 0) ? u.fert.crop : defaultFertCrop(x.crop);
      if (fk) for (let k = 1; k <= 7 && !fertStage; k++) { const iso = new Date(Date.parse(today) + k * 864e5).toISOString().slice(0, 10), s = dueStage(fk, iso); if (s > -1 && dueStage(fk, today) !== s) fertStage = stageName(fk, s, lang); }
      fields.push({ label: "\u0000" + i + "\u0000", waterings, rain, saved: Math.floor(0.8 * rain / crop.raw), tmin: tmins.length ? Math.round(Math.min(...tmins)) : null, tmax: tmaxs.length ? Math.round(Math.max(...tmaxs)) : null, hotDay: dayName(d.time[hot]), nextDays, fertStage });
    }
    const st = status(u, today);
    const text = loc(lang, weeklyText({ from, to, fields, trialLeft: st.state === "trial" ? st.left : null, showInvite: (u.refCount || 0) < 15 }, lang));
    return text.replace(/\u0000(\d+)\u0000/g, (m, j) => { const x = list[+j]; return (list.length > 1 ? fname(x, +j, lang) : nameOf(REGIONS[x.region], lang)) + " · " + cropName(x.crop, lang) + (x.ha > 0 ? " · " + haTxt(x.ha, lang) : ""); });
  }

  // invite a neighbour (/taklif)
  async function sendInvite(chat, u) {
    const text = loc(u.lang, inviteMessage(u, chat, u.lang)).replace("{link}", inviteLink(chat));
    return send(chat, text, kb([[{ text: loc(u.lang, referText(u.lang, "btn")), url: shareUrl(chat, u.lang) }]]));
  }
  // a new person who opened the bot with someone's invite link counts for that person right away
  async function creditReferral(chat, u) {
    if (!u.refBy || u.refDone) return;
    u.refDone = tashkentDate(); await store.put(chat, u);
    const inv = await store.get(u.refBy); if (!inv || !inv.lang) return;
    const msg = creditInviter(inv, tashkentDate());
    await store.put(u.refBy, inv);
    await send(u.refBy, loc(inv.lang, msg)).catch(() => {});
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

  // fields (/dala)
  const ftx = (lang, k, vars) => fill(loc(lang, fieldText(lang, k)), vars || {});   // names go in after the Cyrillic step
  const fbtn = (lang, k, data) => ({ text: loc(lang, fieldText(lang, k)), callback_data: data });
  const findField = (u, id) => { const list = fieldsOf(u); const i = list.findIndex((x) => x.id === id); return { list, i, f: list[i] }; };
  const fname = (x, i, lang) => x.name || loc(lang, fieldName(x, i, lang));
  const haTxt = (h, lang) => String(h).replace(".", lang === "en" ? "." : ",") + " " + loc(lang, fieldText(lang, "haUnit"));
  const haKbF = (id) => kb([[0.5, 1, 2], [3, 5, 10], [20, 50, 100]].map((r) => r.map((h) => ({ text: String(h).replace(".", ","), callback_data: "fhs:" + id + "|" + h }))));
  async function askFieldHa(chat, u, id) {
    const { f, i } = findField(u, id); if (!f) return fieldsMenu(chat, u);
    u.awaitFieldHa = id; await store.put(chat, u);
    return send(chat, ftx(u.lang, "askHa", { n: fname(f, i, u.lang) }), haKbF(id));
  }
  async function setFieldHa(chat, u, id, ha) {
    const list = fieldsOf(u).map((x) => Object.assign({}, x)), i = list.findIndex((x) => x.id === id);
    u.awaitFieldHa = null;
    if (i < 0) { await store.put(chat, u); return fieldsMenu(chat, u); }
    list[i].ha = ha; saveFields(u, list); await store.put(chat, u);
    await send(chat, ftx(u.lang, "haSet", { n: fname(list[i], i, u.lang), h: String(ha).replace(".", u.lang === "en" ? "." : ",") }));
    return fieldCard(chat, u, id);
  }
  const cropName = (k, lang) => (CROPS[k] ? nameOf(CROPS[k], lang) : k);
  function dmy(iso) { return iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) : ""; }
  async function fieldsMenu(chat, u) {
    const list = fieldsOf(u); if (!list.length) return send(chat, ftx(u.lang, "needSetup"));
    const max = fieldLimit(u, tashkentDate());
    const rows = list.map((x, i) => [{ text: (i === 0 ? "⭐ " : "") + fname(x, i, u.lang) + " · " + cropName(x.crop, u.lang), callback_data: "fld:" + x.id }]);
    if (list.length < max) rows.push([fbtn(u.lang, "btnAdd", "fadd")]);
    const lines = list.map((x, i) => (i + 1) + ") " + (i === 0 ? "⭐ " : "") + fname(x, i, u.lang) + " — " + nameOf(REGIONS[x.region], u.lang) + " · " + cropName(x.crop, u.lang));
    return send(chat, ftx(u.lang, "listHead", { n: list.length, max }) + "\n" + lines.join("\n") + "\n\n" + ftx(u.lang, "listFoot") + (list.length >= max ? "\n\n" + ftx(u.lang, "limit", { max }) : ""), kb(rows));
  }
  async function fieldCard(chat, u, id) {
    const { f, i } = findField(u, id); if (!f) return fieldsMenu(chat, u);
    const rows = [[fbtn(u.lang, "btnPlanF", "fpl:" + f.id), fbtn(u.lang, "btnHaF", "fsz:" + f.id)], [fbtn(u.lang, "btnRename", "fren:" + f.id), fbtn(u.lang, "btnDelete", "fdel:" + f.id)], [fbtn(u.lang, "btnBack", "fields")]];
    return send(chat, ftx(u.lang, "fieldMenu", { n: fname(f, i, u.lang), r: nameOf(REGIONS[f.region], u.lang), c: cropName(f.crop, u.lang), w: dmy(f.lastWatered) || fieldText(u.lang, "never"), a: f.ha > 0 ? haTxt(f.ha, u.lang) : loc(u.lang, fieldText(u.lang, "haNone")) }), kb(rows));
  }
  async function startAddField(chat, u) {
    const list = fieldsOf(u); if (!list.length) return send(chat, ftx(u.lang, "needSetup"));
    const max = fieldLimit(u, tashkentDate());
    if (list.length >= max) return send(chat, ftx(u.lang, "limit", { max }), kb([[{ text: loc(u.lang, trialText(u.lang, "btnTarif")), callback_data: "tarif" }]]));
    u.newField = {}; await store.put(chat, u);
    return send(chat, ftx(u.lang, "newRegion"), regionKb(u.lang, "nreg"));
  }
  // One field's full 7-day plan, as the one-field farmers get every morning.
  async function fieldPlan(chat, u, id, cache) {
    const { f, i } = findField(u, id); if (!f) return fieldsMenu(chat, u);
    const d = await regionForecast(f.region, cache);
    const sensor = i === 0 && getSensor ? await getSensor(chat).catch(() => null) : null;
    const head = fname(f, i, u.lang);
    return send(chat, "🌱 " + head + "\n" + planText({ lang: u.lang, region: f.region, crop: f.crop, lastWatered: f.lastWatered }, d, sensor), planKb(u.lang, true));
  }
  async function regionForecast(region, cache) {
    let d = cache && cache[region];
    if (!d) { d = await forecast(REGIONS[region].c); if (cache) cache[region] = d; }
    return d;
  }
  async function markWatered(chat, u, id) {
    const list = fieldsOf(u).map((x) => Object.assign({}, x)), today = tashkentDate();
    let msg;
    if (id === "all") { list.forEach((x) => { x.lastWatered = today; }); msg = ftx(u.lang, "wateredAll"); }
    else { const i = list.findIndex((x) => x.id === id); if (i < 0) return fieldsMenu(chat, u); list[i].lastWatered = today; msg = ftx(u.lang, "wateredF", { n: fname(list[i], i, u.lang) }); }
    saveFields(u, list); logWater(u, id === "all" ? list.map((x) => x.id) : [id], today); await store.put(chat, u);
    await send(chat, msg);
    return sendPlan(chat, u);
  }
  const whichFieldKb = (u, pre, withAll) => kb(fieldsOf(u).map((x, i) => [{ text: fname(x, i, u.lang), callback_data: pre + ":" + x.id }]).concat(withAll ? [[fbtn(u.lang, "btnAll", pre + ":all")]] : []));

  const blank = () => ({ lang: null, region: null, crop: null, lastWatered: null, subscribed: true, lastSent: null });
  const ready = (u) => u.lang && u.region !== null && u.crop;

  async function sendPlan(chat, u, cache) {
    cache = cache || {};
    try {
      const list = fieldsOf(u);
      const sensor = getSensor ? await getSensor(chat).catch(() => null) : null;
      if (list.length <= 1) {
        const d = await regionForecast(u.region, cache);
        await send(chat, planText(u, d, sensor), planKb(u.lang));
      } else {
        const blocks = [];
        for (let i = 0; i < list.length; i++) {
          const x = list[i], d = await regionForecast(x.region, cache);
          const p = planCalc({ lang: u.lang, crop: x.crop, lastWatered: x.lastWatered }, d, i === 0 ? sensor : null);
          const sum = p.waterDays.length ? t(u.lang, "sumWater").replace("{d}", p.waterDays.join(", ")) : t(u.lang, "sumNone");
          const w = ftx(u.lang, "todayW", { mx: Math.round(d.temperature_2m_max[0]), mn: Math.round(d.temperature_2m_min[0]), r: (+d.precipitation_sum[0] || 0).toFixed(1) });
          blocks.push("🌱 " + (i === 0 ? "⭐ " : "") + fname(x, i, u.lang) + " · " + nameOf(REGIONS[x.region], u.lang) + " · " + cropName(x.crop, u.lang) + (x.ha > 0 ? " · " + haTxt(x.ha, u.lang) : "") + "\n" + (i === 0 && p.sensorLine ? p.sensorLine : "") + w + "\n" + sum);
        }
        await send(chat, ftx(u.lang, "multiHead", { n: list.length }) + "\n\n" + blocks.join("\n\n") + "\n\n" + t(u.lang, "note") + "\n" + ftx(u.lang, "multiFoot"), planKb(u.lang, true));
      }
      if (getAlerts) {
        const seen = u.seenAlerts || [], got = [];
        const pairs = [...new Set(list.map((x) => x.region + ":" + x.crop))];
        for (const pr of pairs) { const [rg, cr] = pr.split(":"); got.push(...(await getAlerts(Object.assign({}, u, { region: +rg, crop: cr })).catch(() => []))); }
        const fresh = got.filter((a, i) => !seen.includes(a.id) && got.findIndex((b) => b.id === a.id) === i);
        for (const a of fresh) await send(chat, a.text).catch(() => {});
        if (fresh.length) { u.seenAlerts = [...seen, ...fresh.map((a) => a.id)].slice(-20); await store.put(chat, u); }
      }
      await wxWarnings(chat, u, cache).catch((e) => console.error("weather warning", chat, e.message));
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
    if (r.action === "watered" && fieldsOf(u).length > 1) return send(chat, head + r.reply + "\n\n" + ftx(u.lang, "whichWatered"), whichFieldKb(u, "wat", true));
    if (r.action === "watered") {
      u.lastWatered = tashkentDate(); syncMain(u); logWater(u, [(fieldsOf(u)[0] || {}).id], u.lastWatered); await store.put(chat, u);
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
    const chat = String(m.chat.id), existing = await store.get(chat), u = existing || blank(), text = (m.text || "").trim();
    const login = text.match(/^\/start login_([a-f0-9]{16,64})$/);
    if (login && onLogin) {
      u.subscribed = true; await store.put(chat, u);
      await onLogin({ chat, from: m.from || {}, code: login[1], user: u, send });
      if (u.lang) return;
      return send(chat, TX.uz.welcome + "\n\n" + TX.ru.chooseLang, langKb());
    }
    if (text.startsWith("/start")) { const rf = text.match(/^\/start ref_(\d{3,20})$/); if (rf && !existing && rf[1] !== chat) u.refBy = rf[1]; if (!existing) u.joined = tashkentDate(); u.subscribed = true; await store.put(chat, u); if (u.refBy && !u.refDone) await creditReferral(chat, u).catch((e) => console.error("referral", chat, e.message)); return send(chat, TX.uz.welcome + "\n\n" + TX.ru.chooseLang, langKb()); }
    if (!u.lang) { await store.put(chat, u); return send(chat, TX.uz.chooseLang + " / " + TX.ru.chooseLang, langKb()); }
    if (m.photo) return onPhoto ? onPhoto({ chat, user: u, photo: m.photo, api, send }) : send(chat, t(u.lang, "photo"));
    if (text.startsWith("/settings")) return send(chat, t(u.lang, "chooseLang"), langKb());
    if (text.startsWith("/stop")) { u.subscribed = false; await store.put(chat, u); return send(chat, t(u.lang, "stop")); }
    if (text.startsWith("/plan")) return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup"));
    if (text.startsWith("/ogit") || text.startsWith("/fert")) return fertStart(chat, u);
    if (text.startsWith("/tarif") || text.startsWith("/narx") || text.startsWith("/price")) return sendTarif(chat, u);
    if (text.startsWith("/dala") || text.startsWith("/fields") || text.startsWith("/pole")) return fieldsMenu(chat, u);
    if (text.startsWith("/taklif") || text.startsWith("/invite")) return sendInvite(chat, u);
    if (u.awaitFieldHa && text && !text.startsWith("/")) {
      const m3 = text.replace(",", ".").match(/^\s*(\d+(?:\.\d+)?)\s*(ga|га|ha|gektar|гектар\S*)?\s*$/i), h = m3 ? cleanHa(m3[1]) : null;
      if (h) return setFieldHa(chat, u, u.awaitFieldHa, h);
      u.awaitFieldHa = null; await store.put(chat, u);
    }
    if (u.awaitName) {
      const id = u.awaitName; u.awaitName = null;
      const name = text && !text.startsWith("/") ? cleanName(text) : "";
      if (!name) { await store.put(chat, u); }
      else {
        const list = fieldsOf(u).map((x) => Object.assign({}, x)), i = list.findIndex((x) => x.id === id);
        if (i > -1) { list[i].name = name; saveFields(u, list); await store.put(chat, u); await send(chat, ftx(u.lang, "renamed", { n: name })); return fieldsMenu(chat, u); }
        await store.put(chat, u);
      }
    }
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
    if (kind === "reg") { u.region = +val; syncMain(u); await store.put(chat, u); return send(chat, t(u.lang, "chooseCrop"), cropKb(u.lang)); }
    if (kind === "crop") { u.crop = val; syncMain(u); await store.put(chat, u); return send(chat, t(u.lang, "lastQ"), lastKb(u.lang)); }
    if (kind === "last") {
      const d = new Date(); d.setUTCDate(d.getUTCDate() - +val);
      u.lastWatered = tashkentDate(d); u.subscribed = true; syncMain(u); await store.put(chat, u);
      ensureTrial(u, tashkentDate()); await store.put(chat, u);
      await send(chat, t(u.lang, "done") + "\n\n" + loc(u.lang, trialText(u.lang, "start")));
      return sendPlan(chat, u);
    }
    if (kind === "watered" && fieldsOf(u).length > 1) return send(chat, ftx(u.lang, "whichWatered"), whichFieldKb(u, "wat", true));
    if (kind === "watered") { u.lastWatered = tashkentDate(); syncMain(u); logWater(u, [(fieldsOf(u)[0] || {}).id], u.lastWatered); await store.put(chat, u); await send(chat, t(u.lang, "watered")); return sendPlan(chat, u); }
    if (kind === "plan") return ready(u) ? sendPlan(chat, u) : send(chat, t(u.lang, "needSetup"));
    if (kind === "settings") return send(chat, t(u.lang, "chooseLang"), langKb());
    if (kind === "fc" && FERT_CROPS.includes(val)) { u.fert = Object.assign({}, u.fert, { crop: val }); await store.put(chat, u); return fertStart(chat, u); }
    if (kind === "fh" && +val > 0) return setHa(chat, u, +val);
    if (kind === "fplan") return fertStart(chat, u);
    if (kind === "tarif") return sendTarif(chat, u);
    if (kind === "fields") return fieldsMenu(chat, u);
    if (kind === "fld") return fieldCard(chat, u, val);
    if (kind === "fsz") return askFieldHa(chat, u, val);
    if (kind === "fhs") { const [fid, hv] = String(val).split("|"), h = cleanHa(hv); return h ? setFieldHa(chat, u, fid, h) : askFieldHa(chat, u, fid); }
    if (kind === "fadd") return startAddField(chat, u);
    if (kind === "fdet") return send(chat, ftx(u.lang, "whichDetail"), whichFieldKb(u, "fpl", false));
    if (kind === "fpl") return fieldPlan(chat, u, val).catch(() => send(chat, t(u.lang, "wxErr")));
    if (kind === "wat") return markWatered(chat, u, val);
    if (kind === "nreg" && u.newField && REGIONS[+val]) { u.newField.region = +val; await store.put(chat, u); return send(chat, ftx(u.lang, "newCrop"), cropKb(u.lang, "ncrop")); }
    if (kind === "ncrop" && u.newField && CROPS[val] && u.newField.region !== undefined) { u.newField.crop = val; await store.put(chat, u); return send(chat, ftx(u.lang, "newLast"), lastKb(u.lang, "nlast")); }
    if (kind === "nlast" && u.newField && u.newField.crop) {
      const list = fieldsOf(u).map((x) => Object.assign({}, x));
      if (list.length >= fieldLimit(u, tashkentDate())) { u.newField = null; await store.put(chat, u); return startAddField(chat, u); }
      const d = new Date(); d.setUTCDate(d.getUTCDate() - +val);
      const nf = { id: newFieldId(), name: null, region: u.newField.region, crop: u.newField.crop, lastWatered: tashkentDate(d) };
      list.push(nf); saveFields(u, list); u.newField = null; await store.put(chat, u);
      return send(chat, ftx(u.lang, "added", { n: fname(nf, list.length - 1, u.lang) }), kb([[fbtn(u.lang, "btnHaF", "fsz:" + nf.id), fbtn(u.lang, "btnName", "fren:" + nf.id)], [fbtn(u.lang, "btnFields", "fields"), { text: t(u.lang, "btnPlan"), callback_data: "plan" }]]));
    }
    if (kind === "fren") { const { f } = findField(u, val); if (!f) return fieldsMenu(chat, u); u.awaitName = val; await store.put(chat, u); return send(chat, ftx(u.lang, "askName")); }
    if (kind === "fdel") {
      const { f, i, list } = findField(u, val); if (!f) return fieldsMenu(chat, u);
      if (list.length <= 1) return send(chat, ftx(u.lang, "lastOne"));
      return send(chat, ftx(u.lang, "delQ", { n: fname(f, i, u.lang) }), kb([[fbtn(u.lang, "btnYesDel", "fdelok:" + f.id), fbtn(u.lang, "btnNo", "fields")]]));
    }
    if (kind === "fdelok") {
      const { f, i, list } = findField(u, val); if (!f || list.length <= 1) return fieldsMenu(chat, u);
      const name = fname(f, i, u.lang);
      saveFields(u, list.filter((x) => x.id !== val).map((x) => Object.assign({}, x))); await store.put(chat, u);
      await send(chat, ftx(u.lang, "deleted", { n: name }));
      return fieldsMenu(chat, u);
    }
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
        u.plansSent = (u.plansSent || 0) + 1; await store.put(chat, u);
        sent++;
      }
      return sent;
    },
    // Sunday evening: a summary of the farmer's week, sent once a week to everyone with morning messages on.
    async weeklySend(limit) {
      const today = tashkentDate(), cache = {};
      let sent = 0;
      for (const [chat, u] of await store.all()) {
        if (!u.subscribed || !ready(u) || u.lastWeekly === today) continue;
        if (limit && sent >= limit) break;
        u.lastWeekly = today; await store.put(chat, u);
        try { await send(chat, await weeklyMessage(u, cache)); sent++; }
        catch (e) { console.error("weekly failed for", chat, e.message); }
      }
      return sent;
    },
    weeklyMessage: (u) => weeklyMessage(u, {}),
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
