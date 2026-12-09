// Builds the public pages from one source file (src/site.html).
// Run from the repo folder:   node src/build.js
//   index.html  demo — the entry page people see first
//   app.html    the real website
//   demo.html   old demo link, now points to the entry page
// Edit src/site.html, run the build, then commit and push — GitHub Pages publishes it.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const src = process.argv[2] || path.join(__dirname, "site.html");
const outDir = process.argv[3] || root;
const body = fs.readFileSync(src, "utf8");
// The public address. When the domain suvhosil.uz is connected, change it here and rebuild.
const SITE_URL = "https://zikrullox08.github.io/suvhosil/";
const META = {
  site: { file: "app.html", title: "SuvHosil — aqlli sugʻorish, kasallik va oʻgʻit maslahati",
    desc: "Har tong Telegram’da 7 kunlik sugʻorish rejasi, kasal barg tashxisi, oʻgʻit rejasi va suv kundaligi. 30 kun bepul. Ежедневный план полива, диагностика болезней и удобрения для фермеров Узбекистана." },
  demo: { file: "", title: "SuvHosil — odatga emas, ehtiyojga qarab sugʻoring",
    desc: "Oʻzbekiston fermerlari uchun aqlli sugʻorish: tuproq sensorlari, ob-havo va ekin ehtiyoji asosida har tonggi reja. Умный полив для фермеров Узбекистана." },
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
// Link previews (Telegram, Facebook, WhatsApp) and search engines read these.
const metaTags = (kind) => {
  const m = META[kind], url = SITE_URL + m.file;
  return [
    '<meta name="description" content="' + esc(m.desc) + '">',
    '<link rel="canonical" href="' + url + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="SuvHosil">',
    '<meta property="og:title" content="' + esc(m.title) + '">',
    '<meta property="og:description" content="' + esc(m.desc) + '">',
    '<meta property="og:url" content="' + url + '">',
    '<meta property="og:image" content="' + SITE_URL + 'og-image.png">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="SuvHosil — odatga emas, ehtiyojga qarab sugʻoring">',
    '<meta property="og:locale" content="uz_UZ">',
    '<meta property="og:locale:alternate" content="ru_RU">',
    '<meta property="og:locale:alternate" content="en_US">',
    '<meta name="twitter:card" content="summary_large_image">',
  ].join("\n") + "\n";
};
const page = (kind) =>
  '<!doctype html>\n<html lang="uz">\n<head>\n<meta charset="utf-8">\n' + metaTags(kind) +
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n' +
  '<link rel="icon" href="favicon.svg" type="image/svg+xml">\n' +
  '<link rel="manifest" href="manifest.webmanifest">\n' +
  '<meta name="theme-color" content="#0E3A2B">\n' +
  '<link rel="apple-touch-icon" href="icon-180.png">\n' +
  '<meta name="apple-mobile-web-app-capable" content="yes">\n' +
  '<meta name="mobile-web-app-capable" content="yes">\n' +
  '<meta name="apple-mobile-web-app-title" content="SuvHosil">\n' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n' +
  '<script>window.SH_PAGE="' + kind + '";' +
  'if("serviceWorker" in navigator&&/^https?:$/.test(location.protocol))addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){});});' +
  "</script>\n" +
  "</head>\n<body>\n" + body.replace("<title>SuvHosil</title>", "<title>" + esc(META[kind].title) + "</title>") + "\n</body>\n</html>\n";
fs.writeFileSync(path.join(outDir, "index.html"), page("demo"));
fs.writeFileSync(path.join(outDir, "app.html"), page("site"));
fs.writeFileSync(path.join(outDir, "demo.html"), '<!doctype html><meta charset="utf-8"><title>SuvHosil</title><meta http-equiv="refresh" content="0; url=./"><a href="./">SuvHosil</a>\n');
// for search engines
fs.writeFileSync(path.join(outDir, "robots.txt"), "User-agent: *\nAllow: /\nSitemap: " + SITE_URL + "sitemap.xml\n");
fs.writeFileSync(path.join(outDir, "sitemap.xml"), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  ["", "app.html", "privacy.html"].map((p) => "  <url><loc>" + SITE_URL + p + "</loc></url>").join("\n") + "\n</urlset>\n");
console.log("built index.html (demo), app.html (site), demo.html (redirect), robots.txt, sitemap.xml");
