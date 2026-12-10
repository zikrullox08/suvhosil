// The Sunday evening summary: sent automatically to every farmer with morning messages on.
// core.mjs works out the numbers; this file only turns them into text.
// Texts are in "uz", "ru" or "en"; core.mjs turns Uzbek into Cyrillic when needed (field names stay as typed).

const TX = {
  uz: {
    head: "📊 Haftalik hisobot · {d1} – {d2}",
    wat: "💧 Shu hafta: {n} marta sugʻordingiz",
    watNone: "💧 Shu hafta sugʻorish belgilanmadi (sugʻorsangiz «💧 Bugun sugʻordim» ni bosing)",
    rain: "🌧 Yomgʻir: {r} mm",
    rainSaved: " — taxminan {s} ta sugʻorishni tejadi",
    rainNone: "🌧 Yomgʻir yogʻmadi",
    temp: "🌡 {mn}…{mx}°C, eng issiq kun — {day}",
    next: "📅 Kelasi hafta sugʻorish: {d}",
    nextNone: "📅 Kelasi hafta sugʻorish shart emas",
    fert: "🌱 Oʻgʻit vaqti yaqin: {s} — /ogit",
    trial: "⏳ Bepul oyingizga {n} kun qoldi — /tarif",
    invite: "👥 Doʻstlaringizni taklif qiling: 15 kishi = +1 oy bepul — /taklif",
    foot: "Yaxshi hafta tilaymiz! Ertaga 06:00 da yangi reja keladi.",
  },
  ru: {
    head: "📊 Итоги недели · {d1} – {d2}",
    wat: "💧 На этой неделе: {n} полив(а)",
    watNone: "💧 На этой неделе поливов не отмечено (после полива нажмите «💧 Полил сегодня»)",
    rain: "🌧 Дождь: {r} мм",
    rainSaved: " — сэкономил примерно {s} полив(а)",
    rainNone: "🌧 Дождей не было",
    temp: "🌡 {mn}…{mx}°C, самый жаркий день — {day}",
    next: "📅 Полив на следующей неделе: {d}",
    nextNone: "📅 На следующей неделе полив не нужен",
    fert: "🌱 Скоро время удобрений: {s} — /ogit",
    trial: "⏳ До конца бесплатного месяца {n} дн. — /tarif",
    invite: "👥 Пригласите друзей: 15 человек = +1 месяц бесплатно — /taklif",
    foot: "Хорошей недели! Завтра в 06:00 придёт новый план.",
  },
  en: {
    head: "📊 Your week · {d1} – {d2}",
    wat: "💧 This week: {n} watering(s)",
    watNone: "💧 No waterings marked this week (tap “💧 I watered today” after you water)",
    rain: "🌧 Rain: {r} mm",
    rainSaved: " — saved about {s} watering(s)",
    rainNone: "🌧 No rain",
    temp: "🌡 {mn}…{mx}°C, hottest day — {day}",
    next: "📅 Next week, water on: {d}",
    nextNone: "📅 No watering needed next week",
    fert: "🌱 Fertilizer time is near: {s} — /ogit",
    trial: "⏳ {n} days left of your free month — /tarif",
    invite: "👥 Invite friends: 15 people = +1 free month — /taklif",
    foot: "Have a good week! Your new plan comes tomorrow at 06:00.",
  },
};
const base = (lang) => (lang === "ru" || lang === "en" ? lang : "uz");
const fill = (s, v) => Object.keys(v).reduce((a, k) => a.split("{" + k + "}").join(v[k]), s);
const dm = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7);

// w = { from, to, fields: [{ label, waterings, rain, saved, tmin, tmax, hotDay, nextDays: [names], fertStage }], trialLeft, showInvite }
// Field labels are placeholders ("\u0000i\u0000") filled in by core.mjs after the Cyrillic step.
export function weeklyText(w, lang) {
  const T = TX[base(lang)], out = [fill(T.head, { d1: dm(w.from), d2: dm(w.to) })];
  for (const f of w.fields) {
    out.push("", "🌱 " + f.label);
    out.push(f.waterings > 0 ? fill(T.wat, { n: f.waterings }) : T.watNone);
    out.push(f.rain >= 0.5 ? fill(T.rain, { r: f.rain.toFixed(1).replace(".", base(lang) === "en" ? "." : ",") }) + (f.saved >= 1 ? fill(T.rainSaved, { s: f.saved }) : "") : T.rainNone);
    if (f.tmax != null) out.push(fill(T.temp, { mn: f.tmin, mx: f.tmax, day: f.hotDay }));
    out.push(f.nextDays.length ? fill(T.next, { d: f.nextDays.join(", ") }) : T.nextNone);
    if (f.fertStage) out.push(fill(T.fert, { s: f.fertStage }));
  }
  out.push("");
  if (w.trialLeft != null && w.trialLeft <= 7) out.push(fill(T.trial, { n: w.trialLeft }));
  if (w.showInvite) out.push(T.invite);
  out.push(T.foot);
  return out.join("\n");
}
