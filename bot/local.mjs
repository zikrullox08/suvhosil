// SuvHosil bot, local version: runs on this computer while the window is open.
// Useful for testing. The live bot runs on Cloudflare (worker.mjs); only one of
// the two can be connected to Telegram at a time.
// Run:  node local.mjs

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { createBot, tashkentHour } from "./core.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(DIR, ".env");
const DATA_FILE = path.join(DIR, "data.json");
const SEND_HOUR = 6;

function readToken() {
  if (process.env.BOT_TOKEN) return process.env.BOT_TOKEN.trim();
  try { const m = fs.readFileSync(ENV_FILE, "utf8").match(/^BOT_TOKEN=(.+)$/m); if (m) return m[1].trim(); } catch (e) {}
  return null;
}
function askToken() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question("Paste the bot token from @BotFather and press Enter: ", (tk) => {
      rl.close(); tk = (tk || "").trim();
      fs.writeFileSync(ENV_FILE, "BOT_TOKEN=" + tk + "\n");
      console.log("Saved to bot/.env (this file stays on this computer only).");
      resolve(tk);
    });
  });
}

let db = { offset: 0, users: {} };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch (e) {}
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
const store = {
  async get(id) { return db.users[id] || null; },
  async put(id, u) { db.users[id] = u; save(); },
  async all() { return Object.entries(db.users); },
};

const token = readToken() || (await askToken());
const bot = createBot({ token, store });
await bot.api("deleteWebhook", {}); // make sure Telegram sends updates here, not to Cloudflare
const me = await bot.api("getMe");
console.log("SuvHosil bot is running locally as @" + me.username + ". Press Ctrl+C to stop.");
await bot.setCommands();

setInterval(() => { if (tashkentHour() >= SEND_HOUR) bot.dailySend().catch((e) => console.error("daily:", e.message)); }, 60 * 1000);

for (;;) {
  try {
    const ups = await bot.api("getUpdates", { offset: db.offset, timeout: 30, allowed_updates: ["message", "callback_query"] });
    for (const up of ups) {
      db.offset = up.update_id + 1; save();
      try { await bot.handleUpdate(up); } catch (e) { console.error("update failed:", e.message); }
    }
  } catch (e) {
    console.error("polling:", e.message);
    if (/Unauthorized|Not Found/.test(e.message)) { console.error("The bot token is wrong. Delete bot/.env and start again."); process.exit(1); }
    await new Promise((r) => setTimeout(r, 5000));
  }
}
