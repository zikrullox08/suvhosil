// SuvHosil on Cloudflare Workers (runs 24/7 for free).
//  • /telegram      Telegram webhook for @suvhosilbot
//  • /api/plan      today's real bot message for the website (GET ?region=&crop=&lang=)
//  • /api/detect    crop disease detection from a photo (POST JSON {image, crop, lang})
//  • /api/chat      AI agronomist for the website (POST JSON {messages, lang, context})
//  • /api/auth      "Kirish": Telegram login → session token (POST widget data)
//  • /api/auth/google  "Kirish" with Google: checks the Google ID token, returns a session
//  • /api/me        the signed-in farmer: bot settings + water diary (GET, PUT)
//  • /api/photos/<id>  field-note photos of the signed-in farmer (GET, PUT {data}, DELETE)
//  • /api/devices   the signed-in farmer's sensors (GET list, POST add, PUT/DELETE /api/devices/<id>)
//  • /api/sensor    readings sent by a sensor with its own key (POST {id, key, raw, temp, battery, rssi})
//  • /api/admin     owner-only overview: farmers, pilot requests, sensors, usage (GET)
//  • /api/outbreaks  disease watch map: outbreaks reported by several farmers (GET, public)
//  • /api/admin/voice  owner-only test of voice → text → answer (POST {audio: base64, lang})
//  • bot: typed questions and voice messages are answered by the AI agronomist
//  • /api/apply     pilot applications from the website, forwarded to the owner's Telegram
//  • cron           daily watering plans around 06:00 Tashkent time
// Secrets (wrangler secret put): BOT_TOKEN, WEBHOOK_SECRET, ADMIN_CHAT_ID, SESSION_SECRET.
// Bindings: USERS (KV), AI (Workers AI).

import { createBot, planText, planCalc, forecast, tashkentDate, REGIONS, CROPS, loc } from "./core.mjs";
import { fertText } from "./fert.mjs";
import { PLANS, planName, paidText, status as trialStatus } from "./trial.mjs";
import { fieldsOf, saveFields, syncMain, newFieldId, cleanName, cleanHa, fieldLimit, logWater } from "./fields.mjs";
import { detectPrompt, parseDetect, detectionText, dt } from "./detect.mjs";
import { chat, botAsk } from "./chat.mjs";
import { transcribe } from "./voice.mjs";
import { recordCase, reporterId, cropGroup, alertsFor, alertText, activeOutbreaks, recentCases, PROBLEMS, MIN_FARMERS, WINDOW_DAYS } from "./outbreaks.mjs";
import { checkTelegram, makeSession, readSession } from "./auth.mjs";
import { listDevices, createDevice, updateDevice, deleteDevice, acceptReading, latestForOwner } from "./sensors.mjs";

const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";      // reads the photo
const TRANSLATOR = "@cf/mistralai/mistral-small-3.1-24b-instruct";             // translates the answer
const DAILY_DETECT_CAP = 150;
const DAILY_VOICE_CAP = 300;   // voice messages turned into text per day
const DAILY_CHAT_CAP = 600;     // AI agronomist answers per day   // keeps photo checks inside the free AI allowance
const ALLOWED_ORIGINS = ["https://zikrullox08.github.io", "http://localhost:5179"];
const LANGS = ["uz", "uzc", "ru", "en"];

function kvStore(kv) {
  return {
    async get(id) { return kv.get("u:" + id, "json"); },
    async put(id, u) { await kv.put("u:" + id, JSON.stringify(u)); },
    async all() {
      const out = [];
      let cursor;
      do {
        const page = await kv.list({ prefix: "u:", cursor });
        for (const k of page.keys) {
          const u = await kv.get(k.name, "json");
          if (u) out.push([k.name.slice(2), u]);
        }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return out;
    },
  };
}

/* ---------------- helpers ---------------- */
function cors(request) {
  const o = request.headers.get("Origin");
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
  };
}
const json = (request, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, cors(request)) });

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Counts one use against a daily limit; returns false once the limit is reached.
async function underCap(env, key, cap) {
  const k = key + ":" + tashkentDate();
  const n = parseInt((await env.USERS.get(k)) || "0", 10);
  if (n >= cap) return false;
  await env.USERS.put(k, String(n + 1), { expirationTtl: 3 * 86400 });
  return true;
}

