-- Field sensors. Apply with: npx.cmd wrangler@4 d1 execute suvhosil --remote --file schema-sensors.sql --yes
CREATE TABLE IF NOT EXISTS devices (
  id       TEXT PRIMARY KEY,        -- e.g. sh-3fa9c1, printed on the box and typed into the firmware
  key_hash TEXT NOT NULL,           -- SHA-256 of the device key (the key itself is shown once)
  owner    TEXT NOT NULL,           -- farmer: Telegram id, or "g:<id>" for Google accounts
  name     TEXT,                    -- "Field 1, north corner"
  crop     TEXT NOT NULL DEFAULT 'cotton',
  region   INTEGER NOT NULL DEFAULT 0,
  dry      INTEGER NOT NULL DEFAULT 3200,   -- raw sensor value in dry air (calibration)
  wet      INTEGER NOT NULL DEFAULT 1300,   -- raw sensor value in water (calibration)
  created  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_owner ON devices(owner);

CREATE TABLE IF NOT EXISTS readings (
  device_id TEXT NOT NULL,
  ts        INTEGER NOT NULL,       -- unix seconds
  raw       INTEGER,                -- raw value from the probe
  moisture  REAL,                   -- volumetric water content, % (after calibration)
  temp      REAL,                   -- soil temperature, °C (optional probe)
  battery   REAL,                   -- volts
  rssi      INTEGER                 -- signal strength, dBm
);
CREATE INDEX IF NOT EXISTS readings_dev_ts ON readings(device_id, ts);
