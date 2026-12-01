// SuvHosil bot on Cloudflare Workers (runs 24/7 for free).
// Telegram sends each message to this worker (webhook). A timer (cron in
// wrangler.toml) sends the daily watering plans around 06:00 Tashkent time.
// Secrets set with `wrangler secret put`: BOT_TOKEN, WEBHOOK_SECRET.
// Storage: the USERS KV namespace, one key per chat ("u:<chat id>").

import { createBot } from "./core.mjs";

function kvStore(kv) {
  return {
    async get(id) { return kv.get("u:" + id, "json"); },
    async put(id, u) { await kv.put("u:" + id, JSON.stringify(u)); },
    async all() {
      const out = [];
      let cursor;
      do {
        const page = await kv.list({ prefix: "u:", cursor });
        for (const k of page.keys) {
          const u = await kv.get(k.name, "json");
          if (u) out.push([k.name.slice(2), u]);
        }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return out;
    },
  };
}

export default {
  async fetch(request, env) {
    const bot = createBot({ token: env.BOT_TOKEN, store: kvStore(env.USERS) });
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/telegram") {
      // Only accept requests that carry the secret we gave Telegram.
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const update = await request.json().catch(() => null);
      if (update) {
        try { await bot.handleUpdate(update); }
        catch (e) { console.error("update failed:", e.message); }
      }
      return new Response("ok");
    }

    return new Response("SuvHosil bot is running.", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },

  // Runs every 10 minutes from 06:00 to 06:50 Tashkent time; each run sends
  // up to 30 plans, so farmers who weren't reached yet get theirs in the next run.
  async scheduled(event, env, ctx) {
    const bot = createBot({ token: env.BOT_TOKEN, store: kvStore(env.USERS) });
    ctx.waitUntil(bot.dailySend(30).then((n) => console.log("daily plans sent:", n)));
  },
};