// Step 1: the vision model diagnoses in English (its strongest language).
// Step 2: for Uzbek or Russian, a multilingual text model translates the answer.
async function runDetect(env, dataUrl, lang, crop) {
  const out = await env.AI.run(MODEL, {
    messages: [{ role: "user", content: [
      { type: "text", text: detectPrompt("en", crop) },
      { type: "image_url", image_url: { url: dataUrl } },
    ] }],
    max_tokens: 700,
    temperature: 0.2,
  });
  const en = parseDetect(out && (out.response !== undefined ? out.response : out), "en");
  if (lang === "en") return en;
  const target = lang === "ru" ? "Russian" : "Uzbek in the Latin script (use the letters oʻ and gʻ)";
  try {
    const tr = await env.AI.run(TRANSLATOR, {
      messages: [{ role: "user", content:
        "Translate every string value in this JSON into " + target + " for a farmer: natural, simple, correct agricultural words. " +
        "Keep the keys and the values of status, confidence, problem and see_agronomist exactly as they are. Reply with only the JSON." +
        "\n\n" + JSON.stringify(en) }],
      max_tokens: 900,
      temperature: 0.1,
    });
    const out = parseDetect(tr && (tr.response !== undefined ? tr.response : (tr.choices ? tr.choices[0].message.content : tr)), lang);
    out.problem = en.problem; out.status = en.status; out.confidence = en.confidence; // the English reading decides these
    return out;
  } catch (e) {
    console.error("translate:", e.message);
    return en; // an English answer is better than none
  }
}

/* ---------------- website API ---------------- */
async function apiPlan(request) {
  const url = new URL(request.url);
  const region = Math.min(Math.max(parseInt(url.searchParams.get("region") || "0", 10) || 0, 0), REGIONS.length - 1);
  const crop = CROPS[url.searchParams.get("crop")] ? url.searchParams.get("crop") : "cotton";
  const lang = LANGS.includes(url.searchParams.get("lang")) ? url.searchParams.get("lang") : "uz";
  const d = await forecast(REGIONS[region].c);
  return json(request, { text: planText({ lang, region, crop, lastWatered: null }, d), date: tashkentDate() });
}

async function apiDetect(request, env) {
  const body = await request.json().catch(() => null);
  const image = body && typeof body.image === "string" ? body.image : "";
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) return json(request, { error: "image" }, 400);
  if (image.length > 3_000_000) return json(request, { error: "too_large" }, 413);
  const lang = LANGS.includes(body.lang) ? body.lang : "en";
  const crop = typeof body.crop === "string" ? body.crop.slice(0, 30).replace(/[^a-z ]/gi, "") : "";
  if (!(await underCap(env, "cap:detect", DAILY_DETECT_CAP))) return json(request, { error: "limit" }, 429);
  const region = Number.isInteger(body.region) && body.region >= 0 && body.region < REGIONS.length ? body.region : null;
  try {
    const result = await runDetect(env, image, lang, crop);
    if (region !== null && cropGroup(crop)) {
      try {
        const who = await reporterId(env.SESSION_SECRET, "ip:" + (request.headers.get("CF-Connecting-IP") || "?"));
        const alert = await recordCase(env, { region, crop: cropGroup(crop), result, source: "site", reporter: who });
        if (alert) await warnFarmers(env, botFor(env).api, alert);
      } catch (e) { console.error("case (site):", e.message); }
    }
    return json(request, { result });
  }
  catch (e) { console.error("detect:", e.message); return json(request, { error: "failed" }, 502); }
}

async function apiChat(request, env) {
  const b = await request.json().catch(() => null);
  if (!b) return json(request, { error: "bad" }, 400);
  const lang = LANGS.includes(b.lang) ? b.lang : "uz";
  if (!(await underCap(env, "cap:chat", DAILY_CHAT_CAP))) return json(request, { error: "limit" }, 429);
  try { return json(request, await chat(env, { messages: b.messages, lang, context: typeof b.context === "string" ? b.context : "" })); }
  catch (e) { console.error("chat:", e.message); return json(request, { error: "failed" }, 502); }
}

/* ---------------- Kirish (Telegram login) ---------------- */
/* Sign-in through the bot: the site asks for a one-time code, the farmer opens
   t.me/suvhosilbot?start=login_<code> and presses Start, the bot marks the code
   as confirmed, and the site (which keeps asking) receives a session. */
