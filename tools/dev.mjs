// Design playground server: `npm run dev`, then open http://127.0.0.1:5178
//   /        the playground (playground/), which shows the app in a frame beside an editing panel
//   /app     the app, built fresh from app/ on every load, with a stand-in for the Mac app's file access:
//            it reads the real library.json and saved libraries from iCloud, and keeps every save in memory.
// Nothing here writes to iCloud. Set READING_LIST_DIR to read a different folder.
import { createServer } from "node:http";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { homedir } from "node:os";
import { ROOT, buildHtml } from "./build.mjs";

const PORT = +process.env.PORT || 5178;
const ICLOUD = process.env.READING_LIST_DIR ||
  join(homedir(), "Library/Mobile Documents/com~apple~CloudDocs/Reading List App");
const PG = join(ROOT, "playground");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

// The Mac app talks to its files through window.__TAURI__.core.invoke. This stand-in answers the reads
// from the server (read-only) and keeps writes in memory, so the app behaves as in the Mac app.
const SHIM = `(function(){const mem={lib:null,named:{}};
const get=async(u)=>{const r=await fetch(u);return r.ok?r.text():"";};
window.__PLAYGROUND__=true;
window.__TAURI__={core:{invoke:async(cmd,a)=>{a=a||{};switch(cmd){
  case "read_html":return "";
  case "read_library":if(mem.lib==null)mem.lib=await get("/__data/library");return mem.lib;
  case "write_library":JSON.parse(a.contents);mem.lib=a.contents;return;
  case "list_libraries":{const n=JSON.parse(await get("/__data/libraries")||"[]");return [...new Set([...n,...Object.keys(mem.named)])].sort();}
  case "read_named_library":return a.name in mem.named?mem.named[a.name]:await get("/__data/named?name="+encodeURIComponent(a.name));
  case "save_named_library":mem.named[a.name]=a.contents;return;
  default:return;}}}};})();`;

function send(res, code, body, type = "text/plain") {
  res.writeHead(code, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/app") {
      const html = buildHtml().replace("<head>", `<head>\n<script>${SHIM}</script>`);
      return send(res, 200, html, "text/html");
    }
    if (url.pathname === "/__data/library") {
      const p = join(ICLOUD, "library.json");
      return existsSync(p) ? send(res, 200, readFileSync(p, "utf8"), "application/json") : send(res, 404, "");
    }
    if (url.pathname === "/__data/libraries") {
      const d = join(ICLOUD, "Libraries");
      const names = existsSync(d) ? readdirSync(d).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)).sort() : [];
      return send(res, 200, JSON.stringify(names), "application/json");
    }
    if (url.pathname === "/__data/named") {
      const name = url.searchParams.get("name") || "";
      if (!name || /[\/\\:\0]/.test(name) || name.startsWith(".")) return send(res, 400, "");
      const p = join(ICLOUD, "Libraries", name + ".json");
      return existsSync(p) ? send(res, 200, readFileSync(p, "utf8"), "application/json") : send(res, 404, "");
    }
    const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const p = normalize(join(PG, rel));
    if (!p.startsWith(PG) || !existsSync(p)) return send(res, 404, "Not found");
    return send(res, 200, readFileSync(p), TYPES[extname(p)] || "application/octet-stream");
  } catch (e) {
    return send(res, 500, String(e && e.stack || e));
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Design playground: http://127.0.0.1:${PORT}`);
  console.log(`Reading library from ${ICLOUD} (read-only)`);
}).on("error", (e) => {
  if (e.code !== "EADDRINUSE") throw e;
  console.log(`The playground is already running: open http://127.0.0.1:${PORT}`);
  console.log(`(To restart it, press Ctrl+C in the terminal where it runs, or run: lsof -ti tcp:${PORT} | xargs kill)`);
  process.exit(0);
});
