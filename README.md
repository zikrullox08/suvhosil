# SuvHosil

*Suv* (water) + *hosil* (harvest): smart irrigation and crop disease detection
for farms in Uzbekistan. The site works in Uzbek (Latin and Cyrillic), Russian and English.

## Pages

- **https://zikrullox08.github.io/suvhosil/** — demo (the entry page): how SuvHosil works, with a simulator. The "Enter the website" button opens the real site.
- **https://zikrullox08.github.io/suvhosil/app.html** — the real website: live weather and watering calendar, water diary, disease detector, AI agronomist, pilot form.

Both pages are built from one source file, `src/site.html`. A line at the top of each
built page (`window.SH_PAGE`) decides which one is shown.

## Phone app

SuvHosil can be installed like an app (no Play Market needed):

- **Android / Chrome / Edge**: open the website and tap **Install app** in the menu
  (or the browser's "Install" / "Add to home screen").
- **iPhone (Safari)**: tap Share, then **Add to Home Screen**.

The installed app opens even with weak or no internet: the pages, the last weather
forecast and the water diary are kept on the phone (`sw.js`, `manifest.webmanifest`, `icon-*.png`).

## How to edit

1. Change `src/site.html` (on github.com: open the file, pencil icon; on a computer press `.` for the full editor).
2. Rebuild the pages: `node src/build.js` (on a computer with Node.js, from this folder).
   This writes `index.html`, `app.html` and `demo.html`.
3. Commit and push. The live site updates by itself within about a minute.

Small text fixes can also be made directly in both `index.html` and `app.html`, but then copy
the same change into `src/site.html`, or the next build will undo it.

## Where things are in src/site.html

- **Page text in English**: the HTML (`data-i18n` attributes).
- **Russian and Uzbek text**: search for `var RU = {` and `var UZ = {`.
  Uzbek Cyrillic is created automatically from the Uzbek Latin text.
- **Colours**: the `:root { ... }` block at the top of the `<style>` section.

## Other folders

- `bot/` — the Telegram bot and website server (Cloudflare Worker): plans, photo checks, AI, sign-in, sensors, admin.
- `firmware/` — the soil-moisture sensor (ESP32) and a sensor simulator.
