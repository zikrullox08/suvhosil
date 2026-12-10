// "Invite a neighbour": every farmer has a personal link t.me/suvhosilbot?start=ref_<their id>.
// Any new person who opens the bot with someone's link counts for them right away (each person once;
// someone who already used the bot, or the inviter themselves, does not count).
// Every 15 neighbours who count give the inviter +1 free month. The neighbour gets the usual 30 days.
// Texts are in "uz", "ru" or "en"; core.mjs turns Uzbek into Cyrillic when needed.
import { addDays, status } from "./trial.mjs";

export const REF_GOAL = 15;       // neighbours per bonus month
const BOT = "suvhosilbot";

export const inviteLink = (chat) => "https://t.me/" + BOT + "?start=ref_" + chat;
export function shareUrl(chat, lang) {
  const msg = { uz: "SuvHosil bot har tong dalangizni qachon sugʻorishni aytadi. 30 kun bepul:", ru: "Бот SuvHosil каждое утро подсказывает, когда поливать поле. 30 дней бесплатно:", en: "The SuvHosil bot tells you every morning when to water your field. 30 days free:" }[base(lang)];
  return "https://t.me/share/url?url=" + encodeURIComponent(inviteLink(chat)) + "&text=" + encodeURIComponent(msg);
}
const base = (lang) => (lang === "ru" || lang === "en" ? lang : "uz");
const fill = (s, v) => Object.keys(v).reduce((a, k) => a.split("{" + k + "}").join(v[k]), s);

const TX = {
  uz: {
    head: "👥 Qoʻshnilarni taklif qiling",
    how: "Har 15 ta yangi odam uchun sizga +1 oy bepul. Havolangiz orqali botni ochgan har bir yangi odam darhol hisoblanadi.",
    link: "Sizning havolangiz:",
    prog: "Hisoblandi: {n} ta · keyingi sovgʻagacha: {left} ta",
    earned: "Shu paytgacha olgan sovgʻangiz: +{m} oy",
    btn: "📤 Havolani yuborish",
    counted: "👥 Qoʻshningiz qoʻshildi! Hisob: {n} ta. Yana {left} ta — va sizga +1 oy bepul. Taklif: /taklif",
    bonus: "🎉 15 ta qoʻshni qoʻshildi! Sizga +1 oy bepul berildi ({d} gacha). Rahmat! Taklifni davom ettirish: /taklif",
  },
  ru: {
    head: "👥 Пригласите соседей",
    how: "За каждых 15 новых людей — вам +1 месяц бесплатно. Каждый новый человек, открывший бота по вашей ссылке, засчитывается сразу.",
    link: "Ваша ссылка:",
    prog: "Засчитано: {n} · до следующего подарка: {left}",
    earned: "Вы уже получили: +{m} мес.",
    btn: "📤 Отправить ссылку",
    counted: "👥 Ваш сосед присоединился! Засчитано: {n}. Ещё {left} — и вам +1 месяц бесплатно. Пригласить: /taklif",
    bonus: "🎉 15 соседей присоединились! Вам добавлен +1 месяц бесплатно (до {d}). Спасибо! Приглашать дальше: /taklif",
  },
  en: {
    head: "👥 Invite your neighbours",
    how: "For every 15 new people you get +1 free month. Every new person who opens the bot with your link counts right away.",
    link: "Your link:",
    prog: "Counted: {n} · until the next gift: {left}",
    earned: "Gifts so far: +{m} month(s)",
    btn: "📤 Send the link",
    counted: "👥 Your neighbour joined! Counted: {n}. {left} more — and you get +1 free month. Invite: /taklif",
    bonus: "🎉 15 neighbours joined! You got +1 free month (until {d}). Thank you! Keep inviting: /taklif",
  },
};
export const referText = (lang, k) => TX[base(lang)][k];
const dmy = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4);
const left = (n) => REF_GOAL - (n % REF_GOAL);

export function inviteMessage(u, chat, lang) {
  const n = u.refCount || 0, T = TX[base(lang)];
  return [T.head, "", T.how, "", T.link, "{link}", "", fill(T.prog, { n, left: left(n) }), ...(u.refMonths ? [fill(T.earned, { m: u.refMonths })] : [])].join("\n");
}

// Adds one counted neighbour to the inviter. Returns the message to send them.
export function creditInviter(inv, today) {
  inv.refCount = (inv.refCount || 0) + 1;
  const lang = inv.lang;
  if (inv.refCount % REF_GOAL !== 0) return fill(referText(lang, "counted"), { n: inv.refCount, left: left(inv.refCount) });
  // +1 month: longer paid time, a longer free month, or a fresh free month if it had already ended
  const st = status(inv, today);
  let until;
  if (st.state === "paid") { inv.paidUntil = addDays(inv.paidUntil, 30); until = inv.paidUntil; }
  else if (st.state === "trial") { inv.trialBonus = (inv.trialBonus || 0) + 30; until = addDays(st.until, 30); }
  else { inv.trialStart = today; inv.trialBonus = 0; until = addDays(today, 30); }
  inv.refMonths = (inv.refMonths || 0) + 1;
  return fill(referText(lang, "bonus"), { d: dmy(until) });
}