const LOGIN_TX = {
  uz: "✅ Siz SuvHosil saytiga kirdingiz. Saytga qayting — u oʻzi yangilanadi.",
  uzc: "✅ Сиз SuvHosil сайтига кирдингиз. Сайтга қайтинг — у ўзи янгиланади.",
  ru: "✅ Вы вошли на сайт SuvHosil. Вернитесь на сайт — он обновится сам.",
  en: "✅ You are signed in to the SuvHosil website. Go back to the site — it updates by itself.",
};
const LOGIN_OLD = {
  uz: "Bu kirish havolasi eskirgan. Saytda «Kirish» tugmasini qayta bosing.",
  uzc: "Бу кириш ҳаволаси эскирган. Сайтда «Кириш» тугмасини қайта босинг.",
  ru: "Эта ссылка для входа устарела. Нажмите «Войти» на сайте ещё раз.",
  en: "This sign-in link has expired. Press Sign in on the website again.",
};
async function apiLoginStart(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "x";
  if (!(await underCap(env, "cap:login:" + ip, 40))) return json(request, { error: "limit" }, 429);
  const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const now = Math.floor(Date.now() / 1000);
  // codes live in D1, which every Cloudflare location sees at once (KV can lag up to a minute)
  await env.DB.prepare("DELETE FROM logins WHERE created < ?").bind(now - 3600).run();
  await env.DB.prepare("INSERT INTO logins (code, status, created) VALUES (?, 'pending', ?)").bind(code, now).run();
  return json(request, { code, url: "https://t.me/suvhosilbot?start=login_" + code });
}
async function apiLoginPoll(request, env) {
  const code = new URL(request.url).searchParams.get("code") || "";
  if (!/^[a-f0-9]{32}$/.test(code)) return json(request, { error: "bad" }, 400);
  const rec = await env.DB.prepare("SELECT status, uid, first_name, username, created FROM logins WHERE code = ?").bind(code).first();
  if (!rec || rec.created < Date.now() / 1000 - 900) return json(request, { status: "expired" });
  if (rec.status !== "ok") return json(request, { status: "pending" });
  await env.DB.prepare("DELETE FROM logins WHERE code = ?").bind(code).run(); // one use only
  const user = { id: rec.uid, first_name: rec.first_name || "", username: rec.username || "", photo_url: "", admin: String(rec.uid) === String(env.ADMIN_CHAT_ID) };
  const settings = await env.USERS.get("u:" + user.id, "json");
  return json(request, { status: "ok", token: await makeSession(user, env.SESSION_SECRET), user, settings: publicSettings(settings) });
}
function makeOnLogin(env) {
  return async ({ chat, from, code, user, send }) => {
    const lang = user.lang || "uz";
    const res = await env.DB.prepare("UPDATE logins SET status = 'ok', uid = ?, first_name = ?, username = ? WHERE code = ? AND status = 'pending' AND created > ?")
      .bind(String(chat), String(from.first_name || "").slice(0, 60), String(from.username || "").slice(0, 40), code, Math.floor(Date.now() / 1000) - 900).run();
    console.log("login confirm", code.slice(0, 6), "changed:", res.meta && res.meta.changes);
    if (!res.meta || !res.meta.changes) return send(chat, LOGIN_OLD[lang] || LOGIN_OLD.uz);
    return send(chat, LOGIN_TX[lang] || LOGIN_TX.uz);
  };
}

/* Google sign-in: the page gets an ID token from Google; Google's tokeninfo endpoint
   checks its signature, and we check it was issued for our Client ID. Google accounts
   are kept apart from Telegram ones ("g:<id>"): they have a water diary, no bot settings. */
async function apiGoogle(request, env) {
  const b = await request.json().catch(() => null);
  const cred = b && typeof b.credential === "string" ? b.credential : "";
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(cred) || cred.length > 4096) return json(request, { error: "bad_login" }, 400);
  const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(cred));
  if (!r.ok) return json(request, { error: "bad_login" }, 401);
  const t = await r.json();
  const okIss = t.iss === "accounts.google.com" || t.iss === "https://accounts.google.com";
  if (t.aud !== env.GOOGLE_CLIENT_ID || !okIss || Number(t.exp) < Date.now() / 1000 || !t.sub) return json(request, { error: "bad_login" }, 401);
  const verified = t.email_verified === "true" || t.email_verified === true;
  const user = { admin: verified && !!env.ADMIN_EMAIL && String(t.email || "").toLowerCase() === env.ADMIN_EMAIL.toLowerCase(), id: "g:" + t.sub, first_name: String(t.given_name || t.name || "").slice(0, 60), username: t.email_verified === "true" || t.email_verified === true ? String(t.email || "").slice(0, 80) : "", photo_url: /^https:\/\//.test(t.picture || "") ? t.picture : "", provider: "google" };
  return json(request, { token: await makeSession(user, env.SESSION_SECRET), user, settings: null });
}

async function apiAuth(request, env) {
  const data = await request.json().catch(() => null);
  const user = await checkTelegram(data, env.BOT_TOKEN);
  if (user) user.admin = String(user.id) === String(env.ADMIN_CHAT_ID);
  if (!user) return json(request, { error: "bad_login" }, 401);
  const settings = await env.USERS.get("u:" + user.id, "json");
  return json(request, { token: await makeSession(user, env.SESSION_SECRET), user, settings: publicSettings(settings) });
}
const publicSettings = (u) => (u ? { lang: u.lang, region: u.region, crop: u.crop, subscribed: !!u.subscribed } : null);

function cleanDiary(d) {
  if (!d || typeof d !== "object" || !Array.isArray(d.entries) || !d.settings) return null;
  const num = (v, lo, hi, def) => { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : def; };
  const st = d.settings;
  return {
    settings: { area: num(st.area, 0, 100000, 2), flow: num(st.flow, 0, 100000, 150), power: num(st.power, 0, 10000, 30), price: num(st.price, 0, 1e6, 1000),
      region: num(st.region, 0, REGIONS.length - 1, 0) | 0, crop: CROPS[st.crop] ? st.crop : "cotton" },
    entries: d.entries.filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.d)).slice(0, 3000).map((e) => ({ d: e.d, h: num(e.h, 0, 24, 0) })),
    example: !!d.example,
    // field notes: what the farmer saw (text + whether a photo exists; the photo itself is stored apart)
    notes: (Array.isArray(d.notes) ? d.notes : []).filter((n) => n && NOTE_ID.test(n.id) && /^\d{4}-\d{2}-\d{2}$/.test(n.d)).slice(0, 1000)
      .map((n) => ({ id: n.id, d: n.d, k: NOTE_KINDS.includes(n.k) ? n.k : "other", t: String(n.t || "").slice(0, 500), p: !!n.p, s: !!n.s })),
    gone: (Array.isArray(d.gone) ? d.gone : []).filter((x) => typeof x === "string" && NOTE_ID.test(x)).slice(-500),
  };
}
const NOTE_ID = /^n[a-z0-9]{6,24}$/;
const NOTE_KINDS = ["obs", "pest", "disease", "fert", "water", "harvest", "other"];
const MAX_PHOTOS = 300;          // per farmer
const DAILY_PHOTO_UPLOADS = 60;  // per farmer per day

