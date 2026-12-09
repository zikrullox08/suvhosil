// A farmer's fields. A farmer who set up the bot has at least one field: the "main" field, which is
// the one /start and /settings change. It is also kept in the old top-level places (u.region, u.crop,
// u.lastWatered), so everything written before fields existed keeps working with the main field.
// Extra fields live in u.fields = [{ id, name, region, crop, lastWatered }, …] (main field first).
// Texts are in "uz", "ru" or "en"; core.mjs turns Uzbek into Cyrillic when needed.
import { status } from "./trial.mjs";

// How many fields each plan allows. The free month allows the most, so farmers can try everything.
export const FIELD_LIMITS = { trial: 10, farmer: 3, pro: 10, cluster: 50, ended: 3 };
export function fieldLimit(u, today) {
  const st = status(u, today);
  if (st.state === "paid") return FIELD_LIMITS[u.plan] || FIELD_LIMITS.farmer;
  return st.state === "trial" ? FIELD_LIMITS.trial : FIELD_LIMITS.ended;
}

export function fieldsOf(u) {
  if (Array.isArray(u.fields) && u.fields.length) return u.fields;
  if (u.region === null || u.region === undefined || !u.crop) return [];
  return [{ id: "f1", name: null, region: u.region, crop: u.crop, lastWatered: u.lastWatered || null }];
}
// Saves the list and copies the main field to the old top-level places.
export function saveFields(u, list) {
  u.fields = list;
  if (list.length) { u.region = list[0].region; u.crop = list[0].crop; u.lastWatered = list[0].lastWatered; }
}
// After /start or /settings changed the main field at the top level, copy it into the list.
export function syncMain(u) {
  if (Array.isArray(u.fields) && u.fields.length) Object.assign(u.fields[0], { region: u.region, crop: u.crop, lastWatered: u.lastWatered });
}
// Remembers each watering for the season report (one entry per field per day, the last 600 kept).
export function logWater(u, ids, date) {
  const log = Array.isArray(u.wlog) ? u.wlog.slice() : [];
  for (const f of ids) if (f && !log.some((x) => x.f === f && x.d === date)) log.push({ f, d: date });
  u.wlog = log.slice(-600);
}
export const newFieldId = () => "f" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
// A field size in hectares: a number above 0 and up to 100 000, two decimals; anything else is "not set".
export function cleanHa(v) { const n = parseFloat(String(v == null ? "" : v).replace(",", ".")); return n > 0 && n <= 100000 ? Math.round(n * 100) / 100 : null; }
// Hectares of all fields whose crop maps to this fertilizer crop (0 if none has a size).
export function haForCrop(u, key, map) { return fieldsOf(u).filter((f) => map(f.crop) === key && f.ha > 0).reduce((a, f) => a + f.ha, 0); }
export function cleanName(s) { return String(s || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30); }

