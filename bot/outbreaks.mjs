// Disease watch: photo checks from many farmers → early warnings for their neighbours.
//
// Each check that finds a disease or pest (with medium or high confidence) is saved as an
// anonymous case. When at least MIN_FARMERS different farmers in the same region report the
// same problem on the same crop within WINDOW_DAYS, it is an outbreak: the bot warns the other
// farmers there who grow that crop (once per week at most), and it appears on the website map.
// One wrong AI guess can never raise an alarm on its own.

import { toCyr, REGIONS, CROPS } from "./core.mjs";

export const MIN_FARMERS = 3;
export const WINDOW_DAYS = 7;
const DAY = 86400;

// Fixed problem names, so reports in different languages count as the same thing.
export const PROBLEMS = {
  rust:           { uz: "zang kasalligi", ru: "ржавчина", en: "rust" },
  powdery_mildew: { uz: "unshudring", ru: "мучнистая роса", en: "powdery mildew" },
  downy_mildew:   { uz: "soxta unshudring", ru: "ложная мучнистая роса", en: "downy mildew" },
  late_blight:    { uz: "fitoftoroz", ru: "фитофтороз", en: "late blight" },
  early_blight:   { uz: "alternarioz", ru: "альтернариоз", en: "early blight" },
  leaf_spot:      { uz: "barg dogʻlanishi", ru: "пятнистость листьев", en: "leaf spot" },
  wilt:           { uz: "soʻlish (vilt)", ru: "увядание (вилт)", en: "wilt" },
  root_rot:       { uz: "ildiz chirishi", ru: "корневая гниль", en: "root rot" },
  scab:           { uz: "qoraqoʻtir", ru: "парша", en: "scab" },
  leaf_curl:      { uz: "barg burishishi", ru: "курчавость листьев", en: "leaf curl" },
  smut:           { uz: "qorakuya", ru: "головня", en: "smut" },
  mosaic_virus:   { uz: "mozaika virusi", ru: "мозаичный вирус", en: "mosaic virus" },
  aphids:         { uz: "shira", ru: "тля", en: "aphids" },
  spider_mites:   { uz: "oʻrgimchakkana", ru: "паутинный клещ", en: "spider mites" },
  whitefly:       { uz: "oqqanot", ru: "белокрылка", en: "whitefly" },
  bollworm:       { uz: "koʻsak qurti", ru: "хлопковая совка", en: "bollworm" },
  thrips:         { uz: "trips", ru: "трипсы", en: "thrips" },
  codling_moth:   { uz: "olma qurti", ru: "яблонная плодожорка", en: "codling moth" },
};
export const PROBLEM_KEYS = Object.keys(PROBLEMS);

// The website's detector offers specific crops; the bot works with four crop groups.
const CROP_GROUP = { cotton: "cotton", wheat: "wheat", tomato: "veg", cucumber: "veg", potato: "veg", vegetables: "veg", veg: "veg", apple: "orchard", grape: "orchard", apricot: "orchard", orchard: "orchard" };
export const cropGroup = (name) => CROP_GROUP[String(name || "").toLowerCase()] || null;

const name = (obj, lang) => { const b = lang === "uzc" ? "uz" : (obj[lang] ? lang : "uz"); const v = obj[b]; return lang === "uzc" ? toCyr(v) : v; };
export const problemName = (key, lang) => (PROBLEMS[key] ? name(PROBLEMS[key], lang) : key);

// one-way id for "different farmers" counting (never stored in readable form)
export async function reporterId(secret, raw) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret + "|" + raw));
  return [...new Uint8Array(d)].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Saves a case if it is worth counting. Returns a new alert when this case completes an outbreak.
