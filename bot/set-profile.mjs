// Sets the bot's public profile texts in Telegram: the short description (shown in link previews and
// the bot's profile) and the description (shown in an empty chat before the farmer presses Start).
// Run from bot/:  node set-profile.mjs     (reads the token from bot/.env; prints nothing secret)
import fs from "node:fs";
const token = (fs.readFileSync(new URL("./.env", import.meta.url), "utf8").match(/^BOT_TOKEN=(.+)$/m) || [])[1].trim();
const TEXT = {
  uz: {
    short: "Har tong 7 kunlik sugʻorish rejasi, kasal barg tashxisi va oʻgʻit maslahati. 30 kun bepul.",
    long: "Assalomu alaykum! SuvHosil — fermerlar uchun aqlli yordamchi:\n\n💧 har tong 06:00 da 7 kunlik sugʻorish rejasi\n🍃 barg suratidan kasallik tashxisi\n🌱 ekiningiz uchun oʻgʻit rejasi: nima, necha qop, qachon\n🎙 ovozli savollarga AI agronom javobi\n🗂 bir nechta dala\n\nBirinchi 30 kun bepul. Boshlash uchun «Start» ni bosing.",
  },
  ru: {
    short: "Каждое утро план полива на 7 дней, диагностика болезней по фото и удобрения. 30 дней бесплатно.",
    long: "Здравствуйте! SuvHosil — умный помощник фермера:\n\n💧 каждое утро в 06:00 план полива на 7 дней\n🍃 диагностика болезней по фото листа\n🌱 план удобрений: что, сколько мешков, когда\n🎙 ИИ-агроном отвечает и на голосовые\n🗂 несколько полей\n\nПервые 30 дней бесплатно. Нажмите «Старт».",
  },
  en: {
    short: "A 7-day watering plan every morning, leaf disease checks and fertilizer advice. 30 days free.",
    long: "Hello! SuvHosil is a smart helper for farmers:\n\n💧 a 7-day watering plan every morning at 06:00\n🍃 disease check from a leaf photo\n🌱 fertilizer plan: what, how many bags, when\n🎙 an AI agronomist that also answers voice messages\n🗂 several fields\n\nThe first 30 days are free. Press Start to begin.",
  },
};
async function call(method, params) {
  const r = await fetch("https://api.telegram.org/bot" + token + "/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) });
  const j = await r.json(); if (!j.ok) throw new Error(method + ": " + j.description); return j.result;
}
for (const lang of ["uz", "ru", "en"]) {
  const lc = lang === "en" ? {} : { language_code: lang };
  await call("setMyShortDescription", Object.assign({ short_description: TEXT[lang].short }, lc));
  await call("setMyDescription", Object.assign({ description: TEXT[lang].long }, lc));
  const got = await call("getMyShortDescription", lc);
  console.log(lang + ": " + got.short_description);
}