// Field-note photos: one KV value per photo ("p:<farmer>:<note id>"), a small JPEG made on the phone.
async function apiPhotos(request, env, id) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (!NOTE_ID.test(id)) return json(request, { error: "bad_id" }, 400);
  const key = "p:" + me.id + ":" + id;
  if (request.method === "GET") {
    const data = await env.USERS.get(key);
    return data ? json(request, { data }) : json(request, { error: "not_found" }, 404);
  }
  if (request.method === "DELETE") { await env.USERS.delete(key); return json(request, { ok: true }); }
  if (request.method !== "PUT") return json(request, { error: "method" }, 405);
  const b = await request.json().catch(() => null);
  const data = b && typeof b.data === "string" ? b.data : "";
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)) return json(request, { error: "image" }, 400);
  if (data.length > 400000) return json(request, { error: "too_large" }, 413);
  const list = await env.USERS.list({ prefix: "p:" + me.id + ":", limit: MAX_PHOTOS + 1 });
  if (list.keys.length >= MAX_PHOTOS && !list.keys.some((k) => k.name === key)) return json(request, { error: "full" }, 413);
  if (!(await underCap(env, "cap:ph:" + me.id, DAILY_PHOTO_UPLOADS))) return json(request, { error: "limit" }, 429);
  await env.USERS.put(key, data);
  return json(request, { ok: true });
}

/* ---------- sensors ---------- */
async function apiDevices(request, env, id) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  const owner = String(me.id);
  if (!id && request.method === "GET") return json(request, { devices: await listDevices(env, owner) });
  const b = request.method === "DELETE" ? {} : await request.json().catch(() => null);
  if (!b) return json(request, { error: "bad" }, 400);
  let r;
  if (!id && request.method === "POST") r = await createDevice(env, owner, b);
  else if (id && request.method === "PUT") r = await updateDevice(env, owner, id, b);
  else if (id && request.method === "DELETE") r = await deleteDevice(env, owner, id);
  else return json(request, { error: "bad" }, 405);
  return json(request, r, r.error ? (r.error === "not_found" ? 404 : 400) : 200);
}
async function apiSensor(request, env) {
  const b = await request.json().catch(() => null);
  const r = await acceptReading(env, b);
  return json(request, r.body, r.status);
}

async function apiMe(request, env) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (request.method === "GET") {
    const [u, diary] = await Promise.all([env.USERS.get("u:" + me.id, "json"), env.USERS.get("d:" + me.id, "json")]);
    return json(request, { user: { id: me.id, first_name: me.n }, settings: publicSettings(u), diary });
  }
  const b = await request.json().catch(() => null);
  if (!b) return json(request, { error: "bad" }, 400);
  if (b.diary !== undefined) {
    const d = cleanDiary(b.diary);
    if (!d) return json(request, { error: "bad_diary" }, 400);
    await env.USERS.put("d:" + me.id, JSON.stringify(d));
  }
  if (b.settings && String(me.id).startsWith("g:")) return json(request, { error: "telegram_only" }, 400);
  if (b.settings) {
    const u = (await env.USERS.get("u:" + me.id, "json")) || { lang: null, region: null, crop: null, lastWatered: null, subscribed: false, lastSent: null };
    if (Number.isInteger(b.settings.region) && b.settings.region >= 0 && b.settings.region < REGIONS.length) u.region = b.settings.region;
    if (CROPS[b.settings.crop]) u.crop = b.settings.crop;
    if (LANGS.includes(b.settings.lang)) u.lang = b.settings.lang;
    syncMain(u);
    await env.USERS.put("u:" + me.id, JSON.stringify(u));
    return json(request, { ok: true, settings: publicSettings(u) });
  }
  return json(request, { ok: true });
}

