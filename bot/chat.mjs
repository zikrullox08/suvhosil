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
