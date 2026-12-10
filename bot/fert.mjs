// Fertilizer advice for the bot: a season plan per crop and area (/ogit), and a reminder
// with the morning plan when the crop reaches a feeding stage.
// The norms come from the website's fertilizer guide (fert-data.mjs is generated from it).
// All texts here are in "uz", "ru" or "en"; core.mjs turns Uzbek into Cyrillic when needed.
import { FERT_DATA } from "./fert-data.mjs";

const { FERT, STG, PRODUCTS } = FERT_DATA;
export const FERT_CROPS = Object.keys(FERT);

// Typical calendar windows in Uzbekistan for each feeding stage: [month, day, month, day].
// Regions differ by a week or two; the reminder says to follow the plant, not the date.
const WINDOWS = {
  cotton: [[10, 15, 11, 30], [4, 5, 4, 30], [5, 10, 5, 31], [6, 5, 6, 25], [7, 1, 7, 20]],
  wheat:  [[9, 20, 10, 20], [2, 25, 3, 20], [4, 1, 4, 20], [5, 1, 5, 15]],
  tomato: [[4, 10, 4, 30], [5, 5, 5, 25], [5, 26, 6, 15], [6, 16, 7, 5]],
  potato: [[3, 10, 4, 5], [4, 25, 5, 15], [5, 20, 6, 10]],
  onion:  [[3, 1, 3, 20], [4, 10, 4, 30], [5, 20, 6, 15]],
  grape:  [[3, 25, 4, 15], [5, 1, 5, 20], [6, 5, 6, 30], [9, 20, 10, 20]],
  apple:  [[3, 15, 4, 5], [4, 25, 5, 15], [6, 1, 6, 30], [9, 25, 10, 25]],
  melon:  [[4, 1, 4, 20], [5, 15, 6, 5], [6, 15, 7, 5]],
  corn:   [[4, 1, 4, 25], [5, 20, 6, 10], [6, 15, 7, 5]],
  rice:   [[4, 20, 5, 10], [6, 1, 6, 20], [7, 10, 7, 31]],
};
// The bot's own crops → the guide's crop, where it is clear which one is meant.
const FROM_BOT = { cotton: "cotton", wheat: "wheat" };

const MONTHS = {
  uz: ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};