/* ---------- "My farm" on the website: the bot farmer's fields, plans and plan status ---------- */
// The website account and the bot are the same person when they signed in with Telegram:
// the session id is the Telegram user id, which is also the bot chat id (key "u:<id>").
async function farmView(env, id, u) {
  const today = tashkentDate(), list = fieldsOf(u), cache = {}, fields = [];
  for (const x of list) {
    let days = [];
    try {
      if (!cache[x.region]) cache[x.region] = await forecast(REGIONS[x.region].c);
      days = planCalc({ lang: "en", crop: x.crop, lastWatered: x.lastWatered }, cache[x.region]).days;
    } catch (e) { console.error("farm forecast", e.message); }
    fields.push({ id: x.id, name: x.name || null, region: x.region, crop: x.crop, ha: x.ha > 0 ? x.ha : null, lastWatered: x.lastWatered || null, days });
  }
  const st = trialStatus(u, today);
  return { linked: true, today, lang: u.lang, subscribed: !!u.subscribed, fields, limit: fieldLimit(u, today),
    trial: { state: st.state, left: st.left, until: st.until }, plan: u.plan || null, paidUntil: u.paidUntil || null,
    asked: u.buyAsked === today ? u.buyPlan || "farmer" : null, fert: u.fert || null, wlog: Array.isArray(u.wlog) ? u.wlog : [] };
}
async function apiFarm(request, env) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (String(me.id).startsWith("g:")) return json(request, { linked: false, reason: "google" });
  const key = "u:" + me.id;
  const u = await env.USERS.get(key, "json");
  if (!u || !u.lang || !fieldsOf(u).length) return json(request, { linked: false, reason: u ? "setup" : "nobot" });
  if (request.method === "GET") return json(request, await farmView(env, me.id, u));

  const b = await request.json().catch(() => null);
  if (!b || typeof b.action !== "string") return json(request, { error: "bad_request" }, 400);
  const today = tashkentDate(), list = fieldsOf(u).map((x) => Object.assign({}, x));
  const find = (fid) => list.findIndex((x) => x.id === fid);
  if (b.action === "watered") {
    if (b.id === "all") list.forEach((x) => { x.lastWatered = today; });
    else { const i = find(b.id); if (i < 0) return json(request, { error: "not_found" }, 404); list[i].lastWatered = today; }
    saveFields(u, list);
    logWater(u, b.id === "all" ? list.map((x) => x.id) : [b.id], today);
  } else if (b.action === "add") {
    if (list.length >= fieldLimit(u, today)) return json(request, { error: "limit" }, 403);
    const region = Number(b.region), last = Number(b.lastDays);
    if (!Number.isInteger(region) || !REGIONS[region] || !CROPS[b.crop] || ![0, 2, 4, 8].includes(last)) return json(request, { error: "bad_request" }, 400);
    const d = new Date(); d.setUTCDate(d.getUTCDate() - last);
    list.push({ id: newFieldId(), name: cleanName(b.name) || null, region, crop: b.crop, ha: cleanHa(b.ha), lastWatered: tashkentDate(d) });
    saveFields(u, list);
  } else if (b.action === "rename") {
    const i = find(b.id), name = cleanName(b.name);
    if (i < 0) return json(request, { error: "not_found" }, 404);
    list[i].name = name || null; if (b.ha !== undefined) list[i].ha = cleanHa(b.ha); saveFields(u, list);
  } else if (b.action === "delete") {
    const i = find(b.id);
    if (i < 0) return json(request, { error: "not_found" }, 404);
    if (list.length <= 1) return json(request, { error: "last_field" }, 400);
    list.splice(i, 1); saveFields(u, list);
  } else if (b.action === "buy") {
    if (!PLANS[b.plan]) return json(request, { error: "bad_request" }, 400);
    if (u.buyAsked !== today) {
      u.buyAsked = today; u.buyPlan = b.plan;
      await makeOnBuy(env)({ chat: String(me.id), user: u, plan: b.plan, from: { first_name: (me.n || "") + " (website)" } }).catch((e) => console.error("buy notify", e.message));
    }
  } else return json(request, { error: "bad_request" }, 400);
  await env.USERS.put(key, JSON.stringify(u));
  return json(request, await farmView(env, me.id, u));
}

