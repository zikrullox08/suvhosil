// A pretend sensor for testing without hardware: sends a reading every few minutes,
// slowly drying out like real soil. Uses the ID and key from "My field → Add a sensor".
// Run:  node sensor-sim.mjs sh-xxxxxx <key> [minutes between readings, default 5]

const [id, key, everyMin = "5"] = process.argv.slice(2);
if (!id || !key) { console.log("Usage: node sensor-sim.mjs <DEVICE_ID> <DEVICE_KEY> [minutes]"); process.exit(1); }
const URL = "https://suvhosil-bot.suvhosil.workers.dev/api/sensor";
let raw = 1700; // fairly wet; the value rises as the soil dries

async function send() {
  raw = Math.min(3100, raw + 15 + Math.round(Math.random() * 20));
  const body = { id, key, raw, temp: Math.round((15 + Math.random() * 6) * 10) / 10, battery: 3.9, rssi: -70 };
  try {
    const r = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    console.log(new Date().toLocaleTimeString(), "raw", raw, "→", r.status, await r.text());
  } catch (e) { console.log("send failed:", e.message); }
}
send();
setInterval(send, Math.max(1, Number(everyMin)) * 60 * 1000);
