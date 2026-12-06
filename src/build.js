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
const page = (kind) =>
  '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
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
  "</head>\n<body>\n" + body + "\n</body>\n</html>\n";
fs.writeFileSync(path.join(outDir, "index.html"), page("demo"));
fs.writeFileSync(path.join(outDir, "app.html"), page("site"));
fs.writeFileSync(path.join(outDir, "demo.html"), '<!doctype html><meta charset="utf-8"><title>SuvHosil</title><meta http-equiv="refresh" content="0; url=./"><a href="./">SuvHosil</a>\n');
console.log("built index.html (demo), app.html (site), demo.html (redirect)");
