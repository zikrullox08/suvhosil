# SuvHosil soil sensor

A first field sensor: an ESP32 board measures soil moisture every 30 minutes and sends it to
SuvHosil. The website ("My field") shows the reading, and the bot's morning plan uses it.

## Parts (one sensor)

Approximate prices; they vary by shop. Tashkent electronics markets and online shops such as AliExpress sell all of them.

| Part | What it does | Approx. price |
|---|---|---|
| ESP32 DevKit (ESP32-WROOM-32) | the small computer with Wi-Fi | $4–8 |
| Capacitive soil moisture sensor v1.2 or v2.0 | measures soil water (doesn't rust like the cheap fork-shaped ones) | $1–3 |
| DS18B20 waterproof temperature probe + 4.7 kΩ resistor (optional) | soil temperature | $2–4 |
| 18650 Li-ion battery + holder | power | $4–6 |
| TP4056 charging board | charges the battery from the panel | ~$1 |
| 6 V solar panel, 1–2 W | keeps the battery full | $5–10 |
| IP65 plastic box + cable glands | protects the electronics from dust and water | $3–6 |
| 2 × 100 kΩ resistors (optional) | lets the sensor report its battery voltage | — |
| PVC pipe or wooden stake, wire | holds the probe at root depth | — |

**About $20–40 per sensor.**

**No Wi-Fi in the field?** Use a small 4G router or a phone hotspot near the field for the pilot.
For many fields, the next version will use LoRa radio (one gateway covers several km) or a
SIM module (SIM7600) instead of Wi-Fi.

## Wiring

```
Capacitive probe          ESP32
  VCC  ───────────────── GPIO 25   (switched on only while measuring)
  GND  ───────────────── GND
  AOUT ───────────────── GPIO 34

DS18B20 (optional)
  red    ─────────────── 3.3V
  black  ─────────────── GND
  yellow ──────┬──────── GPIO 4
               └─ 4.7 kΩ ─ 3.3V

Battery voltage (optional)
  battery + ── 100 kΩ ──┬── 100 kΩ ── GND
                        └── GPIO 35

Power
  solar panel → TP4056 IN    TP4056 BAT → 18650    TP4056 OUT → ESP32 5V/VIN and GND
```

## Put the program on the board

1. Install **Arduino IDE** (arduino.cc/en/software).
2. In Arduino IDE: **File → Preferences → Additional boards manager URLs**, add
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`.
   Then **Tools → Board → Boards Manager**, search **esp32**, install it.
3. If you use the DS18B20: **Tools → Manage Libraries**, install **OneWire** and **DallasTemperature**.
4. Open `suvhosil_sensor/suvhosil_sensor.ino`.
5. On the website, sign in, open **My field → Add a sensor**, and copy the two lines it shows
   (`DEVICE_ID` and `DEVICE_KEY`) into the program. Fill in your Wi-Fi name and password.
   Set `USE_DS18B20` / `HAS_BATTERY_DIVIDER` to `1` if you connected those parts.
6. Connect the ESP32 by USB, choose **Tools → Board → ESP32 Dev Module** and the right **Port**, press **Upload**.
7. Open **Tools → Serial Monitor** (115200). You should see `HTTP 200` and the moisture value.
   The card on the website updates within a minute.

## Calibrate (5 minutes, once per probe)

1. Hold the probe in **dry air**: note the `raw=` number in the Serial Monitor (often about 3200).
2. Put the probe in a **glass of water** up to the line: note the number again (often about 1300).
3. On the website, open the sensor card → **Settings and calibration**, enter both numbers, save.

## In the field

- Bury the probe at **root depth**: about 30 cm for cotton and orchards, 20 cm for wheat and vegetables.
  Press the soil firmly around it; air gaps give wrong readings.
- Put the electronics box on a stake above the ground, panel facing south, wire in a protective pipe.
- Mark the spot clearly so tractors avoid it.
- One sensor per uniform part of a field; add more where the soil or slope changes.

## How it talks to SuvHosil

The board sends one HTTPS request:

```
POST https://suvhosil-bot.suvhosil.workers.dev/api/sensor
{"id":"sh-xxxxxx","key":"…","raw":2210,"temp":18.4,"battery":3.95,"rssi":-67}
```

The server converts `raw` to soil moisture with the calibration, stores it, and answers
`{"ok":true,"moisture":24.6,"sleep":1800}` — the board then sleeps that many seconds.
