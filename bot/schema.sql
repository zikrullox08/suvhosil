-- Sign-in codes for "Kirish" (website sign-in through @suvhosilbot).
-- Apply with: npx.cmd wrangler@4 d1 execute suvhosil --remote --file schema.sql
CREATE TABLE IF NOT EXISTS logins (
  code       TEXT PRIMARY KEY,
  status     TEXT NOT NULL,      -- 'pending' until Start is pressed in the bot, then 'ok'
  uid        TEXT,               -- Telegram user id
  first_name TEXT,
  username   TEXT,
  created    INTEGER NOT NULL    -- unix seconds; codes are valid 15 minutes
);
