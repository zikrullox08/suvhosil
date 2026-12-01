// Puts the SuvHosil bot on Cloudflare Workers and points Telegram at it.
// Safe to run again: it reuses the storage and updates the code and secrets.
// Needs: `npx.cmd wrangler@4 login` done once, and bot/.env with BOT_TOKEN.
// Run:  node deploy.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createBot } from "./core.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
process.chdir(DIR);
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

function wrangler(args, input) {
  const r = spawnSync(NPX, ["--yes", "wrangler@4", ...args], { input, encoding: "utf8", shell: process.platform === "win32" });
  const out = (r.stdout || "") + (r.stderr || "");
  return { ok: r.status === 0, out };
}
const step = (s) => console.log("\n== " + s + " ==");

// 1. Bot token from .env (never printed)
const envText = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
const token = (envText.match(/^BOT_TOKEN=(.+)$/m) || [])[1]?.trim();
if (!token) throw new Error("bot/.env has no BOT_TOKEN. Run 'node local.mjs' once to save it.");

// 2. Storage for farmer settings
step("Storage");
const findNs = () => {
  const r = wrangler(["kv", "namespace", "list"]);
  const json = r.out.slice(r.out.indexOf("["), r.out.lastIndexOf("]") + 1);
  try { return JSON.parse(json).find((n) => n.title === "suvhosil-users"); } catch (e) { console.log(r.out); return null; }
};
let ns = findNs();
if (!ns) { console.log(wrangler(["kv", "namespace", "create", "suvhosil-users"]).out); ns = findNs(); }
if (!ns) throw new Error("Could not create the storage. See the messages above.");
fs.writeFileSync("wrangler.toml", fs.readFileSync("wrangler.toml", "utf8").replace(/id = "[^"]*"/, 'id = "' + ns.id + '"'));
console.log("Storage ready.");

// 3. Upload the bot
step("Upload");
const dep = wrangler(["deploy"]);
console.log(dep.out);
const url = (dep.out.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/) || [])[0];
if (!dep.ok || !url) throw new Error("Upload didn't finish. See the messages above.");
fs.writeFileSync("worker-url.txt", url + "\n");

// 4. Secrets: the bot token and a random key that only Telegram will know
step("Secrets");
const secret = crypto.randomBytes(24).toString("hex");
for (const [name, value] of [["BOT_TOKEN", token], ["WEBHOOK_SECRET", secret]]) {
  const r = wrangler(["secret", "put", name], value);
  if (!r.ok) { console.log(r.out); throw new Error("Couldn't save the secret " + name); }
  console.log("Saved " + name + ".");
}

// 5. Copy farmers already saved by the local bot into Cloudflare storage
if (fs.existsSync("data.json")) {
  step("Copying saved farmers");
  const db = JSON.parse(fs.readFileSync("data.json", "utf8"));
  for (const [id, u] of Object.entries(db.users || {})) {
    const tmp = path.join(os.tmpdir(), "suvhosil-u-" + id + ".json");
    fs.writeFileSync(tmp, JSON.stringify(u));
    const r = wrangler(["kv", "key", "put", "u:" + id, "--path", tmp, "--namespace-id", ns.id, "--remote"]);
    fs.unlinkSync(tmp);
    console.log(r.ok ? "Copied farmer " + id + "." : r.out);
  }
}

// 6. Tell Telegram to send messages to Cloudflare
step("Connecting Telegram");
const bot = createBot({ token, store: null });
await bot.api("setWebhook", { url: url + "/telegram", secret_token: secret, allowed_updates: ["message", "callback_query"] });
await bot.setCommands();
const info = await bot.api("getWebhookInfo");
console.log("Telegram now sends messages to: " + info.url);
console.log("\nDONE. The SuvHosil bot runs on Cloudflare 24/7: " + url);
