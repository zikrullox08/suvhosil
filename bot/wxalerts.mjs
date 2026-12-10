// Frost and heat warnings, sent with the morning plan when a field's crop is in a sensitive stage.
// Forecast data is Open-Meteo daily: temperature_2m_min of day i is the coldest hour of that date, i.e. the
// early morning, so day 1's minimum is "tonight". Air temperature is measured at 2 m: frost on the ground
// can already form at +1…+2 °C, so the frost threshold is +1 °C.
// Texts are in "uz", "ru" or "en"; core.mjs turns Uzbek into Cyrillic when needed.

// Months/days when each crop is sensitive, and the thresholds. [m1, d1, m2, d2]
const RULES = {
  cotton:  { frost: [[4, 1, 5, 31], [9, 20, 10, 31]], frostAt: 1, heat: [[6, 1, 8, 31]], heatAt: 41 },
  wheat:   { frost: [[4, 1, 5, 10]], frostAt: -1, heat: [[5, 1, 6, 20]], heatAt: 36 },
  veg:     { frost: [[3, 15, 5, 20], [9, 25, 11, 15]], frostAt: 1, heat: [[5, 15, 8, 31]], heatAt: 38 },
  orchard: { frost: [[3, 1, 4, 30]], frostAt: 0, heat: [[6, 1, 8, 31]], heatAt: 40 },
};
const inWin = (wins, iso) => { const md = +iso.slice(5, 7) * 100 + +iso.slice(8, 10); return wins.some((w) => md >= w[0] * 100 + w[1] && md <= w[2] * 100 + w[3]); };

const TX = {
  uz: {
    frostHead: "❄️ Sovuq xavfi: {when} {t}°C gacha",
    heatHead: "🔥 Kuchli issiq: {when} {t}°C gacha",
    when: ["bugun", "bu kecha", "ertaga kechasi"], whenHeat: ["bugun", "ertaga", "indinga"],
    stage: { cotton: { frost: "koʻchat davri / koʻsak ochilishi", heat: "gullash va koʻsak tugish" }, wheat: { frost: "boshoqlash", heat: "don toʻlishi" }, veg: { frost: "koʻchat davri", heat: "gullash va meva" }, orchard: { frost: "gullash davri", heat: "meva oʻsishi" } },
    todo: "Nima qilish kerak:",
    frost: {
      cotton: ["kechqurun yengil sugʻoring — nam tuproq issiqni uzoqroq saqlaydi", "koʻchatlarni plyonka yoki agrovolokno bilan yoping", "azotli oʻgʻitni sovuqdan keyinga qoldiring"],
      wheat: ["kechqurun sugʻorish sovuq zararini kamaytiradi", "sovuqdan keyin 3–4 kun boshoqlarni tekshiring", "shu kunlarda kimyoviy ishlov bermang"],
      veg: ["koʻchatlarni plyonka, agrovolokno yoki qogʻoz qalpoq bilan yoping", "kechqurun sugʻoring, ertalab emas", "issiqxona va tunnellarni kechasi yopiq tuting"],
      orchard: ["gullagan bogʻni kechqurun sugʻoring yoki yomgʻirlatib sugʻoring", "tongda bogʻ chetida tutun qiling (somon, nam xashak)", "gul va tugunchalarni 2–3 kundan keyin tekshiring"],
    },
    heat: {
      cotton: ["erta tongda yoki kechqurun sugʻoring, peshinda sugʻormang", "sugʻorish oraligʻini 1–2 kunga qisqartiring", "issiqda kimyoviy purkash qilmang"],
      wheat: ["garmsel xavfi: don toʻlishida bir marta sugʻorish hosilni saqlaydi", "sugʻorishni erta tongda qiling", "peshinda purkash va ishlov bermang"],
      veg: ["har kuni erta tongda sugʻoring", "tuproqni mulchalang (somon), mevalarni quyoshdan soya qiling", "issiqda oʻgʻit va purkash bermang"],
      orchard: ["daraxt tagini chuqur sugʻoring, erta tongda", "yosh daraxtlar tanasini oqlang yoki soya qiling", "peshinda purkamang"],
    },
    foot: "Ob-havo prognozi har tong yangilanadi. 7 kunlik reja: /plan",
  },
  ru: {
    frostHead: "❄️ Угроза заморозка: {when} до {t}°C",
    heatHead: "🔥 Сильная жара: {when} до {t}°C",
    when: ["сегодня", "этой ночью", "завтра ночью"], whenHeat: ["сегодня", "завтра", "послезавтра"],
    stage: { cotton: { frost: "всходы / раскрытие коробочек", heat: "цветение и завязь" }, wheat: { frost: "колошение", heat: "налив зерна" }, veg: { frost: "рассада", heat: "цветение и плоды" }, orchard: { frost: "цветение", heat: "рост плодов" } },
    todo: "Что сделать:",
    frost: {
      cotton: ["вечером слегка полейте — влажная почва дольше держит тепло", "укройте всходы плёнкой или агроволокном", "азотную подкормку отложите на после заморозка"],
      wheat: ["вечерний полив уменьшает вред от заморозка", "через 3–4 дня проверьте колосья", "в эти дни не проводите химобработки"],
      veg: ["укройте рассаду плёнкой, агроволокном или колпаками", "поливайте вечером, а не утром", "ночью держите теплицы и тоннели закрытыми"],
      orchard: ["вечером полейте цветущий сад или включите дождевание", "на рассвете разведите дымовые кучи по краю сада (солома, влажное сено)", "через 2–3 дня проверьте цветки и завязи"],
    },
    heat: {
      cotton: ["поливайте рано утром или вечером, не в полдень", "сократите интервал между поливами на 1–2 дня", "в жару не опрыскивайте химией"],
      wheat: ["угроза гармселя: один полив при наливе зерна сохраняет урожай", "поливайте рано утром", "в полдень не опрыскивайте и не обрабатывайте"],
      veg: ["поливайте каждый день рано утром", "замульчируйте почву (солома), притените плоды", "в жару не вносите удобрения и не опрыскивайте"],
      orchard: ["глубоко полейте приствольные круги рано утром", "побелите или притените стволы молодых деревьев", "в полдень не опрыскивайте"],
    },
    foot: "Прогноз обновляется каждое утро. План на 7 дней: /plan",
  },
  en: {
    frostHead: "❄️ Frost risk: {when}, down to {t}°C",
    heatHead: "🔥 Extreme heat: {when}, up to {t}°C",
    when: ["today", "tonight", "tomorrow night"], whenHeat: ["today", "tomorrow", "the day after tomorrow"],
    stage: { cotton: { frost: "seedlings / boll opening", heat: "flowering and boll set" }, wheat: { frost: "heading", heat: "grain filling" }, veg: { frost: "seedlings", heat: "flowering and fruit" }, orchard: { frost: "blossom", heat: "fruit growth" } },
    todo: "What to do:",
    frost: {
      cotton: ["water lightly in the evening — moist soil holds heat longer", "cover seedlings with plastic or frost cloth", "put off nitrogen fertilizer until after the frost"],
      wheat: ["an evening watering reduces frost damage", "check the ears 3–4 days after the frost", "no chemical spraying in these days"],
      veg: ["cover seedlings with plastic, frost cloth or caps", "water in the evening, not in the morning", "keep greenhouses and tunnels closed at night"],
      orchard: ["water the blooming orchard in the evening or run sprinklers", "at dawn, light smoke piles at the orchard edge (straw, damp hay)", "check blossoms and fruitlets 2–3 days later"],
    },
    heat: {
      cotton: ["water at dawn or in the evening, never at midday", "shorten the gap between waterings by 1–2 days", "no chemical spraying in the heat"],
      wheat: ["hot dry wind risk: one watering at grain filling saves yield", "water early in the morning", "no spraying or field work at midday"],
      veg: ["water every day early in the morning", "mulch the soil (straw) and shade the fruit", "no fertilizer or spraying in the heat"],
      orchard: ["water deeply under the trees early in the morning", "whitewash or shade young tree trunks", "no spraying at midday"],
    },
    foot: "The forecast is updated every morning. 7-day plan: /plan",
  },
};
const base = (lang) => (lang === "ru" || lang === "en" ? lang : "uz");
const fill = (s, v) => Object.keys(v).reduce((a, k) => a.split("{" + k + "}").join(v[k]), s);