const TX = {
  uz: {
    fieldN: "{n}-dala", main: "⭐",
    multiHead: "💧 SuvHosil · {n} ta dala",
    todayW: "Bugun {mx}°/{mn}°, yomgʻir {r} mm",
    multiFoot: "Har bir dala rejasini batafsil koʻrish uchun «📋 Batafsil» ni bosing.",
    btnDetail: "📋 Batafsil", btnFields: "🗂 Dalalar",
    whichDetail: "Qaysi dalaning 7 kunlik rejasini koʻrsatay?",
    whichWatered: "Qaysi dalani sugʻordingiz?", btnAll: "✅ Hammasini",
    wateredF: "Yozib qoʻydim: «{n}» bugun sugʻorildi ✅", wateredAll: "Yozib qoʻydim: barcha dalalar bugun sugʻorildi ✅",
    listHead: "🗂 Dalalaringiz ({n}/{max}):",
    listFoot: "⭐ — asosiy dala (/settings orqali oʻzgaradi).\nDalani bosing: nomini oʻzgartirish yoki oʻchirish.",
    btnAdd: "➕ Dala qoʻshish",
    fieldMenu: "«{n}» · {r} · {c}\nOxirgi sugʻorish: {w}\nMaydon: {a}",
    haUnit: "ga", haNone: "kiritilmagan", btnHaF: "📐 Maydon",
    askHa: "«{n}» dalasi necha gektar? Tugmani bosing yoki raqam yozing (masalan 3,5).",
    haSet: "✅ «{n}»: {h} ga saqlandi. Oʻgʻit maslahati endi shu maydon boʻyicha hisoblanadi.",
    badHa: "Gektarni raqam bilan yozing, masalan: 4 yoki 2,5",
    btnRename: "✏️ Nomini oʻzgartirish", btnDelete: "🗑 Oʻchirish", btnPlanF: "📋 Reja", btnBack: "⬅️ Dalalar",
    newRegion: "➕ Yangi dala. Qaysi viloyatda?", newCrop: "Bu dalada qaysi ekin?", newLast: "Bu dalani oxirgi marta qachon sugʻordingiz?",
    added: "✅ «{n}» qoʻshildi. Endi ertalabki rejada barcha dalalaringiz boʻladi.",
    btnName: "✏️ Nom berish",
    askName: "Dala uchun yangi nom yozing (masalan: Uy oldidagi):",
    renamed: "✅ Nomi oʻzgardi: «{n}»",
    delQ: "«{n}» dalasini oʻchirasizmi? Uning maʼlumotlari yoʻqoladi.",
    btnYesDel: "🗑 Ha, oʻchirish", btnNo: "Yoʻq",
    deleted: "🗑 «{n}» oʻchirildi.",
    lastOne: "Yagona dalani oʻchirib boʻlmaydi. Uni oʻzgartirish uchun: /settings",
    limit: "Tarifingizda {max} tagacha dala. Koʻproq dala uchun «Fermer Pro» (10 ta): /tarif",
    needSetup: "Avval asosiy dalani sozlaymiz: /start",
    never: "—",
  },
  ru: {
    fieldN: "Поле {n}", main: "⭐",
    multiHead: "💧 SuvHosil · полей: {n}",
    todayW: "Сегодня {mx}°/{mn}°, дождь {r} мм",
    multiFoot: "Чтобы увидеть подробный план поля, нажмите «📋 Подробно».",
    btnDetail: "📋 Подробно", btnFields: "🗂 Поля",
    whichDetail: "План на 7 дней для какого поля?",
    whichWatered: "Какое поле вы полили?", btnAll: "✅ Все",
    wateredF: "Записал: «{n}» полито сегодня ✅", wateredAll: "Записал: все поля политы сегодня ✅",
    listHead: "🗂 Ваши поля ({n}/{max}):",
    listFoot: "⭐ — основное поле (меняется через /settings).\nНажмите на поле, чтобы переименовать или удалить.",
    btnAdd: "➕ Добавить поле",
    fieldMenu: "«{n}» · {r} · {c}\nПоследний полив: {w}\nПлощадь: {a}",
    haUnit: "га", haNone: "не указана", btnHaF: "📐 Площадь",
    askHa: "Сколько гектаров поле «{n}»? Нажмите кнопку или напишите число (например 3,5).",
    haSet: "✅ «{n}»: {h} га сохранено. Советы по удобрениям теперь считаются на эту площадь.",
    badHa: "Напишите площадь числом, например: 4 или 2,5",
    btnRename: "✏️ Переименовать", btnDelete: "🗑 Удалить", btnPlanF: "📋 План", btnBack: "⬅️ Поля",
    newRegion: "➕ Новое поле. В какой области?", newCrop: "Какая культура на этом поле?", newLast: "Когда вы последний раз поливали это поле?",
    added: "✅ «{n}» добавлено. Теперь в утреннем плане будут все ваши поля.",
    btnName: "✏️ Дать название",
    askName: "Напишите новое название поля (например: У дома):",
    renamed: "✅ Название изменено: «{n}»",
    delQ: "Удалить поле «{n}»? Его данные пропадут.",
    btnYesDel: "🗑 Да, удалить", btnNo: "Нет",
    deleted: "🗑 «{n}» удалено.",
    lastOne: "Единственное поле нельзя удалить. Изменить его: /settings",
    limit: "Ваш тариф позволяет до {max} полей. Больше полей — в «Фермер Про» (10): /tarif",
    needSetup: "Сначала настроим основное поле: /start",
    never: "—",
  },
  en: {
    fieldN: "Field {n}", main: "⭐",
    multiHead: "💧 SuvHosil · {n} fields",
    todayW: "Today {mx}°/{mn}°, rain {r} mm",
    multiFoot: "Tap “📋 Details” to see the full plan of a field.",
    btnDetail: "📋 Details", btnFields: "🗂 Fields",
    whichDetail: "Which field's 7-day plan should I show?",
    whichWatered: "Which field did you water?", btnAll: "✅ All of them",
    wateredF: "Noted: “{n}” watered today ✅", wateredAll: "Noted: all fields watered today ✅",
    listHead: "🗂 Your fields ({n}/{max}):",
    listFoot: "⭐ — main field (changed with /settings).\nTap a field to rename or delete it.",
    btnAdd: "➕ Add a field",
    fieldMenu: "“{n}” · {r} · {c}\nLast watered: {w}\nArea: {a}",
    haUnit: "ha", haNone: "not set", btnHaF: "📐 Area",
    askHa: "How many hectares is “{n}”? Tap a button or type a number (for example 3.5).",
    haSet: "✅ “{n}”: {h} ha saved. Fertilizer advice now uses this area.",
    badHa: "Please type the area as a number, for example: 4 or 2.5",
    btnRename: "✏️ Rename", btnDelete: "🗑 Delete", btnPlanF: "📋 Plan", btnBack: "⬅️ Fields",
    newRegion: "➕ New field. Which region is it in?", newCrop: "Which crop is in this field?", newLast: "When did you last water this field?",
    added: "✅ “{n}” added. Your morning plan now covers all your fields.",
    btnName: "✏️ Give it a name",
    askName: "Type a new name for the field (for example: By the house):",
    renamed: "✅ Renamed: “{n}”",
    delQ: "Delete the field “{n}”? Its data will be lost.",
    btnYesDel: "🗑 Yes, delete", btnNo: "No",
    deleted: "🗑 “{n}” deleted.",
    lastOne: "You can't delete your only field. To change it: /settings",
    limit: "Your plan allows up to {max} fields. For more, “Farmer Pro” (10): /tarif",
    needSetup: "Let's set up your main field first: /start",
    never: "—",
  },
};
const base = (lang) => (lang === "ru" || lang === "en" ? lang : "uz");
export const fieldText = (lang, k) => TX[base(lang)][k];
export const fill = (s, v) => Object.keys(v).reduce((a, k) => a.split("{" + k + "}").join(v[k]), s);
export function fieldName(f, i, lang) { return f.name || fill(fieldText(lang, "fieldN"), { n: i + 1 }); }
