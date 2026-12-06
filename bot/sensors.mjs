// Field sensors: farmers register a device on the website (signed in), the device sends
// readings with its own key, and the website and the bot read the latest values.
// Tables: devices, readings (see schema-sensors.sql).

import { CROPS, REGIONS, SOIL } from "./core.mjs";


const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const rand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const now = () => Math.floor(Date.now() / 1000);

// Raw capacitive-probe value -> volumetric water content (%), using the device's calibration.
// dry (in air) ≈ 5 %, wet (in water) ≈ 45 %; real soil sits in between.
export function toVwc(raw, dry, wet) {
  if (raw == null || dry === wet) return null;
  const rel = Math.min(1, Math.max(0, (dry - raw) / (dry - wet)));
  return Math.round((5 + rel * 40) * 10) / 10;
}

function clean(v, n) { return typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n) : ""; }

/* ---------- farmer side (needs a session) ---------- */
export async function listDevices(env, owner) {
  const { results: devs } = await env.DB.prepare("SELECT id, name, crop, region, dry, wet, created FROM devices WHERE owner = ? ORDER BY created").bind(owner).all();
  const since = now() - 7 * 86400;
  for (const d of devs) {
    const { results } = await env.DB.prepare(
      "SELECT ts, moisture, temp, battery, rssi FROM readings WHERE device_id = ? AND ts > ? ORDER BY ts").bind(d.id, since).all();
    d.latest = results.length ? results[results.length - 1] : null;
    // at most one point per hour for the chart
    const seen = {}; d.series = [];
    for (const r of results) { const h = Math.floor(r.ts / 3600); if (!seen[h]) { seen[h] = 1; d.series.push([r.ts, r.moisture]); } }
    d.soil = SOIL[d.crop] || SOIL.cotton;
  }
  return devs;
}

export async function createDevice(env, owner, b) {
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE owner = ?").bind(owner).all();
  if (results[0].n >= 10) return { error: "too_many" };
  const id = "sh-" + rand(3), key = rand(16);
  const crop = CROPS[b.crop] ? b.crop : "cotton";
  const region = Number.isInteger(b.region) && b.region >= 0 && b.region < REGIONS.length ? b.region : 0;
  await env.DB.prepare("INSERT INTO devices (id, key_hash, owner, name, crop, region, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, await sha(key), owner, clean(b.name, 60) || "Sensor", crop, region, now()).run();
  return { id, key };  // the key is shown once; only its hash is kept
}

export async function updateDevice(env, owner, id, b) {
  const d = await env.DB.prepare("SELECT * FROM devices WHERE id = ? AND owner = ?").bind(id, owner).first();
  if (!d) return { error: "not_found" };
  const int = (v, def, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : def);
  const name = b.name !== undefined ? clean(b.name, 60) || d.name : d.name;
  const crop = CROPS[b.crop] ? b.crop : d.crop;
  const region = int(b.region, d.region, 0, REGIONS.length - 1);
  const dry = int(b.dry, d.dry, 0, 65535), wet = int(b.wet, d.wet, 0, 65535);
  if (dry === wet) return { error: "bad_calibration" };
  await env.DB.prepare("UPDATE devices SET name = ?, crop = ?, region = ?, dry = ?, wet = ? WHERE id = ?").bind(name, crop, region, dry, wet, id).run();
  return { ok: true };
}

export async function deleteDevice(env, owner, id) {
  const r = await env.DB.prepare("DELETE FROM devices WHERE id = ? AND owner = ?").bind(id, owner).run();
  if (!r.meta.changes) return { error: "not_found" };
  await env.DB.prepare("DELETE FROM readings WHERE device_id = ?").bind(id).run();
  return { ok: true };
}

/* ---------- device side (its own key) ---------- */
// Body: {id, key, raw, temp?, battery?, rssi?}  ->  {ok, moisture, sleep}
export async function acceptReading(env, b) {
  if (!b || typeof b.id !== "string" || typeof b.key !== "string") return { status: 400, body: { error: "bad" } };
  const d = await env.DB.prepare("SELECT id, key_hash, dry, wet FROM devices WHERE id = ?").bind(b.id).first();
  if (!d || d.key_hash !== (await sha(b.key))) return { status: 401, body: { error: "unknown_device" } };
  const last = await env.DB.prepare("SELECT ts FROM readings WHERE device_id = ? ORDER BY ts DESC LIMIT 1").bind(d.id).first();
  if (last && now() - last.ts < 60) return { status: 429, body: { error: "too_often", sleep: 1800 } };
  const num = (v, lo, hi) => { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : null; };
  const raw = num(b.raw, 0, 65535);
  const moisture = raw != null ? toVwc(raw, d.dry, d.wet) : num(b.moisture, 0, 100);
  if (moisture == null) return { status: 400, body: { error: "no_value" } };
  await env.DB.prepare("INSERT INTO readings (device_id, ts, raw, moisture, temp, battery, rssi) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(d.id, now(), raw, moisture, num(b.temp, -40, 80), num(b.battery, 0, 30), num(b.rssi, -200, 0)).run();
  // keep 90 days of readings per device
  await env.DB.prepare("DELETE FROM readings WHERE device_id = ? AND ts < ?").bind(d.id, now() - 90 * 86400).run();
  return { status: 200, body: { ok: true, moisture, sleep: 1800 } };
}

/* ---------- for the bot: the freshest reading of a farmer's sensors ---------- */
export async function latestForOwner(env, owner) {
  const r = await env.DB.prepare(
    "SELECT d.name, d.crop, r.moisture, r.ts FROM devices d JOIN readings r ON r.device_id = d.id WHERE d.owner = ? ORDER BY r.ts DESC LIMIT 1").bind(String(owner)).first();
  if (!r || now() - r.ts > 12 * 3600) return null;  // older than 12 hours: don't trust it
  return { vwc: r.moisture, ageMin: Math.round((now() - r.ts) / 60), name: r.name, crop: r.crop };
}
