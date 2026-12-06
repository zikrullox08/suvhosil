// "Kirish": farmers sign in to the website with Telegram (the same account as @suvhosilbot).
// The Telegram Login Widget sends signed user data; we check the signature with the bot
// token, then hand out our own session token (valid 30 days).
// Data per farmer in KV:  "u:<id>" bot settings (shared with the bot),  "d:<id>" water diary.

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const b64u = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

async function hmac(keyBytes, data) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", key, enc.encode(data));
}
function same(a, b) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

// https://core.telegram.org/widgets/login#checking-authorization
export async function checkTelegram(data, botToken) {
  if (!data || typeof data.hash !== "string" || !data.id || !data.auth_date) return null;
  const fields = Object.keys(data).filter((k) => k !== "hash" && data[k] != null).sort().map((k) => k + "=" + data[k]).join("\n");
  const secret = await crypto.subtle.digest("SHA-256", enc.encode(botToken));
  const sig = hex(await hmac(secret, fields));
  if (!same(sig, data.hash.toLowerCase())) return null;
  if (Date.now() / 1000 - Number(data.auth_date) > 86400) return null; // older than a day
  return { id: String(data.id), first_name: String(data.first_name || "").slice(0, 60), username: String(data.username || "").slice(0, 40), photo_url: /^https:\/\//.test(data.photo_url || "") ? data.photo_url : "" };
}

export async function makeSession(user, secret) {
  const body = b64u(JSON.stringify({ id: user.id, n: user.first_name, a: user.admin ? 1 : 0, exp: Math.floor(Date.now() / 1000) + 30 * 86400 }));
  return body + "." + hex(await hmac(enc.encode(secret), body));
}

export async function readSession(request, secret) {
  const h = request.headers.get("Authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [body, sig] = tok.split(".");
  if (!body || !sig) return null;
  if (!same(hex(await hmac(enc.encode(secret), body)), sig)) return null;
  try { const p = JSON.parse(unb64u(body)); return p.exp > Date.now() / 1000 ? p : null; } catch (e) { return null; }
}