const TX = {
  uz: {
    pickCrop: "🌱 Oʻgʻit rejasi. Qaysi ekin uchun?",
    pickHa: "Dalangiz necha gektar? Tugmani bosing yoki raqam yozing (masalan 3,5).",
    badHa: "Gektarni raqam bilan yozing, masalan: 4 yoki 2,5",
    head: "🌱 Oʻgʻit rejasi · {c} · {ha} ga",
    need: "Mavsumga kerak: N {N} · P {P} · K {K} kg/ga",
    buy: "Nima olish kerak ({ha} ga):",
    bags: "{n} qop", kg: "kg", t: "t",
    manureT: "kuzda, shudgor oldidan",
    when: "Qachon berish kerak:",
    tip: "💡 ",
    foot: "⚠️ Bu odatiy meʼyor. Har 3 yilda tuproq tahlili aniq ehtiyojni koʻrsatadi. Kimyoviy vositadan oldin agronom bilan maslahatlashing.",
    more: "Batafsil: {site}#fert",
    btnCrop: "🔄 Ekinni oʻzgartirish", btnHa: "📐 Maydonni oʻzgartirish",
    remHead: "🌱 Oʻgʻit vaqti · {c}: {s}",
    remBody: "Shu kunlarda bering ({ha}):",
    remPerHa: "1 gektarga",
    remHa: "{ha} ga uchun",
    remWater: "Oʻgʻitni sugʻorishdan oldin soling — suv uni ildizga yetkazadi.",
    remDates: "Odatda {d}; oʻsimlik holatiga qarang.",
    remMore: "Butun mavsum rejasi va maydonni kiritish: /ogit",
    btnFull: "📋 Butun mavsum rejasi",
    defic: "🌱 Oziqa yetishmasa, qaysi oʻgʻit va qancha kerakligini /ogit koʻrsatadi.",
  },
  ru: {
    pickCrop: "🌱 План удобрений. Для какой культуры?",
    pickHa: "Сколько гектаров поле? Нажмите кнопку или напишите число (например 3,5).",
    badHa: "Напишите площадь числом, например: 4 или 2,5",
    head: "🌱 План удобрений · {c} · {ha} га",
    need: "Нужно за сезон: N {N} · P {P} · K {K} кг/га",
    buy: "Что купить ({ha} га):",
    bags: "{n} мешков", kg: "кг", t: "т",
    manureT: "осенью, под вспашку",
    when: "Когда вносить:",
    tip: "💡 ",
    foot: "⚠️ Это типичные нормы. Анализ почвы раз в 3 года покажет точную потребность. Перед применением химии посоветуйтесь с агрономом.",
    more: "Подробнее: {site}#fert",
    btnCrop: "🔄 Сменить культуру", btnHa: "📐 Сменить площадь",
    remHead: "🌱 Время удобрений · {c}: {s}",
    remBody: "Внесите в эти дни ({ha}):",
    remPerHa: "на 1 гектар",
    remHa: "на {ha} га",
    remWater: "Вносите перед поливом — вода доставит удобрение к корням.",
    remDates: "Обычно {d}; ориентируйтесь на состояние растений.",
    remMore: "План на весь сезон и ввод площади: /ogit",
    btnFull: "📋 План на весь сезон",
    defic: "🌱 Если растению не хватает питания, /ogit покажет, какое удобрение и сколько нужно.",
  },
  en: {
    pickCrop: "🌱 Fertilizer plan. For which crop?",
    pickHa: "How many hectares is your field? Tap a button or type a number (for example 3.5).",
    badHa: "Please type the area as a number, for example: 4 or 2.5",
    head: "🌱 Fertilizer plan · {c} · {ha} ha",
    need: "Season need: N {N} · P {P} · K {K} kg/ha",
    buy: "What to buy ({ha} ha):",
    bags: "{n} bags", kg: "kg", t: "t",
    manureT: "in autumn, before ploughing",
    when: "When to give it:",
    tip: "💡 ",
    foot: "⚠️ These are typical norms. A soil test every 3 years shows the exact need. Ask an agronomist before using any chemical.",
    more: "More: {site}#fert",
    btnCrop: "🔄 Change crop", btnHa: "📐 Change area",
    remHead: "🌱 Fertilizer time · {c}: {s}",
    remBody: "Give it in these days ({ha}):",
    remPerHa: "per hectare",
    remHa: "for {ha} ha",
    remWater: "Spread it just before watering — the water carries it to the roots.",
    remDates: "Usually {d}; go by how the plants look.",
    remMore: "Whole-season plan and your area: /ogit",
    btnFull: "📋 Whole-season plan",
    defic: "🌱 If the crop is short of food, /ogit shows which fertilizer and how much.",
  },
};
const base = (lang) => (lang === "ru" || lang === "en" ? lang : "uz");
const tx = (lang, k) => TX[base(lang)][k];
const pick = (o, lang) => o[base(lang)] || o.en;
const fill = (s, v) => Object.keys(v).reduce((a, k) => a.split("{" + k + "}").join(v[k]), s);
function num(x, lang) {
  const s = String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, base(lang) === "en" ? "," : " ");
  return s;
}
const haStr = (ha, lang) => String(ha).replace(".", base(lang) === "en" ? "." : ",");
const shortName = (s) => s.split(" (")[0];

export function fertCropName(key, lang) { return pick(FERT[key].n, lang); }
export function defaultFertCrop(botCrop) { return FROM_BOT[botCrop] || null; }