const addDaysIso = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
/* ---------- admin overview (owner only) ---------- */
async function apiAdmin(request, env) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (!me.a) return json(request, { error: "not_admin" }, 403);
  const kv = env.USERS, today = tashkentDate();
  async function keys(prefix) {
    const out = []; let cursor;
    do { const p = await kv.list({ prefix, cursor }); out.push(...p.keys.map((k) => k.name)); cursor = p.list_complete ? undefined : p.cursor; } while (cursor && out.length < 2000);
    return out;
  }
  const [userKeys, applyKeys, diaryKeys] = await Promise.all([keys("u:"), keys("apply:"), keys("d:")]);
  const farmers = [];
  for (const k of userKeys.slice(0, 500)) {
    const u = await kv.get(k, "json"); if (!u) continue;
    const st = u.lang ? trialStatus(u, today) : null;
    farmers.push({ id: k.slice(2), lang: u.lang, region: u.region, crop: u.crop, lastWatered: u.lastWatered, lastSent: u.lastSent, subscribed: !!u.subscribed,
      trial: st ? { state: st.state, left: st.left, until: st.until } : null, plan: u.plan || null, paidUntil: u.paidUntil || null, buyAsked: u.buyAsked || null, buyPlan: u.buyPlan || null, fields: fieldsOf(u).length, refCount: u.refCount || 0, refBy: u.refBy || null, refDone: !!u.refDone,
      joined: u.joined || u.trialStart || null, joinedKnown: !!u.joined,
      water7: (u.wlog || []).filter((w) => w.d >= addDaysIso(today, -6)).length, water30: (u.wlog || []).filter((w) => w.d >= addDaysIso(today, -29)).length });
  }
  const pilots = [];
  for (const k of applyKeys.sort().reverse().slice(0, 200)) {
    const p = await kv.get(k, "json"); if (p) pilots.push(Object.assign({ ts: Number(k.slice(6)) }, p));
  }
  const usage = {
    detect: parseInt((await kv.get("cap:detect:" + today)) || "0", 10), detectCap: DAILY_DETECT_CAP,
    chat: parseInt((await kv.get("cap:chat:" + today)) || "0", 10), chatCap: DAILY_CHAT_CAP,
    voice: parseInt((await kv.get("cap:voice:" + today)) || "0", 10), voiceCap: DAILY_VOICE_CAP,
  };
  const day = Math.floor(Date.now() / 1000) - 86400;
  const { results: sensors } = await env.DB.prepare(
    "SELECT d.id, d.name, d.owner, d.crop, d.region, d.created, (SELECT moisture FROM readings r WHERE r.device_id = d.id ORDER BY ts DESC LIMIT 1) AS moisture, (SELECT ts FROM readings r WHERE r.device_id = d.id ORDER BY ts DESC LIMIT 1) AS last, (SELECT COUNT(*) FROM readings r WHERE r.device_id = d.id AND r.ts > ?) AS day FROM devices d ORDER BY d.created DESC LIMIT 500").bind(day).all();
  const disease = await recentCases(env, 30);
  return json(request, { today, farmers, pilots, usage, diaries: diaryKeys.length, sensors, disease });
}

async function apiAdminPay(request, env, bot) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (!me.a) return json(request, { error: "not_admin" }, 403);
  const b = await request.json().catch(() => null);
  const id = b && String(b.id || ""), months = b ? Number(b.months) : NaN, plan = b && PLANS[b.plan] ? b.plan : "farmer";
  if (!/^-?\d{1,20}$/.test(id) || ![0, 1, 3, 6, 12].includes(months)) return json(request, { error: "bad_request" }, 400);
  const store = kvStore(env.USERS), u = await store.get(id);
  if (!u) return json(request, { error: "not_found" }, 404);
  const today = tashkentDate();
  if (months === 0) { u.paidUntil = null; u.plan = null; await store.put(id, u); return json(request, { ok: true, paidUntil: null }); }
  const from = u.paidUntil && u.paidUntil >= today ? u.paidUntil : today;
  const d = new Date(from + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + months);
  u.paidUntil = d.toISOString().slice(0, 10); u.plan = plan; u.buyAsked = null;
  await store.put(id, u);
  let told = false;
  if (u.lang) {
    try { await bot.api("sendMessage", { chat_id: id, text: loc(u.lang, paidText(u.lang, plan, u.paidUntil)) }); told = true; }
    catch (e) { console.error("pay notify:", e.message); }
  }
  return json(request, { ok: true, paidUntil: u.paidUntil, plan, told });
}

// A farmer tapped "I want this plan" in the bot: tell the owner on Telegram.
function makeOnBuy(env) {
  return async ({ chat, user, plan, from }) => {
    const name = [from.first_name, from.last_name].filter(Boolean).join(" ") || "—";
    const st = trialStatus(user, tashkentDate());
    const text = "💳 Plan request: " + planName(plan, "en") + "\n\n" +
      "Name: " + name + (from.username ? " (@" + from.username + ")" : "") + "\nTelegram ID: " + chat +
      (Number.isInteger(user.region) ? "\nRegion: " + REGIONS[user.region].en : "") + (CROPS[user.crop] ? "\nCrop: " + CROPS[user.crop].en : "") +
      "\nNow: " + (st.state === "paid" ? "paid until " + st.until : st.state === "trial" ? "trial, " + st.left + " days left" : "trial ended") +
      "\n\nAfter they pay, mark it on the website: Admin → Farmers.";
    await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.ADMIN_CHAT_ID, text, disable_web_page_preview: true }),
    });
  };
}

async function apiApply(request, env, bot) {
  const b = await request.json().catch(() => null);
  if (!b || b.website) return json(request, { ok: true }); // "website" is a hidden trap field bots fill in
  const clean = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
  const f = { role: clean(b.role, 60), name: clean(b.name, 80), phone: clean(b.phone, 30), region: clean(b.region, 40), crop: clean(b.crop, 40), ha: clean(String(b.ha || ""), 10), lang: clean(b.lang, 5) };
  if (!f.name || !f.phone) return json(request, { error: "missing" }, 400);
  const ip = request.headers.get("CF-Connecting-IP") || "x";
  if (!(await underCap(env, "cap:apply:" + ip, 5))) return json(request, { error: "limit" }, 429);
  const text = "🌱 New pilot request (website)\n\n" +
    "Name: " + f.name + "\nPhone: " + f.phone + "\nRole: " + f.role + "\nRegion: " + f.region +
    "\nCrop: " + f.crop + (f.ha ? "\nArea: " + f.ha + " ha" : "") + "\nLanguage: " + f.lang;
  await env.USERS.put("apply:" + Date.now(), JSON.stringify(f));
  try { await bot.api("sendMessage", { chat_id: env.ADMIN_CHAT_ID, text }); }
  catch (e) { console.error("apply notify:", e.message); return json(request, { error: "failed" }, 502); }
  return json(request, { ok: true });
}

