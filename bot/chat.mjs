// SuvHosil AI agronomist for the website.
// It answers farmers' questions and can operate the site: open a section,
// switch the weather calendar's region/crop, or start a photo check.

import { toCyr, REGIONS, CROPS } from "./core.mjs";

const CHAT_MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const LANGNAME = { en: "English", ru: "Russian", uz: "Uzbek (Latin script)", uzc: "Uzbek (Latin script)" };
const GO = ["weather", "diary", "detector", "pilot", "demo", "bot", "how", "model"];

function systemPrompt(lang, context) {
  return [
    "You are the SuvHosil AI agronomist on the SuvHosil website. SuvHosil helps farmers in Uzbekistan save irrigation water and protect crops.",
    "Website sections you can open for the farmer: weather (7-day forecast and watering calendar), diary (water diary: log watering, monthly and yearly water, electricity and cost), detector (crop disease check from a photo), pilot (free spring 2027 pilot sign-up form), demo (how field sensors will work), bot (open the @suvhosilbot Telegram bot for daily morning advice), how (how the service works), model (pricing model: no hardware to buy, paid per hectare per season).",
    "Regions by number: " + REGIONS.map((r, i) => i + "=" + r.en).join(", ") + ". Crops: " + Object.keys(CROPS).join(", ") + ".",
    "Rules: answer in " + LANGNAME[lang] + ", in short simple sentences a farmer understands, at most 110 words. Be practical and specific to Uzbekistan's climate and crops.",
    "Never give pesticide or fertilizer doses or brand names; say to ask an agronomist and follow the product label. If you are not sure, say so.",
    "When the farmer asks to see, open, check, calculate or do something the site can do, include an action. Otherwise action is null.",
    "Reply with ONLY a JSON object: {\"reply\": string, \"action\": null | {\"go\": one of " + JSON.stringify(GO) + ", \"region\": optional number, \"crop\": optional crop}}.",
    context ? "What the farmer currently sees on the site:\n" + context : "",
  ].join("\n");
}

function parseAnswer(raw, lang) {
  let text = typeof raw === "string" ? raw : JSON.stringify(raw || "");
  let obj = null;
  const s = text.replace(/```(?:json)?/g, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { obj = JSON.parse(s.slice(a, b + 1)); } catch (e) {} }
  let reply = obj && typeof obj.reply === "string" ? obj.reply : text.replace(/\{[\s\S]*\}/, "").trim();
  reply = reply.slice(0, 1200);
  if (lang === "uz" || lang === "uzc") reply = reply.replace(/'/g, "ʻ").replace(/bargʻ/gi, (m) => m.slice(0, 4));
  if (lang === "uzc") reply = toCyr(reply);
  let action = null;
  const act = obj && obj.action;
  if (act && GO.includes(act.go)) {
    action = { go: act.go };
    if (Number.isInteger(act.region) && act.region >= 0 && act.region < REGIONS.length) action.region = act.region;
    if (typeof act.crop === "string" && CROPS[act.crop]) action.crop = act.crop;
  }
  return { reply: reply || "…", action };
}

export async function chat(env, { messages, lang, context }) {
  const history = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 800) }));
  if (!history.length || history[history.length - 1].role !== "user") throw new Error("no question");
  const out = await env.AI.run(CHAT_MODEL, {
    messages: [{ role: "system", content: systemPrompt(lang, (context || "").slice(0, 2500)) }, ...history],
    max_tokens: 500,
    temperature: 0.3,
  });
  const raw = out && (out.response !== undefined ? out.response : (out.choices ? out.choices[0].message.content : out));
  return parseAnswer(raw, lang);
}

/* ---------- the same agronomist inside the Telegram bot (typed or spoken questions) ---------- */
const BOT_ACTIONS = ["watered", "plan", "settings"];

function botPrompt(lang, farm) {
  return [
    "You are the SuvHosil AI agronomist inside the @suvhosilbot Telegram bot. SuvHosil helps farmers in Uzbekistan water by need and protect crops.",
    "The bot sends a 7-day watering plan every morning. The farmer can also send a leaf photo here to check for disease.",
    "This farmer: " + farm,
    "Answer in the language the farmer used (Uzbek, Russian or English). If unclear, answer in " + LANGNAME[lang] + ". Short simple sentences, at most 90 words, practical for Uzbekistan.",
    "Never give pesticide or fertilizer doses or brand names; say to ask an agronomist and follow the product label. If you are not sure, say so.",
    "Never decide yourself whether or how much to water today: the bot's plan does that from the forecast. For watering questions use action \"plan\" and say the plan follows below this message.",
    "If the farmer describes leaf spots, yellowing or pests, suggest sending a clear photo of the leaf here for a disease check.",
    "Actions: \"watered\" ONLY if the farmer clearly says they watered (irrigated) the field today; \"plan\" if they ask for the watering plan, forecast or when to water; \"settings\" if they want to change region, crop or language. Otherwise null.",
    "Reply with ONLY a JSON object: {\"reply\": string, \"action\": null | one of " + JSON.stringify(BOT_ACTIONS) + "}.",
  ].join("\n");
}

// user: the bot's saved settings for this farmer; today: YYYY-MM-DD in Tashkent
export async function botAsk(env, { text, user, today }) {
  const lang = user.lang || "uz";
  const reg = REGIONS[user.region];
  const farm = [
    reg ? "region " + reg.en : "region not set",
    user.crop ? "crop " + user.crop : "crop not set",
    user.lastWatered ? "last watered " + user.lastWatered : "last watering unknown",
    "today " + today,
  ].join(", ") + ".";
  const out = await env.AI.run(CHAT_MODEL, {
    messages: [{ role: "system", content: botPrompt(lang, farm) }, { role: "user", content: String(text).slice(0, 1000) }],
    max_tokens: 450,
    temperature: 0.3,
  });
  const raw = out && (out.response !== undefined ? out.response : (out.choices ? out.choices[0].message.content : out));
  const s = (typeof raw === "string" ? raw : JSON.stringify(raw || "")).replace(/```(?:json)?/g, "");
  let obj = null;
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { obj = JSON.parse(s.slice(a, b + 1)); } catch (e) {} }
  let reply = obj && typeof obj.reply === "string" ? obj.reply : s.replace(/\{[\s\S]*\}/, "").trim();
  reply = reply.slice(0, 1500);
  const latinUz = !/[а-яё]/i.test(reply); // Uzbek replies come in Latin; Russian ones stay as they are
  if ((lang === "uz" || lang === "uzc") && latinUz) reply = reply.replace(/'/g, "ʻ").replace(/bargʻ/gi, (m) => m.slice(0, 4));
  if (lang === "uzc" && latinUz) reply = toCyr(reply);
  const action = obj && BOT_ACTIONS.includes(obj.action) ? obj.action : null;
  return { reply: reply || "…", action };
}
