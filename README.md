# SuvHosil

*Suv* (water) + *hosil* (harvest): smart irrigation and crop disease detection
for farms in Uzbekistan. The site works in Uzbek (Latin and Cyrillic), Russian and English.

## How to edit from any device

1. Open this repository on github.com (phone or computer) and sign in.
2. Click `index.html`, then the pencil icon (Edit).
   On a computer you can also press `.` to open the full editor.
3. Make your change and click **Commit changes**.
4. The live site updates by itself within about a minute.

## Where things are in index.html

- **Page text in English**: the HTML near the top of the file.
- **Russian and Uzbek text**: search for `var RU = {` and `var UZ = {`.
  Uzbek Cyrillic is created automatically from the Uzbek Latin text.
- **Colours**: the `:root { ... }` block at the top of the `<style>` section.

## Note on the disease detector

Live photo checks run only in the Claude-hosted version of the page.
On GitHub Pages the detector shows an example result. Real photo checks
here would need a server with an AI model connected.
