/* Reading List design playground.
   The app runs in the frame (same origin), so this script reads and changes its page directly.
   Changes are kept as data and re-applied after every app reload and re-render:
     S.rules   {selector: {css-property: value}}  → one <style> in the app
     S.ops     [{type:"text"|"move"|"insert", ...}] → DOM changes
     S.globals {theme, bodyFont, headFont, baseSize, lineHeight}
     S.vars    {"--accent": "#...", ...}           → the app's shared settings on :root
   Nothing is written to the app's files; Export gathers the changes into one block. */
(function () {
  "use strict";
  const KEY = "rl-playground-v1";
  const $ = (id) => document.getElementById(id);
  const frame = $("app");
  const W = () => frame.contentWindow, D = () => frame.contentDocument;
  const VERSION = 2;
  const blank = () => ({ v: VERSION, rules: {}, ops: [], globals: {}, vars: {}, labels: {} });
  // version 2: the app's names now match the vocabulary (top navigation = Pages, sub-navigation = Tabs),
  // so selectors saved under the old names are rewritten: .tab/.tabs -> .page/.pages, then .dpage -> .tab, etc.
  const RENAMES_2 = [[/\.tabs(?![\w-])/g, ".pages"], [/\.tab(?![\w-])/g, ".page"], [/tab-dragging/g, "page-dragging"],
    [/dpage/g, "tab"], [/dash-pages/g, "dash-tabs"], [/dashPages/g, "dashTabs"], [/data-page(?![\w-])/g, "data-tab"], [/data-pact/g, "data-tabact"]];
  function migrate(s) {
    if ((s.v || 1) < 2) {
      const fix = (sel) => RENAMES_2.reduce((t, [a, b]) => t.replace(a, b), sel);
      const keys = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [fix(k), v]));
      s.rules = keys(s.rules); s.labels = Object.fromEntries(Object.entries(keys(s.labels)).map(([k, v]) => [k, fix(String(v))]));
      (s.ops || []).forEach((o) => { if (o.sel) o.sel = fix(o.sel); if (o.target) o.target = fix(o.target); });
    }
    (s.ops || []).forEach((o, i) => { if (!o.id) o.id = o.type[0] + "old" + i; });   // older text changes had no id
    s.v = VERSION; return s;
  }
  let S = (() => { try { return migrate(Object.assign(blank(), { v: 1 }, JSON.parse(localStorage.getItem(KEY)))); } catch (e) { return blank(); } })();
  const HIST = [], FUTURE = [];   // undo and redo stacks of saved states
  let selectOn = true, SEL = null, SEL_PATH = null, moving = false, hoverEl = null;

  /* ---------- state, undo ---------- */
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function historyBtns() { $("undoBtn").disabled = !HIST.length; $("redoBtn").disabled = !FUTURE.length; }
  // a new change starts a new branch of history, so what was undone can no longer be redone
  function snap() { HIST.push(JSON.stringify(S)); if (HIST.length > 300) HIST.shift(); FUTURE.length = 0; historyBtns(); }
  let snapped = null;   // one undo step per control edit (typing, dragging a slider)
  function snapOnce(key) { if (snapped !== key) { snap(); snapped = key; } }
  function changed() {
    save();
    const doc = D(), live = new Set(S.ops.map((o) => o.id));
    // a move or rename that was taken away: reload the app so its own layout and words come back (the rest re-apply)
    if (doc && ([...doc.querySelectorAll("[data-pg-moved]")].some((n) => !live.has(n.dataset.pgMoved)) ||
                [...doc.querySelectorAll("[data-pg-text]")].some((n) => !live.has(n.dataset.pgText)))) { frame.src = "/app?" + Date.now(); renderChanges(); return; }
    applyAll(); renderChanges(); if (SEL) renderProps();
  }
  function restore(json) {
    const hadTheme = S.globals.theme;
    S = JSON.parse(json); snapped = null; historyBtns();
    D().querySelectorAll("[data-pg-insert]").forEach((n) => { if (!S.ops.some((o) => o.id === n.dataset.pgInsert)) n.remove(); });
    if (hadTheme && !S.globals.theme) { save(); frame.src = "/app?" + Date.now(); renderChanges(); renderGlobals(); return; }   // back to the app's own theme
    changed(); if (SEL_PATH) reselect(); renderGlobals();
  }
  function undo() { if (!HIST.length) return; FUTURE.push(JSON.stringify(S)); restore(HIST.pop()); }
  function redo() { if (!FUTURE.length) return; HIST.push(JSON.stringify(S)); restore(FUTURE.pop()); }

  /* ---------- selectors ---------- */
  // classes that only mark a passing state; selectors leave them out
  const STATE_CLASSES = new Set(["active", "on", "open", "show", "sel", "wsel", "dragging", "hidden", "cur", "pg-hover"]);
  const cls = (e) => [...e.classList].filter((c) => !STATE_CLASSES.has(c) && !c.startsWith("pg-"));
  const esc = (s) => CSS.escape(s);
  function own(e) { const c = cls(e); return e.tagName.toLowerCase() + (c.length ? "." + c.map(esc).join(".") : ""); }
  function uniqueSel(el) {
    const doc = el.ownerDocument; if (el.id) return "#" + esc(el.id);
    const parts = []; let e = el;
    while (e && e.nodeType === 1 && e !== doc.body && e !== doc.documentElement) {
      if (e.id) { parts.unshift("#" + esc(e.id)); return parts.join(" > "); }
      let p = own(e);
      const par = e.parentElement, same = (s) => par ? [...par.children].filter((x) => x.matches(s)).length : 0;
      if (same(p) > 1) {   // tell it from its siblings: the app's own labels first (they survive reordering), else position
        // any of the app's data- labels that tells it apart (name and value, or just the name: data-hlnext);
        // position is the last resort, since it points at a different element once anything moves
        const attr = (n) => { const v = e.getAttribute(n); return v ? `[${n}="${esc(v)}"]` : `[${n}]`; };
        const a = [...e.attributes].map((x) => x.name).filter((n) => n.startsWith("data-") && !n.startsWith("data-pg"))
          .map(attr).find((x) => same(p + x) === 1);
        p += a || `:nth-child(${[...par.children].indexOf(e) + 1})`;
      }
      parts.unshift(p); e = par;
    }
    return "body > " + parts.join(" > ");
  }
  // own() plus :not(.x) for every class that look-alikes carry and this one doesn't, so "All like it" means
  // exactly these classes: a .btn.sm button doesn't also catch .btn.sm.ghost
  function exact(el) {
    const me = own(el), mine = new Set(cls(el)), extra = new Set();
    let found = []; try { found = [...el.ownerDocument.querySelectorAll(me)]; } catch (e) {}
    for (const x of found) for (const c of cls(x)) if (!mine.has(c)) extra.add(c);
    return me + [...extra].map((c) => `:not(.${esc(c)})`).join("");
  }
  function likeSel(el) {
    const me = exact(el), par = el.parentElement;
    if (cls(el).length || !par || par === el.ownerDocument.body) return me;
    return (par.id ? "#" + esc(par.id) : own(par)) + " > " + me;
  }
  function q(sel) { try { return [...D().querySelectorAll(sel)]; } catch (e) { return []; } }
  function describe(el) {
    const t = (el.textContent || "").trim().replace(/\s+/g, " ");
    return own(el).replace(/\..*/, "") + (t ? ` “${t.length > 40 ? t.slice(0, 40) + "…" : t}”` : "");
  }

  /* ---------- applying changes to the app ---------- */
  const FONT_STACK = (f) => (!f ? "" : /[,"]/.test(f) || /^(ui-|system-ui|-apple)/.test(f) ? f : `"${f}"`);
  function cssText() {
    const g = S.globals, out = [];
    const root = Object.entries(S.vars).map(([k, v]) => `${k}:${v} !important`);
    if (root.length) out.push(`:root{${root.join(";")}}`);
    const body = [];
    if (g.bodyFont) body.push(`font-family:${FONT_STACK(g.bodyFont)} !important`);
    if (g.baseSize) body.push(`font-size:${g.baseSize}px !important`);
    if (g.lineHeight) body.push(`line-height:${g.lineHeight} !important`);
    if (body.length) out.push(`body{${body.join(";")}}`);
    if (g.headFont) out.push(`h1,h2,h3{font-family:${FONT_STACK(g.headFont)} !important}`);
    for (const [sel, props] of Object.entries(S.rules)) {
      const d = Object.entries(props).map(([k, v]) => `${k}:${k === "font-family" ? FONT_STACK(v) : k === "text-transform" && v === "title" ? "none" : v} !important`);
      if (d.length) out.push(`${sel}{${d.join(";")}}`);
    }
    return out.join("\n");
  }
  function applyStyles() {
    const doc = D(); if (!doc || !doc.head) return;
    let st = doc.getElementById("pg-style");
    if (!st) { st = doc.createElement("style"); st.id = "pg-style"; doc.head.appendChild(st); }
    st.textContent = ".pg-row{display:flex;flex-basis:100%;width:100%;align-items:center;gap:10px;flex-wrap:wrap}" +
      "*:has(> .pg-row){flex-wrap:wrap !important}\n" + cssText();
    if (S.globals.theme) doc.documentElement.setAttribute("data-theme", S.globals.theme);
  }
  /* ---------- smart Title Case (Chicago-style rules; CSS has no such option) ---------- */
  // lowercase unless first, last, or right after a colon/dash: articles, coordinating conjunctions, short prepositions, "to", "as"
  const MINOR = new Set(("a an the and but or nor for so yet as at by in of off on per to up via vs vs. v. " +
    "from into onto upon with over than till like near past versus").split(" "));
  function titleCase(s) {
    const words = [...s.matchAll(/[A-Za-z\u00C0-\u024F'’.]+(?:-[A-Za-z\u00C0-\u024F'’.]+)*/g)];
    if (!words.length) return s;
    const shouting = s === s.toUpperCase() && /[A-Z]{2}/.test(s);   // text typed in all caps: treat as lowercase first
    const out = s.split("");
    const cap = (w) => w.charAt(0).toUpperCase().length === 1 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    words.forEach((m, i) => {
      let w = shouting ? m[0].toLowerCase() : m[0];
      const before = s.slice(0, m.index).trimEnd(), first = i === 0 || /[:—–?!·|]$|\s-$/.test(before), last = i === words.length - 1;
      const fix = (part, edge) => {
        if (/[A-Z]/.test(part.slice(1)) || /^[A-Z]{2,}$/.test(part)) return part;   // iCloud, McCarthy, USA: leave as written
        if (!edge && MINOR.has(part.toLowerCase())) return part.toLowerCase();
        return cap(part);
      };
      // hyphenated words: each part follows the rules (State-of-the-Art), the first part always capitalized
      w = w.split("-").map((p, j) => fix(p, j === 0 ? (first || last) : false)).join("-");
      if (w.length === m[0].length) for (let k = 0; k < w.length; k++) out[m.index + k] = w[k];
    });
    return out.join("");
  }
  const TITLED = new WeakMap(), titledNodes = new Set();   // text node -> {orig, out}, so turning it off restores the exact text
  function applyTitleCase(doc) {
    for (const n of titledNodes) {   // put back what we changed (only if the app hasn't replaced it since)
      const r = TITLED.get(n); titledNodes.delete(n);
      if (r && n.isConnected && n.data === r.out) n.data = r.orig;
    }
    for (const [sel, p] of Object.entries(S.rules)) {
      if (p["text-transform"] !== "title") continue;
      let els = []; try { els = [...doc.querySelectorAll(sel)]; } catch { continue; }
      for (const el of els) {
        const nodes = []; const tw = doc.createTreeWalker(el, 4);
        while (tw.nextNode()) if (!tw.currentNode.parentElement.closest("[data-pg-ui],script,style")) nodes.push(tw.currentNode);
        const all = nodes.map((n) => n.data).join(""), tc = titleCase(all);
        if (tc === all) continue;
        let at = 0;
        for (const n of nodes) {   // the whole element is one title, so "first" and "last" word span its inner parts
          const piece = tc.slice(at, at + n.data.length); at += n.data.length;
          if (piece !== n.data) { TITLED.set(n, { orig: n.data, out: piece }); titledNodes.add(n); n.data = piece; }
        }
      }
    }
  }
  function directText(el) { return [...el.childNodes].find((n) => n.nodeType === 3 && n.data.trim()); }
  function applyOps() {
    const doc = D(); if (!doc || !doc.body) return;
    observer && observer.disconnect();
    for (const o of S.ops) {
      if (o.type === "text") {
        for (const el of (o.all ? q(o.sel) : q(o.sel).slice(0, 1))) {
          if (o.own) { const t = directText(el); if (t && t.data.trim() !== o.text) t.data = t.data.replace(t.data.trim(), o.text); }
          else if (el.textContent !== o.text) el.textContent = o.text;
          el.dataset.pgText = o.id;
        }
      } else if (o.type === "move") {
        // a moved element is tagged, so later re-applies find it even though its path changed
        const el = D().querySelector(`[data-pg-moved="${o.id}"]`) || q(o.sel)[0], to = q(o.target)[0];
        if (el && to && !el.contains(to) && o.where === "newline") {
          // a new line under the target's line: one shared row at the end of the target's container, so
          // several things moved "below" the same spot line up together, in the order they were moved
          el.dataset.pgMoved = o.id;
          const par = to.closest("[data-pg-row]") || to.parentElement;
          let row = par.matches("[data-pg-row]") ? par : [...par.children].find((c) => c.matches("[data-pg-row]"));
          if (!row) { row = doc.createElement("div"); row.dataset.pgRow = "1"; row.className = "pg-row"; par.appendChild(row); }
          if (el.parentElement !== row) row.appendChild(el);
        } else if (el && to && !el.contains(to)) {
          el.dataset.pgMoved = o.id;
          const where = { beforebegin: to.previousElementSibling, afterend: to.nextElementSibling, afterbegin: to.firstElementChild, beforeend: to.lastElementChild }[o.where];
          if (where !== el) to.insertAdjacentElement(o.where, el);
        }
      } else if (o.type === "insert") {
        if (!doc.querySelector(`[data-pg-insert="${o.id}"]`)) {
          const to = q(o.target)[0]; if (!to) continue;
          const n = doc.createElement(o.block ? "div" : "span"); n.dataset.pgInsert = o.id; n.className = "pg-added"; n.textContent = o.text;
          to.insertAdjacentElement("afterend", n);
        } else { const n = doc.querySelector(`[data-pg-insert="${o.id}"]`); if (n.textContent !== o.text) n.textContent = o.text; }
      }
    }
    applyTitleCase(doc);
    observer && observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  }
  function applyAll() { applyStyles(); applyOps(); drawBoxes(); }
  let observer = null, reTimer = null;
  function watchApp() {
    observer = new (W().MutationObserver)(() => { clearTimeout(reTimer); reTimer = setTimeout(() => { applyOps(); if (SEL && !SEL.isConnected) reselect(); drawBoxes(); }, 120); });
    observer.observe(D().body, { childList: true, subtree: true, characterData: true });
  }

  /* ---------- selection boxes in the app ---------- */
  function box(id, color, dashed) {
    const doc = D(); let b = doc.getElementById(id);
    if (!b) {
      b = doc.createElement("div"); b.id = id; b.dataset.pgUi = "1";
      b.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;border:2px ${dashed ? "dashed" : "solid"} ${color};border-radius:3px;display:none;box-sizing:border-box`;
      const tag = doc.createElement("span"); tag.style.cssText = `position:absolute;left:-2px;top:-20px;background:${color};color:#111;font:600 11px/18px -apple-system,sans-serif;padding:0 6px;border-radius:3px;white-space:nowrap`;
      b.appendChild(tag); doc.body.appendChild(b);
    }
    return b;
  }
  function place(b, el, label) {
    if (!el || !el.isConnected) { b.style.display = "none"; return; }
    const r = el.getBoundingClientRect();
    Object.assign(b.style, { display: "block", left: r.left - 2 + "px", top: r.top - 2 + "px", width: r.width + 4 + "px", height: r.height + 4 + "px" });
    b.firstChild.textContent = label; b.firstChild.style.top = r.top < 22 ? "auto" : "-20px"; b.firstChild.style.bottom = r.top < 22 ? "-20px" : "auto";
  }
  function drawBoxes() {
    if (!D() || !D().body) return;
    place(box("pg-hover", moving ? "#e0af68" : "#7aa2f7", true), selectOn ? hoverEl : null, hoverEl ? (moving ? "place here: " : "") + own(hoverEl) : "");
    place(box("pg-sel", "#9ece6a", false), SEL, SEL ? own(SEL) : "");
  }
  const isUi = (el) => !el || el.closest("[data-pg-ui]") || el === D().documentElement;

  /* ---------- hooking into the app's page ---------- */
  function hookFrame() {
    const win = W(), doc = D();
    const stop = (e) => { if (!selectOn) return; e.preventDefault(); e.stopImmediatePropagation(); };
    ["pointerdown", "mousedown", "mouseup", "pointerup", "dblclick", "submit", "touchstart"].forEach((t) => win.addEventListener(t, stop, true));
    win.addEventListener("click", (e) => {
      if (!selectOn) return; stop(e);
      const el = e.target; if (isUi(el)) return;
      if (moving) { finishMove(el); return; }
      if (copying) { finishCopy(el); return; }
      select(el);
    }, true);
    win.addEventListener("mousemove", (e) => { if (!selectOn) return; const el = e.target; hoverEl = isUi(el) ? null : el; drawBoxes(); }, true);
    win.addEventListener("mouseleave", () => { hoverEl = null; drawBoxes(); });
    win.addEventListener("scroll", drawBoxes, true); win.addEventListener("resize", drawBoxes);
    win.addEventListener("keydown", keys, true);
    applyAll(); watchApp(); renderGlobals();
    if (SEL_PATH) reselect();
  }
  frame.addEventListener("load", () => { SEL = null; hoverEl = null; try { hookFrame(); } catch (e) { console.error(e); } });

  /* ---------- select mode, viewport, keys ---------- */
  function setSelect(on) { selectOn = on; $("selectBtn").classList.toggle("on", on); if (!on) { hoverEl = null; cancelMove(); cancelCopy(); } drawBoxes(); }
  $("selectBtn").onclick = () => setSelect(!selectOn);
  $("viewport").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return;
    $("viewport").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    frame.style.width = b.dataset.w ? b.dataset.w + "px" : "100%"; setTimeout(drawBoxes, 50); });
  $("reloadBtn").onclick = async () => {
    // check the server first: if it stopped, say so instead of loading an error page into the app's frame
    try { const r = await fetch("/app", { method: "HEAD", cache: "no-store" }); if (!r.ok) throw new Error(r.status); }
    catch { alert("The playground server isn't running, so the app can't reload.\n\nIn Terminal, go to the reading-list folder and run:  npm run dev\nThen select Reload app again. Your changes are kept."); return; }
    frame.src = "/app?" + Date.now();
  };
  function keys(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "") && !selectOn;
    if (e.key === "Escape") { if (moving) cancelMove(); else setSelect(!selectOn); e.preventDefault(); }
    else if ((e.metaKey || e.ctrlKey) && /^[zy]$/i.test(e.key) && !typing && (selectOn || e.view === window) &&
             !(e.view === window && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))) {
      // ⌘Z undoes; ⌘⇧Z (or ⌘Y) redoes
      if (e.key.toLowerCase() === "y" || e.shiftKey) redo(); else undo();
      e.preventDefault();
    }
  }
  window.addEventListener("keydown", keys);
  $("undoBtn").onclick = undo; $("redoBtn").onclick = redo; historyBtns();

  /* ---------- the Element pane ---------- */
  function scopeAll() { return document.querySelector('input[name="scope"]:checked').value === "all"; }
  function curSel() { return SEL ? (scopeAll() ? likeSel(SEL) : uniqueSel(SEL)) : null; }
  function select(el) {
    SEL = el; SEL_PATH = uniqueSel(el); snapped = null;
    const like = likeSel(el), n = q(like).length;
    document.querySelector('input[name="scope"][value="one"]').checked = true;
    $("likeCount").textContent = n > 1 ? `(${n})` : "";
    document.querySelector('input[name="scope"][value="all"]').disabled = n < 2;
    showPane("element"); renderSel(); drawBoxes();
  }
  function reselect() { const el = SEL_PATH && q(SEL_PATH)[0]; if (el) { SEL = el; renderSel(); } else { SEL = null; renderSel(); } drawBoxes(); }
  document.querySelectorAll('input[name="scope"]').forEach((r) => r.onchange = () => { snapped = null; renderSel(); });
  function renderSel() {
    $("noSel").hidden = !!SEL; $("selUi").hidden = !SEL; if (!SEL) return;
    const chain = []; let e = SEL; while (e && e !== D().body) { chain.unshift(e); e = e.parentElement; }
    $("crumbs").innerHTML = chain.slice(-6).map((x, i, a) => `<button data-i="${chain.length - a.length + i}" class="${x === SEL ? "cur" : ""}" title="${describe(x).replace(/"/g, "&quot;")}">${own(x).replace(/\.(.*)/, (m, c) => "." + c.split(".")[0])}</button>`).join("");
    $("crumbs").onclick = (ev) => { const b = ev.target.closest("button"); if (b) select(chain[+b.dataset.i]); };
    $("selText").textContent = curSel() + (scopeAll() ? `  · ${q(curSel()).length} elements` : "");
    renderHere();
    const kids = SEL.children.length, dt = directText(SEL);
    $("textBox").hidden = !(kids === 0 || dt);
    $("textInput").value = kids === 0 ? SEL.textContent.trim() : dt ? dt.data.trim() : "";
    $("textHint").textContent = kids ? "Only this element's own words; select an inner part to change its text." : "";
    renderProps();
  }
  $("textInput").addEventListener("focus", () => { snapped = null; });
  $("textInput").addEventListener("input", () => {
    if (!SEL) return; snapOnce("text");
    const sel = curSel(), all = scopeAll(), ownOnly = SEL.children.length > 0, text = $("textInput").value;
    let o = S.ops.find((x) => x.type === "text" && x.sel === sel);
    if (!o) { const dt = directText(SEL); o = { type: "text", id: "t" + Date.now().toString(36), sel, all, own: ownOnly, from: ownOnly ? (dt ? dt.data.trim() : "") : SEL.textContent.trim(), text }; S.ops.push(o); S.labels[sel] = describe(SEL); }
    o.text = text; if (o.text === o.from) S.ops.splice(S.ops.indexOf(o), 1);
    save(); applyOps(); renderChanges();
  });
  $("hideBtn").onclick = () => { if (!SEL) return; snap(); setProp(curSel(), "display", "none", true); };
  $("insertBtn").onclick = () => {
    if (!SEL) return; snap();
    const id = "t" + Date.now().toString(36), block = W().getComputedStyle(SEL).display !== "inline";
    S.ops.push({ type: "insert", id, target: uniqueSel(SEL), text: "New text", block }); S.labels[`[data-pg-insert="${id}"]`] = "added text";
    changed(); const n = D().querySelector(`[data-pg-insert="${id}"]`); if (n) { select(n); $("textInput").focus(); $("textInput").select(); }
  };
  // text typed into an added element updates the insert itself
  $("textInput").addEventListener("input", () => {
    const id = SEL && SEL.dataset && SEL.dataset.pgInsert; if (!id) return;
    const o = S.ops.find((x) => x.id === id); if (o) { o.text = $("textInput").value; S.ops = S.ops.filter((x) => !(x.type === "text" && x.sel.includes(id))); save(); applyOps(); renderChanges(); }
  });
  function startMove() { if (!SEL) return; moving = true; $("moveUi").hidden = false; $("moveBtn").classList.add("on"); setSelect(true); }
  function cancelMove() { moving = false; $("moveUi").hidden = true; $("moveBtn").classList.remove("on"); drawBoxes(); }
  function finishMove(target) {
    if (!SEL || target === SEL || SEL.contains(target)) return;
    snap(); S.ops.push({ type: "move", id: "m" + Date.now().toString(36), sel: uniqueSel(SEL), target: uniqueSel(target), where: $("moveWhere").value, what: describe(SEL), to: describe(target) });
    cancelMove(); changed(); SEL_PATH = null; select(SEL);
    // after moving, its unique path changes; keep the move keyed to where it was found
  }
  $("moveBtn").onclick = startMove; $("moveCancel").onclick = cancelMove;

  /* ---------- copy look: give the selection another element's border, background, colors, corners, padding and type ---------- */
  var copying = false;   // var: setSelect can run before this line
  function startCopy() { if (!SEL) return; cancelMove(); copying = true; $("copyUi").hidden = false; $("copyBtn").classList.add("on"); setSelect(true); }
  function cancelCopy() { copying = false; $("copyUi").hidden = true; $("copyBtn").classList.remove("on"); }
  // a computed color back to the theme setting it came from, so the copy keeps following the theme
  function toVar(c) {
    if (/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(c)) return "transparent";
    const doc = D(), probe = doc.createElement("i"); probe.dataset.pgUi = "1"; probe.style.display = "none"; doc.body.appendChild(probe);
    const names = [...new Set([...SW.filter((s) => s.startsWith("--")), "--line", "--base", "--crust", "--mantle", "--surface2", "--overlay0", "--overlay1", "--blue", "--text"])];
    let hit = null;
    for (const n of names) { probe.style.color = `var(${n})`; if (W().getComputedStyle(probe).color === c) { hit = `var(${n})`; break; } }
    probe.remove(); return hit || c;
  }
  function finishCopy(src) {
    if (!SEL || src === SEL || isUi(src)) return;
    // read a hidden copy of it, so the look isn't the hover look it has under the pointer
    const ghost = src.cloneNode(true); ghost.dataset.pgUi = "1";
    ghost.style.cssText += ";position:absolute;visibility:hidden;pointer-events:none;left:-9999px;top:0";
    src.parentElement.insertBefore(ghost, src.nextSibling);
    const cs = W().getComputedStyle(ghost), px = (a) => a.join(" ").replace(/^(\S+) (\S+) \1 \2$/, "$1 $2").replace(/^(\S+) \1$/, "$1");
    const look = {
      background: toVar(cs.backgroundColor), color: toVar(cs.color),
      border: cs.borderTopStyle === "none" ? "none" : `${cs.borderTopWidth} ${cs.borderTopStyle} ${toVar(cs.borderTopColor)}`,
      "border-radius": cs.borderTopLeftRadius, padding: px([cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft]),
      "font-size": cs.fontSize, "font-weight": cs.fontWeight, "box-shadow": cs.boxShadow };
    ghost.remove();
    snap(); const sel = curSel();
    for (const [k, v] of Object.entries(look)) setProp(sel, k, v, false);
    S.labels[sel] = (S.labels[sel] || describe(SEL)) + ` · look of ${describe(src)}`; save();
    cancelCopy(); renderProps(); renderChanges();
  }
  $("copyBtn").onclick = startCopy; $("copyCancel").onclick = cancelCopy;

  /* ---------- style controls ---------- */
  const FONTS = ["-apple-system, BlinkMacSystemFont, sans-serif", "ui-serif, Georgia, serif", "Georgia", "Iowan Old Style", "Charter", "Palatino",
    "Baskerville", "Hoefler Text", "Avenir Next", "Helvetica Neue", "Gill Sans", "Optima", "Futura", "ui-rounded, -apple-system, sans-serif", "ui-monospace, Menlo, monospace"];
  const SW = ["--ink", "--muted", "--accent", "--accent-d", "--panel", "--bg", "--chip", "--surface0", "--surface1", "--good", "--warn", "--red", "--mauve", "--yellow", "transparent"];
  // plain names for values whose CSS word doesn't say what it does
  const NICE = { "font-style": { normal: "upright", italic: "italic" },
    "text-transform": { none: "as written", uppercase: "ALL CAPS", lowercase: "all lowercase", capitalize: "First Letter Of Each Word", title: "Title Case (smart)" } };
  const nice = (k, v) => (NICE[k] && NICE[k][v]) || v;
  const GROUPS = [
    ["Type", [["font-family", "Font", "font"], ["font-size", "Size", "len", 8, 64, 0.5, "px"], ["font-weight", "Weight", "pick", ["300", "400", "500", "600", "700", "800"]],
      ["font-style", "Italic", "pick", ["normal", "italic"]], ["letter-spacing", "Letter spacing", "len", -0.1, 0.3, 0.005, "em"], ["line-height", "Line height", "num", 0.8, 2.4, 0.05],
      ["text-transform", "Capitals", "pick", ["none", "uppercase", "lowercase", "capitalize", "title"]], ["text-align", "Align", "pick", ["left", "center", "right"]], ["color", "Color", "color"]]],
    ["Box", [["background", "Background", "color"], ["padding", "Padding", "text"], ["margin", "Margin", "text"], ["border", "Border", "text"],
      ["border-radius", "Corner radius", "len", 0, 40, 1, "px"], ["box-shadow", "Shadow", "text"], ["opacity", "Opacity", "num", 0, 1, 0.05]]],
    ["Size and layout", [["width", "Width", "text"], ["height", "Height", "text"], ["display", "Display", "pick", ["block", "inline-block", "inline-flex", "flex", "grid", "none"]],
      ["flex-direction", "Direction", "pick", ["row", "column"]], ["flex-wrap", "Wrap", "pick", ["wrap", "nowrap"]], ["justify-content", "Justify", "pick", ["flex-start", "center", "flex-end", "space-between"]],
      ["align-items", "Align items", "pick", ["stretch", "flex-start", "center", "flex-end", "baseline"]], ["gap", "Gap", "len", 0, 48, 1, "px"], ["order", "Order", "num", -5, 10, 1]]],
  ];
  function setProp(sel, k, v, render) {
    if (v === "" || v == null) { if (S.rules[sel]) { delete S.rules[sel][k]; if (!Object.keys(S.rules[sel]).length) delete S.rules[sel]; } }
    else { (S.rules[sel] = S.rules[sel] || {})[k] = v; if (SEL) S.labels[sel] = S.labels[sel] || (scopeAll() ? "all " + likeSel(SEL) : describe(SEL)); }
    save(); applyStyles(); if (k === "text-transform") applyOps(); drawBoxes(); renderChanges(); if (render) renderProps();
  }
  const escA = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  function renderProps() {
    if (!SEL) return;
    const sel = curSel(), rule = S.rules[sel] || {}, cs = W().getComputedStyle(SEL);
    $("props").innerHTML = GROUPS.map(([title, props]) => `<div class="group"><h4>${title}</h4>` + props.map(([k, label, type, a, b, step, unit]) => {
      const set = k in rule, v = set ? rule[k] : "", cur = cs.getPropertyValue(k);
      let ctl;
      if (type === "len" || type === "num") {
        const rel = (unit === "em" || k === "line-height") && cur.endsWith("px");   // show em and line height relative to the font size
        const n = parseFloat(set ? v : (rel ? (parseFloat(cur) / parseFloat(cs.fontSize)).toFixed(3) : cur)) || 0;
        ctl = `<input type="range" min="${a}" max="${b}" step="${step}" value="${n}" data-k="${k}" data-unit="${unit || ""}"><input type="text" value="${escA(v)}" placeholder="${escA(cur)}" data-k="${k}">`;
      } else if (type === "pick") {
        ctl = `<select data-k="${k}"><option value="">${escA(nice(k, cur))} (now)</option>${a.map((o) => `<option value="${o}"${o === v ? " selected" : ""}>${escA(nice(k, o))}</option>`).join("")}</select>`;
      } else if (type === "color") {
        ctl = `<input type="color" value="${toHex(set ? resolveVar(v) : cur)}" data-k="${k}"><input type="text" value="${escA(v)}" placeholder="${escA(cur)}" data-k="${k}">`;
      } else if (type === "font") {
        ctl = `<input type="text" list="pg-fonts" value="${escA(v)}" placeholder="${escA(cur.split(",")[0])}" data-k="${k}">`;
      } else ctl = `<input type="text" value="${escA(v)}" placeholder="${escA(cur)}" data-k="${k}">`;
      return `<div class="prop${set ? " set" : ""}"><span>${label}</span><div class="ctl">${ctl}</div><button class="x" data-clear="${k}" title="Back to the app's own value">×</button>` +
        (type === "color" ? `<div></div><div class="swatches">${SW.map((s) => `<button data-sw="${k}" data-v="${s === "transparent" ? s : `var(${s})`}" title="${s}" style="background:${s === "transparent" ? "repeating-conic-gradient(#888 0 25%,#ccc 0 50%) 0/8px 8px" : resolveVar(`var(${s})`)}"></button>`).join("")}</div>` : "") + `</div>`;
    }).join("") + `</div>`).join("") + `<datalist id="pg-fonts">${FONTS.map((f) => `<option value="${escA(f)}">`).join("")}</datalist>`;
  }
  const props = $("props");
  props.addEventListener("focusin", () => { snapped = null; });
  props.addEventListener("input", (e) => {
    const el = e.target, k = el.dataset.k; if (!k || !SEL) return;
    snapOnce("prop:" + k);
    let v = el.value;
    if (el.type === "range") { v = v + (el.dataset.unit || ""); const t = el.parentElement.querySelector('input[type="text"]'); if (t) t.value = v; }
    if (el.type === "color") { const t = el.parentElement.querySelector('input[type="text"]'); if (t) t.value = v; }
    setProp(curSel(), k, v.trim(), false); el.closest(".prop").classList.toggle("set", !!v.trim());
  });
  props.addEventListener("change", (e) => { if (e.target.tagName === "SELECT") { snapped = null; renderProps(); } });
  props.addEventListener("click", (e) => {
    const c = e.target.closest("[data-clear]"); if (c) { snap(); setProp(curSel(), c.dataset.clear, "", true); return; }
    const s = e.target.closest("[data-sw]"); if (s) { snap(); setProp(curSel(), s.dataset.sw, s.dataset.v, true); }
  });
  function resolveVar(v) {
    const m = /^var\((--[\w-]+)\)$/.exec(String(v).trim()); if (!m) return v;
    return W().getComputedStyle(D().documentElement).getPropertyValue(m[1]).trim() || v;
  }
  function toHex(c) {
    c = String(c || "").trim(); if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    const cv = document.createElement("canvas").getContext("2d"); cv.fillStyle = "#000"; cv.fillStyle = c;
    const f = cv.fillStyle; if (/^#[0-9a-f]{6}$/i.test(f)) return f;
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(f); return m ? "#" + [m[1], m[2], m[3]].map((x) => (+x | 0).toString(16).padStart(2, "0")).join("") : "#000000";
  }

  /* ---------- the Global pane ---------- */
  const VARS = [["--accent", "Accent"], ["--bg", "Page"], ["--panel", "Panels and header"], ["--ink", "Text"], ["--muted", "Quiet text"], ["--line", "Lines"], ["--chip", "Chips"]];
  function renderGlobals() {
    const doc = D(); if (!doc || !doc.body) return;
    const ts = doc.getElementById("themeSel");
    const themes = ts ? [...ts.options].map((o) => [o.value, o.textContent]) : [];
    $("gTheme").innerHTML = `<option value="">The app's own choice</option>` + themes.filter(([v]) => v && v !== "system").map(([v, t]) => `<option value="${escA(v)}"${S.globals.theme === v ? " selected" : ""}>${escA(t)}</option>`).join("");
    const fontOpts = (cur) => `<option value="">The app's own</option>` + FONTS.map((f) => `<option${f === cur ? " selected" : ""} value="${escA(f)}">${escA(f.split(",")[0].replace(/^ui-/, "System ").replace("-apple-system", "System"))}</option>`).join("");
    $("gBodyFont").innerHTML = fontOpts(S.globals.bodyFont); $("gHeadFont").innerHTML = fontOpts(S.globals.headFont);
    const cs = W().getComputedStyle(doc.body), rs = W().getComputedStyle(doc.documentElement);
    $("gBase").value = S.globals.baseSize || parseFloat(cs.fontSize); $("gBaseOut").textContent = $("gBase").value + "px";
    $("gLine").value = S.globals.lineHeight || (parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2); $("gLineOut").textContent = $("gLine").value;
    $("gRadius").value = parseFloat(S.vars["--radius"] || rs.getPropertyValue("--radius")) || 12; $("gRadius").nextElementSibling.textContent = $("gRadius").value + "px";
    $("gVars").innerHTML = VARS.map(([k, label]) => `<label class="fld">${label}<span class="ctl"><input type="color" data-var="${k}" value="${toHex(S.vars[k] || rs.getPropertyValue(k))}"><input type="text" data-var="${k}" value="${escA(S.vars[k] || "")}" placeholder="${escA(rs.getPropertyValue(k).trim())}"><button class="x tbtn" data-varclear="${k}" title="Back to the theme's own" ${S.vars[k] ? "" : "disabled"}>×</button></span></label>`).join("");
  }
  const gp = document.querySelector('section.pane[data-pane="global"]');
  gp.addEventListener("focusin", () => { snapped = null; });
  gp.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "gTheme") { snap(); S.globals.theme = el.value || undefined; if (!el.value) { frame.contentWindow.location.reload(); } changed(); if (el.value) renderGlobals(); return; }
    if (el.dataset.global) { snapOnce("g:" + el.dataset.global); const v = el.value; S.globals[el.dataset.global] = v || undefined;
      if (el.type === "range") el.nextElementSibling.textContent = v + (el.id === "gBase" ? "px" : ""); changed(); return; }
    if (el.dataset.var) { snapOnce("v:" + el.dataset.var); const v = el.value.trim() + (el.type === "range" ? el.dataset.unit || "" : "");
      if (v) S.vars[el.dataset.var] = v; else delete S.vars[el.dataset.var];
      if (el.type === "range") el.nextElementSibling.textContent = v;
      if (el.type === "color") { const t = el.parentElement.querySelector('input[type="text"]'); if (t) t.value = v; }
      if (el.type === "text") { const c = el.parentElement.querySelector('input[type="color"]'); if (c && /^#[0-9a-f]{6}$/i.test(v)) c.value = v; }
      changed(); }
  });
  gp.addEventListener("click", (e) => { const b = e.target.closest("[data-varclear]"); if (b) { snap(); delete S.vars[b.dataset.varclear]; changed(); renderGlobals(); } });
  $("gReset").onclick = () => { snap(); const hadTheme = !!S.globals.theme; S.globals = {}; S.vars = {}; changed(); if (hadTheme) frame.contentWindow.location.reload(); else renderGlobals(); };

  /* ---------- the Changes pane ---------- */
  function changeItems() {
    const items = [], g = S.globals;
    const gl = { theme: "Theme", bodyFont: "Body font", headFont: "Heading font", baseSize: "Base size", lineHeight: "Line height" };
    for (const k of Object.keys(gl)) if (g[k]) items.push({ what: `${gl[k]}: ${g[k]}${k === "baseSize" ? "px" : ""}`, where: "whole app", undo: () => { delete S.globals[k]; } });
    for (const [k, v] of Object.entries(S.vars)) items.push({ what: `${k}: ${v}`, where: "shared setting", undo: () => { delete S.vars[k]; } });
    for (const [sel, p] of Object.entries(S.rules)) for (const [k, v] of Object.entries(p))
      items.push({ hits: (el) => { try { return el.matches(sel); } catch (e) { return false; } },
        what: k === "display" && v === "none" ? "Hidden" : k === "text-transform" ? `Capitals: ${nice(k, v)}` : `${k}: ${v}`, where: (S.labels[sel] ? S.labels[sel] + " · " : "") + sel, undo: () => { delete S.rules[sel][k]; if (!Object.keys(S.rules[sel]).length) delete S.rules[sel]; } });
    S.ops.forEach((o) => {
      const rm = () => { S.ops = S.ops.filter((x) => x !== o); if (o.type === "insert") { const n = D().querySelector(`[data-pg-insert="${o.id}"]`); if (n) n.remove(); } };
      const hits = o.type === "text" ? (el) => (o.all ? q(o.sel) : q(o.sel).slice(0, 1)).includes(el)
        : o.type === "move" ? (el) => el.dataset.pgMoved === o.id || q(o.sel)[0] === el : (el) => el.dataset.pgInsert === o.id;
      if (o.type === "text") items.push({ hits, what: `Text: “${o.from}” → “${o.text}”`, where: (o.all ? "all " : "") + o.sel, undo: rm });
      if (o.type === "move") items.push({ hits, what: `Moved ${o.what}`, where: `${o.where.replace("beforebegin", "before").replace("afterend", "after").replace("afterbegin", "inside, at the start of").replace("beforeend", "inside, at the end of").replace("newline", "on a new line below")} ${o.to}`, undo: rm });
      if (o.type === "insert") items.push({ hits, what: `Added text “${o.text}”`, where: "after " + o.target, undo: rm });
    });
    return items;
  }
  var ITEMS = [];   // var: the Element panel can ask for it before this line has run
  const chgRow = (c, i) => `<div class="chg"><div><div class="what">${escA(c.what)}</div><div class="where">${escA(c.where)}</div></div><button data-undo="${i}" title="Remove this change">×</button></div>`;
  function renderChanges() {
    ITEMS = changeItems(); $("changeCount").textContent = ITEMS.length || "";
    $("changeList").innerHTML = ITEMS.length ? ITEMS.map(chgRow).join("") : `<div class="empty">No changes yet.</div>`;
    renderHere();
  }
  // the changes that reach the selected element, wherever they were made (also ones made on look-alikes)
  function renderHere() {
    const here = SEL && SEL.isConnected ? (ITEMS || []).map((c, i) => [c, i]).filter(([c]) => c.hits && c.hits(SEL)) : [];
    $("hereBox").hidden = !here.length;
    $("hereList").innerHTML = here.map(([c, i]) => chgRow(c, i)).join("");
  }
  $("hereList").addEventListener("click", (e) => { const b = e.target.closest("[data-undo]"); if (!b) return; snap(); ITEMS[+b.dataset.undo].undo(); changed(); renderGlobals(); });
  $("changeList").addEventListener("click", (e) => { const b = e.target.closest("[data-undo]"); if (!b) return; snap(); const reload = /^Theme/.test(ITEMS[+b.dataset.undo].what); ITEMS[+b.dataset.undo].undo(); changed(); renderGlobals(); if (reload) frame.contentWindow.location.reload(); });
  $("clearBtn").onclick = () => { if (!ITEMS.length) return; snap(); S = blank(); changed(); frame.contentWindow.location.reload(); };

  /* ---------- export ---------- */
  function exportText() {
    const g = S.globals, L = [];
    L.push(`Reading List design changes (from the design playground, ${new Date().toISOString().slice(0, 10)})`, "");
    const gl = [];
    if (g.theme) gl.push(`- Theme while designing: ${g.theme} (for reference; the theme stays a per-device setting)`);
    if (g.bodyFont) gl.push(`- Body font: ${g.bodyFont}`);
    if (g.headFont) gl.push(`- Heading font (h1–h3): ${g.headFont}`);
    if (g.baseSize) gl.push(`- Base text size: ${g.baseSize}px`);
    if (g.lineHeight) gl.push(`- Line height: ${g.lineHeight}`);
    for (const [k, v] of Object.entries(S.vars)) gl.push(`- Shared setting ${k}: ${v}`);
    if (gl.length) L.push("Global", ...gl, "");
    const rules = Object.entries(S.rules);
    if (rules.length) {
      L.push("Styles (selector, with what it was set on)", "```css");
      for (const [sel, p] of rules) {
        if (S.labels[sel]) L.push(`/* ${S.labels[sel]} */`);
        L.push(`${sel} {`, ...Object.entries(p).map(([k, v]) => k === "text-transform" && v === "title"
          ? `  text-transform: none;  /* + smart Title Case on the words themselves (CSS can't do it) */` : `  ${k}: ${v};`), "}");
      }
      L.push("```", "");
    }
    const t = S.ops.filter((o) => o.type === "text");
    if (t.length) L.push("Text", ...t.map((o) => `- “${o.from}” → “${o.text}”  (${o.all ? "everywhere it appears: " : ""}${o.sel})`), "");
    const m = S.ops.filter((o) => o.type !== "text");
    if (m.length) L.push("Arrangement", ...m.map((o) => o.type === "move"
      ? `- Move ${o.what} (${o.sel}) ${o.where.replace("beforebegin", "before").replace("afterend", "after").replace("afterbegin", "into the start of").replace("beforeend", "into the end of").replace("newline", "onto a new line below")} ${o.to} (${o.target})`
      : `- Add text “${o.text}” after ${o.target}`), "");
    if (L.length <= 2) L.push("No changes yet.");
    return L.join("\n");
  }
  $("exportBtn").onclick = async () => {
    const t = exportText(); $("exportText").value = t; $("exportDlg").hidden = false;
    try { await navigator.clipboard.writeText(t); } catch (e) {}
  };
  $("exportCopy").onclick = async () => { $("exportText").select(); try { await navigator.clipboard.writeText($("exportText").value); } catch (e) { document.execCommand("copy"); } };
  $("exportClose").onclick = () => { $("exportDlg").hidden = true; };

  /* ---------- panel tabs ---------- */
  function showPane(name) {
    document.querySelectorAll(".ptab").forEach((b) => b.classList.toggle("on", b.dataset.pane === name));
    document.querySelectorAll(".pane").forEach((p) => { p.hidden = p.dataset.pane !== name; });
    if (name === "global") renderGlobals();
  }
  document.querySelector(".ptabs").addEventListener("click", (e) => { const b = e.target.closest(".ptab"); if (b) showPane(b.dataset.pane); });
  renderChanges();
})();
