// Voice messages: speech → text with Whisper (free on Workers AI).
// Farmers in Uzbekistan speak Uzbek or Russian (sometimes mixed). Whisper's own language
// guess often mistakes Uzbek for Turkish or Azerbaijani, so if it guesses anything other than
// Uzbek/Russian/English we transcribe again as the farmer's chosen language.

const STT = "@cf/openai/whisper-large-v3-turbo";
const OK_LANGS = ["uz", "ru", "en"];
// a hint in the farmer's words helps Whisper spell farming terms
const HINT = {
  uz: "Paxta, bugʻdoy, sabzavot, bogʻ, sugʻorish, suv, barg, kasallik, dala.",
  ru: "Хлопок, пшеница, овощи, сад, полив, вода, лист, болезнь, поле.",
  en: "Cotton, wheat, vegetables, orchard, irrigation, water, leaf, disease, field.",
};

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// bytes: Uint8Array of the audio file (Telegram voice notes are OGG/Opus)
// lang: the farmer's language setting (uz, uzc, ru, en)
export async function transcribe(env, bytes, lang) {
  const audio = toBase64(bytes);
  const want = lang === "ru" ? "ru" : lang === "en" ? "en" : "uz";
  const run = (language) => env.AI.run(STT, Object.assign({ audio, task: "transcribe", vad_filter: true, initial_prompt: HINT[language || want] }, language ? { language } : {}));
  let out = await run(null);
  let heard = out && out.transcription_info && out.transcription_info.language;
  if (!OK_LANGS.includes(heard)) { out = await run(want); heard = want; }
  let text = String((out && out.text) || "").replace(/\s+/g, " ").trim();
  if (Object.values(HINT).some((h) => text === h || h.startsWith(text))) text = ""; // silence: Whisper repeats the hint
  return { text: text.slice(0, 1000), language: heard };
}