// Products for some N, P₂O₅, K₂O (kg/ha): ammophos covers P (and part of N), urea the rest of N, potash the K.
function products(c, N, P, K) {
  const amm = P / 0.52;
  return { amm, urea: Math.max(0, N - amm * 0.11) / 0.46, pot: K / (c.so ? 0.5 : 0.6) };
}
function productLines(c, N, P, K, area, lang, withBags) {
  const p = products(c, N, P, K), out = [];
  const row = (name, kg) => { if (kg * area < 1) return; out.push(shortName(pick(name, lang)) + " — " + num(kg * area, lang) + " " + tx(lang, "kg") + (withBags ? " (" + fill(tx(lang, "bags"), { n: Math.ceil(kg * area / 50) }) + ")" : "")); };
  row(PRODUCTS.amm, p.amm); row(PRODUCTS.urea, p.urea); row(c.so ? PRODUCTS.kso : PRODUCTS.kcl, p.pot);
  return out;
}
function windowText(w, lang) {
  const m = MONTHS[base(lang)];
  return w[1] + " " + m[w[0] - 1] + " – " + w[3] + " " + m[w[2] - 1];
}

// The whole season for one crop and area.
export function seasonPlan(key, ha, lang, site) {
  const c = FERT[key], area = ha > 0 ? ha : 1, W = WINDOWS[key] || [];
  const lines = [
    fill(tx(lang, "head"), { c: pick(c.n, lang), ha: haStr(area, lang) }),
    fill(tx(lang, "need"), { N: c.N, P: c.P, K: c.K }),
    "",
    fill(tx(lang, "buy"), { ha: haStr(area, lang) }),
    ...productLines(c, c.N, c.P, c.K, area, lang, true).map((s) => "• " + s),
  ];
  if (c.m) lines.push("• " + pick(PRODUCTS.manure, lang) + " — " + num(c.m * area, lang) + " " + tx(lang, "t") + " (" + tx(lang, "manureT") + ")");
  lines.push("", tx(lang, "when"));
  c.st.forEach((s, i) => {
    const N = c.N * s[1] / 100, P = c.P * s[2] / 100, K = c.K * s[3] / 100;
    const w = W[i] ? " · " + windowText(W[i], lang) : "";
    lines.push((i + 1) + ") " + pick(STG[s[0]], lang) + w);
    lines.push("   " + productLines(c, N, P, K, area, lang, false).join(", "));
  });
  lines.push("", tx(lang, "tip") + pick(c.tip, lang), "", tx(lang, "foot"), fill(tx(lang, "more"), { site }));
  return lines.join("\n");
}

// Which feeding stage (index) of this crop falls on this date (YYYY-MM-DD), or -1.
export function dueStage(key, iso) {
  const W = WINDOWS[key]; if (!W) return -1;
  const md = +iso.slice(5, 7) * 100 + +iso.slice(8, 10);
  return W.findIndex((w) => md >= w[0] * 100 + w[1] && md <= w[2] * 100 + w[3]);
}

// The reminder sent with the morning plan.
export function reminder(key, stage, ha, lang) {
  const c = FERT[key], s = c.st[stage], area = ha > 0 ? ha : 1;
  const N = c.N * s[1] / 100, P = c.P * s[2] / 100, K = c.K * s[3] / 100;
  const who = ha > 0 ? fill(tx(lang, "remHa"), { ha: haStr(ha, lang) }) : tx(lang, "remPerHa");
  return [
    fill(tx(lang, "remHead"), { c: pick(c.n, lang), s: pick(STG[s[0]], lang) }),
    fill(tx(lang, "remBody"), { ha: who }),
    ...productLines(c, N, P, K, area, lang, true).map((x) => "• " + x),
    "",
    tx(lang, "remWater"),
    fill(tx(lang, "remDates"), { d: windowText(WINDOWS[key][stage], lang) }),
    tx(lang, "remMore"),
  ].join("\n");
}

export const fertText = (lang, k) => tx(lang, k);
// The name of a crop's feeding stage, e.g. "Shonalash".
export function stageName(key, idx, lang) { const st = FERT[key] && FERT[key].st[idx]; return st ? pick(STG[st[0]], lang) : ""; }
