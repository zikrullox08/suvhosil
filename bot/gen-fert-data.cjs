// Generates bot/fert-data.mjs from the website's fertilizer guide (src/site.html), so both always agree.
// Run from the repo root:  node bot/gen-fert-data.cjs src/site.html bot/fert-data.mjs
const fs = require("fs"), vm = require("vm");
const [site, out] = process.argv.slice(2);
const w = fs.readFileSync(site, "utf8");
const grab = (name) => { const s = w.indexOf("var " + name + "={"); if (s < 0) throw new Error(name); let i = w.indexOf("{", s), depth = 0, j = i;
  for (; j < w.length; j++) { if (w[j] === "{") depth++; else if (w[j] === "}") { depth--; if (!depth) break; } } return w.slice(i, j + 1); };
const ctx = {}; vm.createContext(ctx);
const FERT = vm.runInContext("(" + grab("FERT") + ")", ctx), STG = vm.runInContext("(" + grab("STG") + ")", ctx), FTX = vm.runInContext("(" + grab("FTX") + ")", ctx);
const pick = (k) => ({ en: FTX[k].en, ru: FTX[k].ru, uz: FTX[k].uz });
const data = { FERT, STG, PRODUCTS: { amm: pick("amm"), urea: pick("urea"), kcl: pick("kcl"), kso: pick("kso"), manure: pick("manure") } };
fs.writeFileSync(out, "// Generated from src/site.html (fertilizer guide) by gen-fert-data.js — do not edit by hand.\nexport const FERT_DATA = " + JSON.stringify(data, null, 1) + ";\n");
console.log("crops:", Object.keys(FERT).join(","), "stages:", Object.keys(STG).length);
