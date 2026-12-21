// Builds the app and installs it into the iCloud "Reading List App" folder.
// Safety: the live copy is backed up to archive/app/ first, and deploy stops if the live copy was
// changed by something other than this script since the last deploy (so a direct edit is never lost).
//   npm run deploy            build and install
//   npm run deploy -- --force install even though the live copy was changed elsewhere (it's still backed up)
import { readFileSync, writeFileSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { homedir } from "node:os";
import { ROOT, buildAll } from "./build.mjs";

const ICLOUD = process.env.READING_LIST_DIR ||
  join(homedir(), "Library/Mobile Documents/com~apple~CloudDocs/Reading List App");
const LIVE = join(ICLOUD, "Reading List.html");
const STATE = join(ROOT, ".deploy-state.json");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

if (!existsSync(ICLOUD)) { console.error(`Not found: ${ICLOUD}`); process.exit(1); }
const force = process.argv.includes("--force");
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
if (existsSync(LIVE) && state.liveSha && sha(LIVE) !== state.liveSha && !force) {
  console.error("The live Reading List.html changed since the last deploy (edited outside this repo).\n" +
    "Bring those changes into app/ first, or run `npm run deploy -- --force` to replace it (it is backed up either way).");
  process.exit(2);
}
const built = buildAll();
if (existsSync(LIVE)) {
  const dir = join(ICLOUD, "archive/app"); mkdirSync(dir, { recursive: true });
  const bak = join(dir, `Reading List-${stamp()}.html`); copyFileSync(LIVE, bak);
  console.log("backed up  " + bak.replace(ICLOUD + "/", ""));
}
copyFileSync(built.app.path, LIVE);
mkdirSync(join(ICLOUD, "web"), { recursive: true });
copyFileSync(built.web.path, join(ICLOUD, "web/index.html"));
copyFileSync(built.demo.path, join(ICLOUD, "web/demo.html"));
writeFileSync(STATE, JSON.stringify({ liveSha: sha(LIVE), deployedAt: new Date().toISOString() }, null, 2) + "\n");
console.log(`installed  Reading List.html (${(built.app.bytes / 1024).toFixed(0)} KB), web/index.html, web/demo.html`);
console.log("Select Load latest in the app to use it.");
