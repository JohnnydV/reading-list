// Builds the single-file Reading List app from app/ (no dependencies).
//   {{include path}}            → the file's contents (one trailing newline dropped)
//   {{include path if FLAG}}    → the same, only when FLAG is on for that target; otherwise nothing
// Targets:
//   dist/Reading List.html  the app (Mac app and browsers), no demo library
//   dist/web/index.html     the app for hosting (GitHub Pages): starts with the demo library; an imported one takes its place
//   dist/web/demo.html      the app with the built-in demo library
//   dist/web/sw.js          copied from app/web/sw.js
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(ROOT, "app");

export const TARGETS = {
  app:  { out: "dist/Reading List.html", flags: [] },
  web:  { out: "dist/web/index.html",    flags: ["demo"] },   // the site opens with the demo until a library is imported
  demo: { out: "dist/web/demo.html",     flags: ["demo"] },
};

export function buildHtml(flags = []) {
  const on = new Set(flags);
  // Chart.js is bundled when app/vendor has it, so charts work offline; otherwise the CDN tag stays.
  if (existsSync(join(APP, "vendor/chart.umd.min.js"))) on.add("chartjs-local");
  const inc = (s) => s.replace(/\{\{include (\S+?)(?: if (!?)(\S+))?\}\}/g, (_, rel, neg, flag) => {
    if (flag && on.has(flag) === !!neg) return "";
    return inc(readFileSync(join(APP, rel), "utf8").replace(/\n$/, ""));
  });
  return inc(readFileSync(join(APP, "index.html"), "utf8"));
}

export function buildAll() {
  const out = {};
  for (const [name, t] of Object.entries(TARGETS)) {
    const html = buildHtml(t.flags), p = join(ROOT, t.out);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, html);
    out[name] = { path: p, bytes: Buffer.byteLength(html) };
  }
  // The hosted site's service worker (index.html registers sw.js), so home-screen copies stay up to date
  copyFileSync(join(APP, "web/sw.js"), join(ROOT, "dist/web/sw.js"));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, r] of Object.entries(buildAll()))
    console.log(`${name.padEnd(5)} ${(r.bytes / 1024).toFixed(0).padStart(5)} KB  ${r.path.replace(ROOT + "/", "")}`);
}
