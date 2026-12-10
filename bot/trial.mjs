// Free trial and plans: every farmer gets 30 days of everything, then the plans on the website's Prices
// section. Nobody is cut off for now — the bot only reminds. Payment is recorded by the owner on the
// admin page (u.paidUntil, u.plan) until online payment is connected.
// Texts are in "uz", "ru" or "en"; core.mjs turns Uzbek into Cyrillic when needed.

export const TRIAL_DAYS = 30;
export const PLANS = {
  farmer:  { price: 39000,  n: { uz: "Fermer", ru: "Фермер", en: "Farmer" },
    who: { uz: "20 gektargacha, 3 tagacha dala", ru: "до 20 га, до 3 полей", en: "up to 20 ha, 3 fields" } },
  pro:     { price: 99000,  n: { uz: "Fermer Pro", ru: "Фермер Про", en: "Farmer Pro" },
    who: { uz: "100 gektargacha, sensorlar, mavsum hisoboti", ru: "до 100 га, датчики, отчёт за сезон", en: "up to 100 ha, sensors, season report" } },
  cluster: { price: 450000, from: true, n: { uz: "Klaster", ru: "Кластер", en: "Cluster" },
    who: { uz: "klaster va agrofirmalar uchun", ru: "для кластеров и агрофирм", en: "for clusters and agro firms" } },
};

const TX = {
  uz: {
    start: "🎁 Birinchi 30 kun bepul — barcha imkoniyatlar bilan. Tariflar: /tarif",
    warn: "⏳ Bepul oyingiz tugashiga {n} kun qoldi ({d} gacha).\nSuvHosil bilan davom etish uchun tarif tanlang — bot ishlashda davom etadi.",
    end: "🎁 Bepul oyingiz tugadi. Umid qilamizki, SuvHosil foydali boʻldi!\nDavom etish uchun tarif tanlang. Hozircha bot ishlashda davom etadi.",
    pwarn: "⏳ «{p}» tarifingiz {d} da tugaydi ({n} kun qoldi).",
    pend: "«{p}» tarifingiz muddati tugadi. Uzaytirish uchun tarif tanlang.",
    head: "💳 SuvHosil tariflari",
    stTrial: "Sizda: bepul sinov, yana {n} kun ({d} gacha).",
    stEnded: "Sizda: bepul sinov tugagan.",
    stPaid: "Sizda: «{p}», {d} gacha. Rahmat! ✅",
    mo: "soʻm/oy", from: "{p} soʻmdan/oy", year: "Yillik toʻlov = 10 oy narxi (2 oy sovgʻa).",
    how: "Tanlash uchun tugmani bosing — administrator siz bilan bogʻlanadi.\nSizning ID: {id}",
    more: "Batafsil: {site}#price",
    btnTarif: "💳 Tariflar",
    btnBuy: "✅ {p} — {price}",
    asked: "Rahmat! Soʻrovingiz yuborildi: «{p}». Administrator tez orada Telegram'da siz bilan bogʻlanadi.\nSizning ID: {id}",
    askedAgain: "Soʻrovingiz bugun yuborilgan. Administrator tez orada bogʻlanadi.",
    paid: "✅ Toʻlov qabul qilindi: «{p}», {d} gacha. Rahmat!",
  },
  ru: {
    start: "🎁 Первые 30 дней бесплатно — со всеми функциями. Тарифы: /tarif",
    warn: "⏳ До конца бесплатного месяца осталось {n} дн. (до {d}).\nЧтобы продолжить с SuvHosil, выберите тариф — бот продолжит работать.",
    end: "🎁 Бесплатный месяц закончился. Надеемся, SuvHosil был полезен!\nЧтобы продолжить, выберите тариф. Пока бот продолжает работать.",
    pwarn: "⏳ Ваш тариф «{p}» заканчивается {d} (осталось {n} дн.).",
    pend: "Срок тарифа «{p}» закончился. Выберите тариф, чтобы продлить.",
    head: "💳 Тарифы SuvHosil",
    stTrial: "У вас: бесплатный период, ещё {n} дн. (до {d}).",
    stEnded: "У вас: бесплатный период закончился.",
    stPaid: "У вас: «{p}» до {d}. Спасибо! ✅",
    mo: "сум/мес", from: "от {p} сум/мес", year: "Оплата за год = цена 10 месяцев (2 месяца в подарок).",
    how: "Нажмите кнопку, чтобы выбрать, — администратор свяжется с вами.\nВаш ID: {id}",
    more: "Подробнее: {site}#price",
    btnTarif: "💳 Тарифы",
    btnBuy: "✅ {p} — {price}",
    asked: "Спасибо! Заявка отправлена: «{p}». Администратор скоро свяжется с вами в Telegram.\nВаш ID: {id}",
    askedAgain: "Заявка сегодня уже отправлена. Администратор скоро свяжется.",
    paid: "✅ Оплата получена: «{p}» до {d}. Спасибо!",
  },
  en: {
    start: "🎁 The first 30 days are free — everything included. Plans: /tarif",
    warn: "⏳ {n} days left of your free month (until {d}).\nPick a plan to keep going with SuvHosil — the bot keeps working.",
    end: "🎁 Your free month is over. We hope SuvHosil helped!\nPick a plan to continue. For now the bot keeps working.",
    pwarn: "⏳ Your “{p}” plan ends on {d} ({n} days left).",
    pend: "Your “{p}” plan has ended. Pick a plan to renew.",
    head: "💳 SuvHosil plans",
    stTrial: "You have: free trial, {n} more days (until {d}).",
    stEnded: "You have: free trial ended.",
    stPaid: "You have: “{p}” until {d}. Thank you! ✅",
    mo: "so'm/month", from: "from {p} so'm/month", year: "Yearly = 10 months' price (2 months free).",
    how: "Tap a button to choose — the administrator will contact you.\nYour ID: {id}",
    more: "More: {site}#price",
    btnTarif: "💳 Plans",
    btnBuy: "✅ {p} — {price}",
    asked: "Thank you! Request sent: “{p}”. The administrator will contact you on Telegram soon.\nYour ID: {id}",
    askedAgain: "Your request was already sent today. The administrator will contact you soon.",
    paid: "✅ Payment received: “{p}” until {d}. Thank you!",
  },
};
const base = (lang) => (lang === "ru" || lang === "en" ? lang : "uz");
export const trialText = (lang, k) => TX[base(lang)][k];
const fill = (s, v) => Object.keys(v).reduce((a, k) => a.split("{" + k + "}").join(v[k]), s);
const money = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const dayMs = 864e5;
export function addDays(iso, n) { return new Date(Date.parse(iso) + n * dayMs).toISOString().slice(0, 10); }
const diff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / dayMs); // a - b in days
const dmy = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4);
export const planName = (key, lang) => (PLANS[key] ? PLANS[key].n[base(lang)] : key || "");

