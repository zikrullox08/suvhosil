/*
  SuvHosil soil sensor — ESP32 + capacitive soil-moisture probe (+ optional DS18B20).

  Every 30 minutes it wakes up, measures the soil, sends one reading to SuvHosil
  over Wi-Fi, and goes back to deep sleep (a few µA), so it can run on a battery
  with a small solar panel.

  Before uploading, fill in the five settings below:
    - WIFI_NAME / WIFI_PASSWORD: a Wi-Fi network that reaches the field
      (a phone hotspot or a 4G router works).
    - DEVICE_ID / DEVICE_KEY: from the website, "My field" → "Add a sensor".

  Wiring (see README.md):
    probe VCC  → GPIO 25   (powered only while measuring, saves battery)
    probe GND  → GND
    probe AOUT → GPIO 34   (analog input)
    DS18B20 data → GPIO 4 with a 4.7 kΩ resistor to 3.3 V (optional)
    battery +  → 100 kΩ → GPIO 35 → 100 kΩ → GND (voltage divider, optional)
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>

// ---------- settings ----------
const char* WIFI_NAME     = "your-wifi-name";
const char* WIFI_PASSWORD = "your-wifi-password";
const char* DEVICE_ID     = "sh-xxxxxx";
const char* DEVICE_KEY    = "paste-the-32-character-key-here";
const char* SERVER_URL    = "https://suvhosil-bot.suvhosil.workers.dev/api/sensor";

#define USE_DS18B20   0        // 1 if a DS18B20 soil-temperature probe is connected
#define HAS_BATTERY_DIVIDER 0  // 1 if the battery voltage divider is wired to GPIO 35

const int PROBE_POWER_PIN = 25;
const int PROBE_SIGNAL_PIN = 34;
const int TEMP_PIN = 4;
const int BATTERY_PIN = 35;
uint64_t SLEEP_SECONDS = 1800;   // the server may ask for a different interval

#if USE_DS18B20
  #include <OneWire.h>
  #include <DallasTemperature.h>
  OneWire oneWire(TEMP_PIN);
  DallasTemperature tempSensor(&oneWire);
#endif

// Average of several readings: the raw value goes DOWN as the soil gets wetter.
int readProbe() {
  pinMode(PROBE_POWER_PIN, OUTPUT);
  digitalWrite(PROBE_POWER_PIN, HIGH);
  delay(500);                         // let the probe settle
  long sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogRead(PROBE_SIGNAL_PIN); delay(20); }
  digitalWrite(PROBE_POWER_PIN, LOW);
  return (int)(sum / 16);
}

float readTemperature() {
#if USE_DS18B20
  tempSensor.begin();
  tempSensor.requestTemperatures();
  float t = tempSensor.getTempCByIndex(0);
  if (t > -50 && t < 85) return t;
#endif
  return NAN;
}

float readBattery() {
#if HAS_BATTERY_DIVIDER
  long mv = 0;
  for (int i = 0; i < 8; i++) mv += analogReadMilliVolts(BATTERY_PIN);
  return (mv / 8.0) * 2.0 / 1000.0;   // the divider halves the voltage
#else
  return NAN;
#endif
}

bool connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(500);   // up to 20 s
  return WiFi.status() == WL_CONNECTED;
}

void sendReading(int raw, float temp, float battery) {
  String body = String("{\"id\":\"") + DEVICE_ID + "\",\"key\":\"" + DEVICE_KEY + "\",\"raw\":" + raw;
  if (!isnan(temp))    body += ",\"temp\":" + String(temp, 1);
  if (!isnan(battery)) body += ",\"battery\":" + String(battery, 2);
  body += ",\"rssi\":" + String(WiFi.RSSI()) + "}";

  WiFiClientSecure client;
  client.setInsecure();   // encrypted, but the server certificate isn't checked (simple first version)
  HTTPClient http;
  http.begin(client, SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  String reply = http.getString();
  Serial.printf("raw=%d  HTTP %d  %s\n", raw, code, reply.c_str());

  // the server answers {"ok":true,"moisture":24.6,"sleep":1800}
  int i = reply.indexOf("\"sleep\":");
  if (i >= 0) {
    long s = reply.substring(i + 8).toInt();
    if (s >= 300 && s <= 21600) SLEEP_SECONDS = s;
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(200);
  analogReadResolution(12);
  analogSetPinAttenuation(PROBE_SIGNAL_PIN, ADC_11db);

  int raw = readProbe();
  float temp = readTemperature();
  float battery = readBattery();
  Serial.printf("SuvHosil sensor %s: raw=%d\n", DEVICE_ID, raw);   // use this for calibration

  if (connectWifi()) sendReading(raw, temp, battery);
  else Serial.println("No Wi-Fi, will try again next time");

  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  esp_sleep_enable_timer_wakeup(SLEEP_SECONDS * 1000000ULL);
  esp_deep_sleep_start();
}

void loop() {}   // never reached: the board restarts from setup() after each sleep
