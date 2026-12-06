-- Disease watch. Apply with: npx.cmd wrangler@4 d1 execute suvhosil --remote --file schema-outbreaks.sql --yes
-- Every photo check that finds a disease or pest becomes an anonymous case:
-- region, crop group, problem — no names, no photos. "reporter" is a one-way hash,
-- used only so one farmer sending ten photos counts once.
CREATE TABLE IF NOT EXISTS cases (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER NOT NULL,       -- unix seconds
  region     INTEGER NOT NULL,       -- 0..12, same order as REGIONS in core.mjs
  crop       TEXT NOT NULL,          -- cotton | wheat | veg | orchard
  problem    TEXT NOT NULL,          -- key from PROBLEMS in outbreaks.mjs
  confidence TEXT,                   -- medium | high
  source     TEXT,                   -- bot | site
  reporter   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cases_combo ON cases(region, crop, problem, ts);
CREATE INDEX IF NOT EXISTS cases_ts ON cases(ts);

-- One row per outbreak warning sent (at most one per region + crop + problem per week).
CREATE TABLE IF NOT EXISTS alerts (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       INTEGER NOT NULL,
  region   INTEGER NOT NULL,
  crop     TEXT NOT NULL,
  problem  TEXT NOT NULL,
  cases    INTEGER NOT NULL,
  farmers  INTEGER NOT NULL,
  sent     INTEGER NOT NULL DEFAULT 0   -- farmers warned right away by the bot
);
CREATE INDEX IF NOT EXISTS alerts_ts ON alerts(ts);