/* ---------------- bot photos ---------------- */
function makeOnPhoto(env) {
  return async ({ chat, user, photo, api, send }) => {
    const lang = user.lang || "uz";
    await send(chat, dt(lang, "checking"));
    if (!(await underCap(env, "cap:detect", DAILY_DETECT_CAP))) return send(chat, dt(lang, "limit"));
    try {
      const best = photo[photo.length - 1];
      const file = await api("getFile", { file_id: best.file_id });
      const r = await fetch("https://api.telegram.org/file/bot" + env.BOT_TOKEN + "/" + file.file_path);
      const bytes = new Uint8Array(await r.arrayBuffer());
      const crop = user.crop && CROPS[user.crop] ? CROPS[user.crop].en.toLowerCase() : "";
      const result = await runDetect(env, "data:image/jpeg;base64," + toBase64(bytes), lang, crop);
      await send(chat, detectionText(lang, result) + (result.status === "deficiency" ? "\n\n" + loc(lang, fertText(lang, "defic")) : ""));
      if (Number.isInteger(user.region) && CROPS[user.crop]) {
        try {
          const alert = await recordCase(env, { region: user.region, crop: user.crop, result, source: "bot", reporter: await reporterId(env.SESSION_SECRET, "tg:" + chat) });
          if (alert) await warnFarmers(env, api, alert);
        } catch (e) { console.error("case (bot):", e.message); }
      }
      return;
    } catch (e) {
      console.error("bot detect:", e.message);
      return send(chat, dt(lang, "fail"));
    }
  };
}

/* ---------- disease watch ---------- */
// Warns bot farmers in the outbreak's region who grow that crop (up to 40 right away;
// anyone missed gets it with their next morning plan).
async function warnFarmers(env, api, alert) {
  const store = kvStore(env.USERS);
  let sent = 0;
  for (const [chat, u] of await store.all()) {
    if (sent >= 40) break;
    if (!u.subscribed || !u.lang || !fieldsOf(u).some((f) => f.region === alert.region && f.crop === alert.crop)) continue;
    if ((u.seenAlerts || []).includes(alert.id)) continue;
    try { await api("sendMessage", { chat_id: chat, text: alertText(u.lang, alert), disable_web_page_preview: true }); }
    catch (e) { console.error("warn", chat, e.message); continue; }
    sent++;
    u.seenAlerts = [...(u.seenAlerts || []).slice(-19), alert.id];
    await store.put(chat, u);
  }
  await env.DB.prepare("UPDATE alerts SET sent = ? WHERE id = ?").bind(sent, alert.id).run();
  return sent;
}

// owner-only: record a test case (to check the outbreak → warning chain without photos)
async function apiAdminCase(request, env) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (!me.a) return json(request, { error: "not_admin" }, 403);
  const b = await request.json().catch(() => ({}));
  if (b.cleanup) {
    await env.DB.prepare("DELETE FROM cases WHERE source = 'test'").run();
    await env.DB.prepare("DELETE FROM alerts WHERE region = ? AND crop = ? AND problem = ?").bind(b.region, b.crop, b.problem).run();
    return json(request, { cleaned: true });
  }
  const alert = await recordCase(env, { region: b.region, crop: b.crop, result: { status: "disease", confidence: "high", problem: b.problem }, source: "test", reporter: "test-" + String(b.reporter || "1").slice(0, 20) });
  const sent = alert ? await warnFarmers(env, botFor(env).api, alert) : 0;
  return json(request, { alert, sent });
}

async function apiOutbreaks(request, env) {
  const outbreaks = await activeOutbreaks(env, 14);
  const res = json(request, { outbreaks, problems: PROBLEMS, minFarmers: MIN_FARMERS, windowDays: WINDOW_DAYS, updated: Math.floor(Date.now() / 1000) });
  res.headers.set("Cache-Control", "public, max-age=300");
  return res;
}

// bot: AI agronomist for typed and spoken questions (shares the daily answer limit with the website)
const makeAsk = (env) => async ({ text, user }) => {
  if (!(await underCap(env, "cap:chat", DAILY_CHAT_CAP))) throw new Error("limit");
  return botAsk(env, { text, user, today: tashkentDate() });
};
// bot: voice message → text
const makeOnVoice = (env) => async ({ file_id, user, api }) => {
  if (!(await underCap(env, "cap:voice", DAILY_VOICE_CAP))) throw new Error("limit");
  const file = await api("getFile", { file_id });
  if (!file.file_path || (file.file_size || 0) > 5e6) throw new Error("file too big");
  const res = await fetch("https://api.telegram.org/file/bot" + env.BOT_TOKEN + "/" + file.file_path);
  if (!res.ok) throw new Error("download " + res.status);
  const { text } = await transcribe(env, new Uint8Array(await res.arrayBuffer()), user.lang);
  return text;
};