export async function recordCase(env, { region, crop, result, source, reporter }) {
  if (!env.DB || !result) return null;
  if (!Number.isInteger(region) || region < 0 || region >= REGIONS.length) return null;
  if (!CROPS[crop]) return null;
  if (result.status !== "disease" && result.status !== "pest") return null;
  if (result.confidence === "low" || !PROBLEMS[result.problem]) return null;
  const now = Math.floor(Date.now() / 1000), since = now - WINDOW_DAYS * DAY;
  await env.DB.prepare("INSERT INTO cases (ts, region, crop, problem, confidence, source, reporter) VALUES (?,?,?,?,?,?,?)")
    .bind(now, region, crop, result.problem, result.confidence, source, reporter).run();
  const c = await env.DB.prepare("SELECT COUNT(*) AS cases, COUNT(DISTINCT reporter) AS farmers FROM cases WHERE region=? AND crop=? AND problem=? AND ts>?")
    .bind(region, crop, result.problem, since).first();
  if (!c || c.farmers < MIN_FARMERS) return null;
  const recent = await env.DB.prepare("SELECT id FROM alerts WHERE region=? AND crop=? AND problem=? AND ts>?")
    .bind(region, crop, result.problem, since).first();
  if (recent) return null;
  const ins = await env.DB.prepare("INSERT INTO alerts (ts, region, crop, problem, cases, farmers) VALUES (?,?,?,?,?,?)")
    .bind(now, region, crop, result.problem, c.cases, c.farmers).run();
  return { id: ins.meta.last_row_id, ts: now, region, crop, problem: result.problem, cases: c.cases, farmers: c.farmers };
}

// Alerts from the last `days` for one region + crop (for the morning plan).
export async function alertsFor(env, region, crop, days = 3) {
  if (!env.DB || !Number.isInteger(region) || !crop) return [];
  const { results } = await env.DB.prepare("SELECT * FROM alerts WHERE region=? AND crop=? AND ts>? ORDER BY ts DESC LIMIT 3")
    .bind(region, crop, Math.floor(Date.now() / 1000) - days * DAY).all();
  return results || [];
}

// Active outbreaks for the website map: problems reported by enough farmers recently.
export async function activeOutbreaks(env, days = 14) {
  if (!env.DB) return [];
  const { results } = await env.DB.prepare(
    "SELECT region, crop, problem, COUNT(*) AS cases, COUNT(DISTINCT reporter) AS farmers, MAX(ts) AS last FROM cases WHERE ts>? GROUP BY region, crop, problem HAVING COUNT(DISTINCT reporter) >= ? ORDER BY last DESC LIMIT 60")
    .bind(Math.floor(Date.now() / 1000) - days * DAY, MIN_FARMERS).all();
  return results || [];
}

// All recent cases for the owner (below the outbreak threshold too).
export async function recentCases(env, days = 30) {
  if (!env.DB) return { cases: [], alerts: [] };
  const since = Math.floor(Date.now() / 1000) - days * DAY;
  const [c, a] = await Promise.all([
    env.DB.prepare("SELECT region, crop, problem, COUNT(*) AS cases, COUNT(DISTINCT reporter) AS farmers, MAX(ts) AS last FROM cases WHERE ts>? GROUP BY region, crop, problem ORDER BY last DESC LIMIT 100").bind(since).all(),
    env.DB.prepare("SELECT * FROM alerts WHERE ts>? ORDER BY ts DESC LIMIT 50").bind(since).all(),
  ]);
  return { cases: c.results || [], alerts: a.results || [] };
}

const TX = {
  uz: "⚠️ Kasallik ogohlantirishi — {region}\n\n{crop}: {problem} koʻpaymoqda. Soʻnggi {days} kunda {n} ta fermer suratida shu muammo aniqlandi.\n\nDalangizni tekshiring. Shubhali barg yoki meva boʻlsa, suratini shu yerga yuboring — tekshirib beraman.\n\nBu ogohlantirish, tashxis emas. Dori sepishdan oldin agronom bilan maslahatlashing.",
  ru: "⚠️ Предупреждение о болезни — {region}\n\n{crop}: растёт число случаев — {problem}. За последние {days} дней это нашли на фото у фермеров: {n}.\n\nПроверьте своё поле. Если увидите подозрительный лист или плод, пришлите фото сюда — я проверю.\n\nЭто предупреждение, а не диагноз. Перед обработкой посоветуйтесь с агрономом.",
  en: "⚠️ Disease warning — {region}\n\n{crop}: {problem} is spreading. In the last {days} days, {n} farmers' photos showed this problem.\n\nCheck your field. If you see a suspicious leaf or fruit, send a photo here and I'll check it.\n\nThis is a warning, not a diagnosis. Talk to an agronomist before spraying anything.",
};
export function alertText(lang, a) {
  const base = lang === "uzc" ? "uz" : (TX[lang] ? lang : "uz");
  let s = TX[base]
    .replace("{region}", name(REGIONS[a.region], base))
    .replace("{crop}", name(CROPS[a.crop], base))
    .replace("{problem}", problemName(a.problem, base))
    .replace("{days}", String(WINDOW_DAYS))
    .replace("{n}", String(a.farmers));
  return lang === "uzc" ? toCyr(s) : s;
}
