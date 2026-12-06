// Crop disease detection: prompt, answer parsing and the text farmers read.
// The model call itself lives in worker.mjs (Cloudflare Workers AI).

import { toCyr } from "./core.mjs";
import { PROBLEM_KEYS } from "./outbreaks.mjs";

const LANGNAME = { en: "English", ru: "Russian", uz: "Uzbek (Latin script)", uzc: "Uzbek (Latin script)" };
export const STATUSES = ["healthy", "disease", "pest", "deficiency", "unclear", "not_plant"];

export function detectPrompt(lang, crop) {
  return "You are an experienced agronomist helping farmers in Uzbekistan. Look at the attached photo of a crop" +
    (crop ? " (the farmer says it is " + crop + ")" : "") +
    ". Decide whether the plant looks healthy, or shows a disease, pest damage or a nutrient problem.\n" +
    "Reply with ONLY a JSON object, no other text, of this shape:\n" +
    '{"status":"healthy"|"disease"|"pest"|"deficiency"|"unclear"|"not_plant","name":string,"confidence":"low"|"medium"|"high",' +
    '"problem":string,"signs":[up to 3 short strings],"actions":[up to 3 short practical steps for today],"prevention":[up to 2 short strings],"see_agronomist":boolean}\n' +
    "Write every string value in " + LANGNAME[lang || "en"] + ", in simple words a farmer understands. " +
    "\"name\" is the most likely problem and the crop, or the crop and \"healthy\". " +
    "Never give chemical doses or product brand names: when a chemical might help, say to ask an agronomist and follow the product label, and set see_agronomist to true. " +
    "\"problem\" is the closest match from this fixed list: " + PROBLEM_KEYS.join(", ") + ", or \"other\" if none fits or the plant is healthy. Write it exactly as in the list, in English. " +
    "If the photo is blurry or shows no plant, use \"unclear\" or \"not_plant\" and use \"actions\" to explain how to take a better photo.";
}

// Reads the model's answer (which may wrap the JSON in text or a code fence) into a safe result object.
export function parseDetect(raw, lang) {
  let obj = raw;
  if (typeof raw === "string") {
    const s = raw.replace(/```(?:json)?/g, "");
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) throw new Error("no JSON in answer");
    obj = JSON.parse(s.slice(a, b + 1));
  }
  const str = (v) => (typeof v === "string" ? v.slice(0, 200) : "");
  const list = (v, n) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, n).map((x) => x.slice(0, 200)) : []);
  // common spelling slips by the translator, then Cyrillic if asked
  const fix = (v) => (lang === "uz" || lang === "uzc" ? v.replace(/bargʻ/gi, (m) => m.slice(0, 4)).replace(/'/g, "ʻ") : v);
  const conv = (v) => (lang === "uzc" ? toCyr(fix(v)) : fix(v));
  const r = {
    status: STATUSES.includes(obj.status) ? obj.status : "unclear",
    name: conv(str(obj.name)),
    confidence: ["low", "medium", "high"].includes(obj.confidence) ? obj.confidence : "low",
    signs: list(obj.signs, 3).map(conv),
    actions: list(obj.actions, 3).map(conv),
    prevention: list(obj.prevention, 2).map(conv),
    see_agronomist: !!obj.see_agronomist,
    problem: PROBLEM_KEYS.includes(obj.problem) ? obj.problem : "other",
  };
  if (r.status === "disease" || r.status === "pest") r.see_agronomist = r.see_agronomist || r.confidence !== "high";
  return r;
}

const L = {
  uz: {
    checking: "🔍 Suratni tekshiryapman, biroz kuting…",
    status: { healthy: "✅ Sogʻlom", disease: "⚠️ Kasallik aniqlandi", pest: "🐛 Zararkunanda", deficiency: "🟡 Oziqa yetishmasligi", unclear: "❔ Aniq emas", not_plant: "❔ Suratda ekin yoʻq" },
    conf: "Ishonch", lv: { low: "past", medium: "oʻrta", high: "yuqori" },
    signs: "Nima koʻrinmoqda:", actions: "Hozir nima qilish kerak:", prevent: "Keyingi safar:",
    expert: "👨‍🌾 Biror narsa sepishdan oldin buni agronomga koʻrsating.",
    note: "Detektor xato qilishi mumkin. Kimyoviy vositadan oldin agronom bilan maslahatlashing.",
    fail: "Suratni hozir tekshirib boʻlmadi. Birozdan keyin qayta yuboring.",
    limit: "Bugungi tekshiruvlar soni tugadi. Ertaga qayta urinib koʻring.",
  },
  ru: {
    checking: "🔍 Проверяю фото, подождите немного…",
    status: { healthy: "✅ Здоровое", disease: "⚠️ Обнаружена болезнь", pest: "🐛 Вредители", deficiency: "🟡 Нехватка питания", unclear: "❔ Неясно", not_plant: "❔ На фото нет растения" },
    conf: "Уверенность", lv: { low: "низкая", medium: "средняя", high: "высокая" },
    signs: "Что видно:", actions: "Что делать сейчас:", prevent: "В следующий раз:",
    expert: "👨‍🌾 Покажите это агроному, прежде чем что-то опрыскивать.",
    note: "Детектор может ошибаться. Перед химией посоветуйтесь с агрономом.",
    fail: "Не удалось проверить фото. Отправьте его ещё раз чуть позже.",
    limit: "Лимит проверок на сегодня исчерпан. Попробуйте завтра.",
  },
  en: {
    checking: "🔍 Checking your photo, one moment…",
    status: { healthy: "✅ Healthy", disease: "⚠️ Disease found", pest: "🐛 Pest damage", deficiency: "🟡 Nutrient problem", unclear: "❔ Not sure", not_plant: "❔ No crop in the photo" },
    conf: "Confidence", lv: { low: "low", medium: "medium", high: "high" },
    signs: "What we see:", actions: "What to do now:", prevent: "Next time:",
    expert: "👨‍🌾 Show this to an agronomist before you spray anything.",
    note: "The detector can be wrong. Check with an agronomist before using any chemical.",
    fail: "Couldn't check the photo right now. Please send it again in a moment.",
    limit: "Today's photo checks are used up. Please try again tomorrow.",
  },
};
export function dt(lang, key) {
  const v = L[lang === "uzc" ? "uz" : (L[lang] ? lang : "uz")][key];
  if (lang !== "uzc") return v;
  if (typeof v === "string") return toCyr(v);
  const o = {}; for (const k in v) o[k] = toCyr(v[k]); return o;
}

export function detectionText(lang, r) {
  const bullet = (arr) => arr.map((x) => "• " + x).join("\n");
  let s = dt(lang, "status")[r.status] + (r.name ? ": " + r.name : "") + "\n" +
    dt(lang, "conf") + ": " + dt(lang, "lv")[r.confidence];
  if (r.signs.length) s += "\n\n" + dt(lang, "signs") + "\n" + bullet(r.signs);
  if (r.actions.length) s += "\n\n" + dt(lang, "actions") + "\n" + bullet(r.actions);
  if (r.prevention.length) s += "\n\n" + dt(lang, "prevent") + "\n" + bullet(r.prevention);
  if (r.see_agronomist) s += "\n\n" + dt(lang, "expert");
  return s + "\n\n" + dt(lang, "note");
}