// owner-only: try the voice pipeline without Telegram
async function apiAdminVoice(request, env) {
  const me = await readSession(request, env.SESSION_SECRET);
  if (!me) return json(request, { error: "signed_out" }, 401);
  if (!me.a) return json(request, { error: "not_admin" }, 403);
  const body = await request.json().catch(() => ({}));
  const lang = LANGS.includes(body.lang) ? body.lang : "uz";
  let heard;
  if (typeof body.text === "string" && body.text) heard = { text: body.text.slice(0, 1000), language: "typed" };
  else {
    if (typeof body.audio !== "string" || body.audio.length > 7e6) return json(request, { error: "audio" }, 400);
    const bin = atob(body.audio), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    heard = await transcribe(env, bytes, lang);
  }
  const answer = heard.text ? await botAsk(env, { text: heard.text, user: { lang, region: 0, crop: "cotton", lastWatered: null }, today: tashkentDate() }) : null;
  return json(request, { heard, answer });
}

const botFor = (env) => createBot({ getAlerts: async (u) => (await alertsFor(env, u.region, u.crop)).map((a) => ({ id: a.id, text: alertText(u.lang, a) })), ask: makeAsk(env), onVoice: makeOnVoice(env), token: env.BOT_TOKEN, store: kvStore(env.USERS), onPhoto: makeOnPhoto(env), onLogin: makeOnLogin(env), getSensor: (chat) => latestForOwner(env, chat), onBuy: makeOnBuy(env) });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const bot = botFor(env);

    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) return new Response(null, { headers: cors(request) });

    if (request.method === "POST" && url.pathname === "/telegram") {
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
      const update = await request.json().catch(() => null);
      if (update) { try { await bot.handleUpdate(update); } catch (e) { console.error("update failed:", e.message); } }
      return new Response("ok");
    }

    try {
      if (request.method === "GET" && url.pathname === "/api/plan") return await apiPlan(request);
      if (request.method === "GET" && url.pathname === "/api/outbreaks") return await apiOutbreaks(request, env);
      if (request.method === "POST" && url.pathname === "/api/detect") return await apiDetect(request, env);
      if (request.method === "POST" && url.pathname === "/api/auth") return await apiAuth(request, env);
      if (request.method === "POST" && url.pathname === "/api/auth/google") return await apiGoogle(request, env);
      if (request.method === "POST" && url.pathname === "/api/login/start") return await apiLoginStart(request, env);
      if (request.method === "GET" && url.pathname === "/api/login/poll") return await apiLoginPoll(request, env);
      if ((request.method === "GET" || request.method === "PUT") && url.pathname === "/api/me") return await apiMe(request, env);
      if ((request.method === "GET" || request.method === "POST") && url.pathname === "/api/farm") return await apiFarm(request, env);
      if (request.method === "POST" && url.pathname === "/api/sensor") return await apiSensor(request, env);
      if (request.method === "GET" && url.pathname === "/api/admin") return await apiAdmin(request, env);
      if (request.method === "POST" && url.pathname === "/api/admin/case") return await apiAdminCase(request, env);
      if (request.method === "POST" && url.pathname === "/api/admin/pay") return await apiAdminPay(request, env, bot);
      if (request.method === "POST" && url.pathname === "/api/admin/voice") return await apiAdminVoice(request, env);
      if (url.pathname.startsWith("/api/photos/")) return await apiPhotos(request, env, url.pathname.slice(12));
      if (url.pathname === "/api/devices") return await apiDevices(request, env, null);
      const dm = url.pathname.match(/^\/api\/devices\/(sh-[a-f0-9]{6})$/);
      if (dm) return await apiDevices(request, env, dm[1]);
      if (request.method === "POST" && url.pathname === "/api/chat") return await apiChat(request, env);
      if (request.method === "POST" && url.pathname === "/api/apply") return await apiApply(request, env, bot);
    } catch (e) {
      console.error(url.pathname, e.message);
      return json(request, { error: "failed" }, 500);
    }

    return new Response("SuvHosil bot is running.", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },

  // Runs every 10 minutes from 06:00 to 06:50 Tashkent time; each run sends up to 30 plans.
  async scheduled(event, env, ctx) {
    // Sunday 18:00 run → the weekly summary; every other run → the morning plans
    if (event.cron === "*/10 13 * * SUN") ctx.waitUntil(botFor(env).weeklySend(30).then((n) => console.log("weekly summaries sent:", n)));
    else ctx.waitUntil(botFor(env).dailySend(30).then((n) => console.log("daily plans sent:", n)));
  },
};