// Starts the trial clock the first time we see a set-up farmer. Returns true if it changed u.
export function ensureTrial(u, today) { if (u.trialStart) return false; u.trialStart = today; return true; }

// { state: "paid" | "trial" | "ended", left (days), until (YYYY-MM-DD) }
export function status(u, today) {
  if (u.paidUntil && u.paidUntil >= today) return { state: "paid", left: diff(u.paidUntil, today), until: u.paidUntil };
  const start = u.trialStart || today, until = addDays(start, TRIAL_DAYS + (u.trialBonus || 0)), left = diff(until, today);   // trialBonus: free days earned by inviting neighbours
  return left > 0 ? { state: "trial", left, until } : { state: "ended", left: 0, until };
}

// A one-time notice for today, or null. Marks it in u.trialNotes (caller saves u).
export function notice(u, today, lang) {
  const st = status(u, today), seen = u.trialNotes || [];
  let id = null, text = null;
  if (st.state === "trial" && st.left <= 3) { id = "warn:" + u.trialStart + ":" + (u.trialBonus || 0); text = fill(trialText(lang, "warn"), { n: st.left, d: dmy(st.until) }); }
  else if (st.state === "paid" && st.left <= 3) { id = "pwarn:" + u.paidUntil; text = fill(trialText(lang, "pwarn"), { p: planName(u.plan, lang), n: st.left, d: dmy(st.until) }); }
  else if (st.state === "ended" && u.paidUntil && u.paidUntil < today) { id = "pend:" + u.paidUntil; text = fill(trialText(lang, "pend"), { p: planName(u.plan, lang) }); }
  else if (st.state === "ended") { id = "end:" + u.trialStart + ":" + (u.trialBonus || 0); text = trialText(lang, "end"); }
  if (!id || seen.includes(id)) return null;
  u.trialNotes = [...seen, id].slice(-10);
  return text;
}

export function tarifText(u, chat, lang, today, site) {
  const st = status(u, today);
  const line = st.state === "paid" ? fill(trialText(lang, "stPaid"), { p: planName(u.plan, lang), d: dmy(st.until) })
    : st.state === "trial" ? fill(trialText(lang, "stTrial"), { n: st.left, d: dmy(st.until) }) : trialText(lang, "stEnded");
  const rows = Object.keys(PLANS).map((k) => {
    const p = PLANS[k], price = p.from ? fill(trialText(lang, "from"), { p: money(p.price) }) : money(p.price) + " " + trialText(lang, "mo");
    return "• " + p.n[base(lang)] + " — " + price + "\n   " + p.who[base(lang)];
  });
  return [trialText(lang, "head"), line, "", ...rows, "", trialText(lang, "year"), "", fill(trialText(lang, "how"), { id: chat }), fill(trialText(lang, "more"), { site })].join("\n");
}
export function buyButtons(lang) {
  return Object.keys(PLANS).map((k) => {
    const p = PLANS[k], price = p.from ? fill(trialText(lang, "from"), { p: money(p.price) }) : money(p.price) + " " + trialText(lang, "mo");
    return [{ text: fill(trialText(lang, "btnBuy"), { p: p.n[base(lang)], price }), callback_data: "buy:" + k }];
  });
}
export function paidText(lang, plan, until) { return fill(trialText(lang, "paid"), { p: planName(plan, lang), d: dmy(until) }); }