// Finds the coming frost and heat events for one field. d = the region's 7-day forecast.
// Returns [{ kind: "frost"|"heat", day: index, date, t }] — at most one of each kind, the worst in the window.
export function findEvents(crop, d) {
  const R = RULES[crop]; if (!R || !d || !d.time) return [];
  const out = [];
  let frost = null;
  for (const i of [1, 2]) {            // tonight and tomorrow night
    const t = d.temperature_2m_min[i], date = d.time[i];
    if (t == null || !inWin(R.frost, date)) continue;
    if (t <= R.frostAt && (!frost || t < frost.t)) frost = { kind: "frost", day: i, date, t: Math.round(t) };
  }
  if (frost) out.push(frost);
  let heat = null;
  for (const i of [0, 1, 2]) {         // today, tomorrow, the day after
    const t = d.temperature_2m_max[i], date = d.time[i];
    if (t == null || !inWin(R.heat, date)) continue;
    if (t >= R.heatAt && (!heat || t > heat.t)) heat = { kind: "heat", day: i, date, t: Math.round(t) };
  }
  if (heat) out.push(heat);
  return out;
}

// One message for one event, covering every field it affects. fields: [{ label, crop }]
export function warningText(ev, fields, lang) {
  const T = TX[base(lang)], crop = fields[0].crop;
  const head = fill(ev.kind === "frost" ? T.frostHead : T.heatHead, { when: (ev.kind === "frost" ? T.when : T.whenHeat)[ev.day] + " (" + ev.date.slice(8, 10) + "." + ev.date.slice(5, 7) + ")", t: (ev.t > 0 && ev.kind === "heat" ? "+" : "") + ev.t });
  // "spring stage / autumn stage" labels: pick the half that fits the date
  const stage = (c) => { const s = T.stage[c][ev.kind], p = s.split(" / "); return p.length > 1 ? p[+ev.date.slice(5, 7) <= 6 ? 0 : 1] : s; };
  const who = fields.map((f) => "🌱 " + f.label + " (" + stage(f.crop) + ")");
  const tips = [...new Set(fields.flatMap((f) => T[ev.kind][f.crop]))].slice(0, 5);
  return [head, ...who, "", T.todo, ...tips.map((s) => "• " + s), "", T.foot].join("\n");
}
