/* ============ COLUMN PICKER ============ */
// Every table can show or hide its columns from the ⋮ button in its first header cell.
// Choices are remembered per table by header label, and travel in library.json's settings
// (so the iPad matches the Mac). The first column, and any header marked data-lock or
// without a label (like the Reading List's buttons), always shows.
// Bookshelf, Currently Reading and the Perennial Shelf share the Bookshelf's columns and these defaults.
const BOOK_COLS_HIDDEN=["Original language","Subgenre","Author gender","Country of origin","Region of origin","Tags","Published","Days"];
const COL_DEFAULT_HIDDEN={library:BOOK_COLS_HIDDEN,reading:["Original language","Subgenre","Author gender","Country of origin","Tags","Published","Days","Status"],perennial:BOOK_COLS_HIDDEN,queue:["Published","Notes","Added"]};
function hiddenColsAll(){return {...(LIB_SET.hiddenColumns||{})};}
// Columns added after a library saved its choices start hidden there too; showing one saves a "+label" marker.
const COLS_ADDED=["Original language"];
function hiddenColsFor(key){const o=hiddenColsAll();if(!Array.isArray(o[key]))return new Set(COL_DEFAULT_HIDDEN[key]||[]);
  const s=new Set(o[key]);COLS_ADDED.forEach(l=>{if(!s.has("+"+l))s.add(l);});return s;}
function colHeads(table){
  const ths=table&&table.tHead&&table.tHead.rows[0]?[...table.tHead.rows[0].cells]:[];
  ths.forEach(th=>{if(th.dataset.col==null)th.dataset.col=th.textContent.replace(/[▲▼⋮]/g,"").trim();});
  return ths;
}
function colLocked(th,i){return !i||th.hasAttribute("data-lock")||th.hasAttribute("data-colanchor")||!th.dataset.col;}
// Apply the saved choices to `table` and give it a ⋮ button in the top-right corner of its box.
// Call after each time the table is drawn.
function colToggle(table,key){
  const ths=colHeads(table);if(!ths.length)return;
  const hid=hiddenColsFor(key),off=new Set();
  ths.forEach((th,i)=>{if(!colLocked(th,i)&&hid.has(th.dataset.col))off.add(i);});
  [...table.rows].forEach(r=>{if(r.cells.length!==ths.length)return;   // skip rows that span columns
    [...r.cells].forEach((c,i)=>c.classList.toggle("colhid",off.has(i)));});
  const shown=ths.filter((th,i)=>!off.has(i));ths.forEach(th=>th.classList.toggle("collast",th===shown[shown.length-1]));   // room for the ⋮ button
  if(table.closest(".booktable")){fitColumns(table);return;}   // book tables: a Columns button opens the menu
  // The button sits outside the scrolling box (.tablewrap), in a wrapper, so it stays put when the table scrolls sideways.
  const box=table.closest(".tablewrap")||table.parentElement;
  let host=box.parentElement;
  if(!host.classList.contains("colhost")){host=document.createElement("div");host.className="colhost";box.before(host);host.appendChild(box);}
  let b=host.querySelector(":scope>.colbtn");
  if(!b){b=document.createElement("button");
    b.type="button";b.className="colbtn";b.textContent="⋮";b.title="Show or hide columns";b.setAttribute("aria-label","Show or hide columns");
    b.onclick=e=>{e.stopPropagation();e.preventDefault();
      if(COL_MENU&&COL_MENU.btn===b){closeColMenu();return;}
      const t=host.querySelector("table");if(t)openColMenu(t,b.dataset.colkey,b);};   // the table may have been redrawn since
    host.appendChild(b);}
  b.dataset.colkey=key;
}
// Bookshelf: when the columns are wider than the window, the table scrolls sideways with Title frozen
// on the left; .hscroll adds a divider after the frozen column.
function fitColumns(table){
  const wrap=table.closest(".booktable");if(!wrap||!wrap.offsetParent)return;
  wrap.classList.toggle("hscroll",wrap.scrollWidth>wrap.clientWidth+1);
  moreRight(wrap);
  if(!wrap.dataset.scrollWired){wrap.dataset.scrollWired="1";wrap.addEventListener("scroll",()=>moreRight(wrap),{passive:true});}
}
// Fade the right edge while more columns are off to the right (Mac scroll bars stay hidden until used).
function moreRight(wrap){wrap.classList.toggle("more-right",wrap.scrollLeft+wrap.clientWidth<wrap.scrollWidth-2);}
let FIT_T=0;
window.addEventListener("resize",()=>{cancelAnimationFrame(FIT_T);FIT_T=requestAnimationFrame(()=>document.querySelectorAll(".booktable table").forEach(fitColumns));});
document.getElementById("colsBtn").onclick=e=>{const b=e.currentTarget;e.stopPropagation();
  if(COL_MENU&&COL_MENU.btn===b){closeColMenu();return;}
  openColMenu(document.querySelector("#tablewrap table"),currentView,b);};
let COL_MENU=null;
function closeColMenu(){if(!COL_MENU)return;COL_MENU.el.remove();
  document.removeEventListener("mousedown",COL_MENU.out,true);document.removeEventListener("keydown",COL_MENU.esc,true);COL_MENU=null;}
function openColMenu(table,key,btn){
  closeColMenu();
  const opts=colHeads(table).filter((th,i)=>!colLocked(th,i)).map(th=>th.dataset.col);
  const hid=hiddenColsFor(key);
  const m=document.createElement("div");m.className="colmenu";
  m.innerHTML=`<div class="colmenu-h">Columns</div>`+
    opts.map(l=>`<label><input type="checkbox" data-col="${escapeHtml(l)}"${hid.has(l)?"":" checked"}><span>${escapeHtml(l)}</span></label>`).join("")+
    `<div class="colmenu-btns"><button type="button" class="btn" data-colall>Show All</button>`+
    `<button type="button" class="btn" data-coldef title="The columns a new library starts with">Default</button></div>`;
  const save=()=>{const now=new Set([...m.querySelectorAll("input[data-col]")].filter(x=>!x.checked).map(x=>x.dataset.col));
    // keep choices for columns this table isn't showing right now
    hid.forEach(l=>{if(!opts.includes(l)&&!(l.startsWith("+")&&opts.includes(l.slice(1))))now.add(l);});
    COLS_ADDED.forEach(l=>{if(opts.includes(l)&&!now.has(l))now.add("+"+l);});
    const o=hiddenColsAll();o[key]=[...now];
    setLibSet("hiddenColumns",o);
    colToggle(table,key);saveDash();};
  m.addEventListener("change",save);
  m.querySelector("[data-colall]").onclick=()=>{m.querySelectorAll("input[data-col]").forEach(x=>x.checked=true);save();};
  m.querySelector("[data-coldef]").onclick=()=>{const o=hiddenColsAll();delete o[key];setLibSet("hiddenColumns",Object.keys(o).length?o:null);
    const d=hiddenColsFor(key);m.querySelectorAll("input[data-col]").forEach(x=>x.checked=!d.has(x.dataset.col));
    colToggle(table,key);saveDash();};
  document.body.appendChild(m);
  const r=btn.getBoundingClientRect(),w=m.offsetWidth,h=m.offsetHeight;
  m.style.left=Math.max(8,Math.min(r.right-w,innerWidth-w-8))+"px";   // right edge lines up with the button
  m.style.top=(r.bottom+4+h>innerHeight-8?Math.max(8,r.top-h-4):r.bottom+4)+"px";
  const out=e=>{if(!m.contains(e.target)&&e.target!==btn)closeColMenu();};
  const esc=e=>{if(e.key==="Escape"){e.stopPropagation();closeColMenu();btn.focus();}};
  document.addEventListener("mousedown",out,true);document.addEventListener("keydown",esc,true);
  COL_MENU={el:m,btn,out,esc};
  const first=m.querySelector("input");if(first)first.focus();
}
window.addEventListener("resize",closeColMenu);
window.addEventListener("scroll",e=>{if(COL_MENU&&!COL_MENU.el.contains(e.target))closeColMenu();},true);

/* ============ FEATURES ============
   Settings → Features turns tabs and parts of the app off, down to a plain Library list.
   Off only hides things: no data is removed, and turning a feature back on brings it all back.
   The list of what's off travels in library.json's settings, like the tab order. */
// page: the Page it shows or hides. needs: only available while that feature is on.
const FEATURE_DEFS=[
  {k:"dashboard",page:"dashboard",label:"Dashboard",desc:"Charts and summary tiles"},
  {k:"reading",page:"reading",label:"Currently Reading",desc:"Titles in progress"},
  {k:"queue",page:"queue",label:"Queue",desc:"Titles to read next"},
  {k:"perennial",page:"perennial",label:"Perennial Shelf",desc:"Titles to re-read, and the ★ Perennial button"},
  {k:"highlights",page:"highlights",label:"Highlights",desc:"Kindle import, added highlights, favorites and highlight tiles"},
  // Sub-features: listed under their parent, and only available while it's on.
  {k:"vocab",page:"vocab",label:"Vocabulary",desc:"Treat single-word highlights as vocabulary words, with definitions",needs:"highlights"},
  {k:"dedupe",label:"Smart de-duplication",desc:"Skip repeated passages on Kindle import, keeping the longest, and show Remove duplicates",needs:"highlights"},
  {k:"model",page:"model",label:"Model",desc:"The regression model used to estimate word count"},
  {k:"stats",label:"Library summary",desc:"The ribbon of summary statistics above the Bookshelf"},
  {k:"tags",label:"Tags",desc:"Searchable tags for titles"},
  {k:"notes",label:"Notes",desc:"Notes on titles, added in the book profile"},
];
function featuresOff(){return Array.isArray(LIB_SET.featuresOff)?LIB_SET.featuresOff.slice():[];}
function featureOn(k){
  const d=FEATURE_DEFS.find(x=>x.k===k);if(!d)return true;          // Library and anything unknown: always on
  return !featuresOff().includes(k)&&(!d.needs||featureOn(d.needs));
}
/* Page names: each library can rename its Pages (not add or remove them). The built-in name is kept on
   the button (data-name0) the first time, so clearing a custom name brings it back. */
function pageBtn(view){return document.querySelector(`.pages .page[data-view="${view}"]`);}
function builtInPageName(view){const b=pageBtn(view);if(!b)return view;if(!b.dataset.name0)b.dataset.name0=b.textContent.trim();return b.dataset.name0;}
function pageName(view){const n=LIB_SET.pageNames&&LIB_SET.pageNames[view];return n||builtInPageName(view);}
function applyPageNames(){document.querySelectorAll(".pages .page[data-view]").forEach(b=>{const v=b.dataset.view,n=pageName(v);if(b.textContent!==n)b.textContent=n;});}
function setPageName(view,name){
  const was=pageName(view),names={...(LIB_SET.pageNames||{})};name=String(name||"").trim().slice(0,40);
  if(!name||name===builtInPageName(view))delete names[view];else names[view]=name;
  setLibSet("pageNames",Object.keys(names).length?names:null);
  applyPageNames();renderFeatureSettings();saveDash();
  const now=pageName(view);if(now!==was)toast(`Renamed the ${was} Page to ${now}`);}
function pageOn(view){const d=FEATURE_DEFS.find(x=>x.page===view);return !d||featureOn(d.k);}
// Show or hide everything that depends on a feature. Safe to call any time.
function applyFeatures(){
  const root=document.documentElement;
  FEATURE_DEFS.forEach(d=>root.classList.toggle("off-"+d.k,!featureOn(d.k)));
  document.querySelectorAll(".pages .page[data-view]").forEach(t=>{t.hidden=!pageOn(t.dataset.view);});
  const q=document.getElementById("search");
  if(q)q.placeholder="Search title, author"+(featureOn("tags")?", tag":"")+(featureOn("notes")?", notes":"")+"…";
  if(!pageOn(currentView)){currentView="library";
    document.querySelectorAll(".pages .page").forEach(x=>x.classList.toggle("active",x.dataset.view==="library"));}
}
// Show a Page (if it's on), as selecting its button does
function showPage(v){if(!v||!pageOn(v)||!document.querySelector(`.pages .page[data-view="${v}"]`))return;currentView=v;
  document.querySelectorAll(".pages .page").forEach(x=>x.classList.toggle("active",x.dataset.view===v));}
function setFeature(k,on){
  const off=new Set(featuresOff());if(on)off.delete(k);else off.add(k);
  setLibSet("featuresOff",[...off]);
  applyFeatures();renderFeatureSettings();render();saveDash();   // saveDash: the choice is saved with the library
}
function renderFeatureSettings(){
  const host=document.getElementById("featureList");if(!host)return;
  const off=new Set(featuresOff());
  // A sub-feature keeps its own on/off while its parent is off: it's shown greyed out, as it will be when the parent comes back.
  const nameField=v=>`<input class="pagename" data-pagename="${v}" value="${escapeHtml(pageName(v))}" placeholder="${escapeHtml(builtInPageName(v))}" maxlength="40" aria-label="Name of the ${escapeHtml(builtInPageName(v))} Page" title="Select to rename this Page">`;
  const row=d=>{const blocked=d.needs&&!featureOn(d.needs),on=!off.has(d.k);
    if(d.page)return `<div class="featrow pagerow${d.needs?" sub":""}${blocked?" blocked":""}"><input type="checkbox" data-feat="${d.k}" aria-label="Show this Page"${on?" checked":""}${blocked?" disabled":""}>`+
      `<span>${nameField(d.page)}<span class="muted">${d.desc}</span></span></div>`;
    return `<label class="featrow${d.needs?" sub":""}${blocked?" blocked":""}"><input type="checkbox" data-feat="${d.k}"${on?" checked":""}${blocked?" disabled":""}>`+
      `<span><b>${d.label}</b><span class="muted">${d.desc}</span></span></label>`;};
  const withSubs=d=>row(d)+FEATURE_DEFS.filter(x=>x.needs===d.k).map(row).join("");
  const top=FEATURE_DEFS.filter(d=>!d.needs);
  host.innerHTML=`<div class="setlabel">Pages</div>`+
    `<div class="featrow pagerow"><input type="checkbox" checked disabled aria-label="Always shown"><span>${nameField("library")}<span class="muted">All titles · always on</span></span></div>`+
    top.filter(d=>d.page).map(withSubs).join("")+
    `<div class="setlabel" style="margin-top:14px">Page on launch</div>`+
    `<select id="startPageSel" class="setselect" aria-label="Page on launch">${[...new Set(["library",...getPageOrder()])].filter(pageOn)
      .map(v=>`<option value="${v}"${v===(pageOn(LIB_SET.startPage)&&LIB_SET.startPage||"library")?" selected":""}>${escapeHtml(pageName(v))}</option>`).join("")}</select>`+
    `<div class="setlabel" style="margin-top:14px">Details</div>`+top.filter(d=>!d.page).map(withSubs).join("");
  host.querySelectorAll("[data-feat]").forEach(x=>x.onchange=()=>setFeature(x.dataset.feat,x.checked));
  host.querySelector("#startPageSel").onchange=e=>{setLibSet("startPage",e.target.value==="library"?null:e.target.value);saveDash();};
  host.querySelectorAll("[data-pagename]").forEach(x=>{
    x.onchange=()=>setPageName(x.dataset.pagename,x.value);
    x.onkeydown=e=>{if(e.key==="Enter")x.blur();else if(e.key==="Escape"){x.value=pageName(x.dataset.pagename);x.blur();}};});
}
// Dashboard tiles that belong to a feature that's off are hidden (and left out of the tile gallery).
// The model's own charts go with the Model Page; "your reading vs training sample" is about your reading, so it stays.
const TILE_FEATURE={hlBooks:"highlights",randomHl:"highlights"};
function tileFeatureOn(type){const def=type&&WIDGETS[type];
  if(TILE_FEATURE[type])return featureOn(TILE_FEATURE[type]);
  return !(def&&def.group==="model")||featureOn("model");}

/* --- settings --- */
function openSettings(){
  setThemeAttr();
  // always open on the Theme tab
  document.querySelectorAll(".set-tab").forEach((x,i)=>x.classList.toggle("active",i===0));
  document.querySelectorAll(".set-pane").forEach(p=>{p.hidden = p.dataset.spane!=="theme";});
  catSel=null;
  renderLibraries(); renderFeatureSettings(); renderCatEditor();
  document.getElementById("settingsOverlay").classList.add("open");
}
function closeSettings(){document.getElementById("settingsOverlay").classList.remove("open");}
/* ----- category color picker ----- */
const CAT_GROUPS=()=>[["Genre",catList("genre")],["Subgenre",catList("subgenre")],
  ["Region",catList("region")],["Gender",catList("gender")]];
let catSel=null,catSelKind=null;   // the category whose color picker is open
/* ============ CATEGORY LISTS (Settings › Categories) ============ */
const CAT_KINDS=[["genre","Genres","New genre"],["subgenre","Subgenres","New subgenre"],["region","Regions of origin","New region"],["gender","Author genders","New gender"]];
function renderCatEditor(){
  const host=document.getElementById("catEditor");if(!host)return;
  host.innerHTML=CAT_KINDS.map(([k,label,ph])=>`<div class="catgroup"><label class="setlabel">${label}</label>
    <div class="catchips">${catList(k).map(v=>{const n=catUses(k,v),canX=!n&&!CAT_LOCKED.has(k+":"+v),sel=catSel===v&&catSelKind===k;
      return `<span class="catchip${canX?"":" nox"}${sel?" sel":""}">`+
        `<button type="button" class="catpick" data-pk="${k}" data-pv="${escapeHtml(v)}" aria-expanded="${sel}" title="${n?`${n} title${n===1?"":"s"}`:"Not used yet"} · select to change its color">`+
        `<span class="sw" style="background:${catColor(v)}"></span>${escapeHtml(v)} <span class="n">${n}</span></button>`+
        (canX?`<button class="catx" data-ck="${k}" data-cv="${escapeHtml(v)}" aria-label="Remove ${escapeHtml(v)}">×</button>`:"")+`</span>`;}).join("")}</div>
    ${catSelKind===k&&catSel?catPaletteHtml():""}
    <div class="hexrow"><input type="text" data-cadd="${k}" placeholder="${ph}" maxlength="40" style="flex:1"><button class="btn" data-caddbtn="${k}">Add</button></div></div>`).join("");
}
async function catChanged(msg){
  await persist();refreshCategoryPickers();render();renderCatEditor();
  if(msg)toast(msg);}
async function addCategory(k,v){
  v=(v||"").replace(/\s+/g," ").trim().slice(0,40);if(!v)return;
  const have=catList(k);if(have.some(x=>x.toLowerCase()===v.toLowerCase())){toast(`“${v}” is already in the list`);return;}
  if(!CATS)CATS={};if(!Array.isArray(CATS[k]))CATS[k]=catReg(k).slice();
  CATS[k].push(v);await catChanged(`Added “${v}”`);}
async function removeCategory(k,v){
  if(catUses(k,v)||CAT_LOCKED.has(k+":"+v))return;
  if(!CATS)CATS={};if(!Array.isArray(CATS[k]))CATS[k]=catReg(k).slice();
  CATS[k]=CATS[k].filter(x=>x!==v);
  await catChanged();
  toastUndo(`Removed “${v}”`,async()=>{if(!CATS[k].includes(v))CATS[k].push(v);await catChanged(`“${v}” restored`);});}
(function wireCatEditor(){
  const host=document.getElementById("catEditor");if(!host)return;
  host.addEventListener("click",e=>{
    const x=e.target.closest(".catx");if(x){removeCategory(x.dataset.ck,x.dataset.cv);return;}
    const pk=e.target.closest(".catpick");if(pk){const same=catSel===pk.dataset.pv&&catSelKind===pk.dataset.pk;
      catSel=same?null:pk.dataset.pv;catSelKind=same?null:pk.dataset.pk;renderCatEditor();return;}
    const sw=e.target.closest(".swatch[data-set]");if(sw){setCatColor(sw.dataset.set);return;}
    if(e.target.id==="catUseDefault"){clearCatColor();return;}
    if(e.target.id==="catPaletteClose"){catSel=catSelKind=null;renderCatEditor();return;}
    if(e.target.id==="catHexApply"){const v=document.getElementById("catHex").value.trim();
      if(/^#?[0-9a-fA-F]{6}$/.test(v))setCatColor(v[0]==="#"?v:"#"+v);else toast("Enter a 6-digit hex, e.g. #a6e3a1");return;}
    const a=e.target.closest("[data-caddbtn]");if(a){const inp=host.querySelector(`[data-cadd="${a.dataset.caddbtn}"]`);addCategory(a.dataset.caddbtn,inp&&inp.value);}});
  host.addEventListener("keydown",e=>{const inp=e.target.closest("[data-cadd]");
    if(inp&&e.key==="Enter"){e.preventDefault();addCategory(inp.dataset.cadd,inp.value);}});
  host.addEventListener("change",e=>{if(e.target.id==="catNative")setCatColor(e.target.value);});   // change, not input: the picker stays open while dragging
})();
// Perennial titles: highlight yellow (default), theme accent or none; text standard (default) or bold. Saved per library.
function perennialStyle(){const p=LIB_SET.perennialStyle||{};return {highlight:p.highlight||"yellow",bold:!!p.bold};}
function applyPerennialStyle(){const p=perennialStyle(),c=document.documentElement.classList;
  c.toggle("peren-accent",p.highlight==="accent");c.toggle("peren-nohl",p.highlight==="none");c.toggle("peren-bold",p.bold);
  const h=document.getElementById("perenHl"),t=document.getElementById("perenText");
  if(h)h.value=p.highlight;if(t)t.value=p.bold?"bold":"standard";}
function setPerennialStyle(){const h=document.getElementById("perenHl").value,b=document.getElementById("perenText").value==="bold";
  const p={};if(h!=="yellow")p.highlight=h;if(b)p.bold=true;
  setLibSet("perennialStyle",Object.keys(p).length?p:null);applyPerennialStyle();saveDash();}
// The color picker shown under a category list when one of its entries is selected (Settings › Categories).
function catPaletteHtml(){
  const cur=catColor(catSel), ov=getCatColors()[catSel];
  return `<div class="catpalette">
    <div class="pphead">Color for “${escapeHtml(catSel)}”
      <span style="float:right"><button class="btn ghost" id="catUseDefault" style="padding:2px 7px">Use Default</button>
      <button class="btn ghost" id="catPaletteClose" style="padding:2px 7px">Done</button></span></div>
    <div class="pplabel">Catppuccin (follows the theme)</div>
    <div class="swrow">${CPP_SWATCHES.map(n=>`<button class="swatch ${ov==='cat:'+n?'active':''}" title="${n}" data-set="cat:${n}" style="background:${cssVar('--'+n)}"></button>`).join("")}</div>
    <div class="pplabel">More colors</div>
    <div class="swrow">${EXTENDED_SWATCHES.map(h=>`<button class="swatch ${(ov||'').toLowerCase()===h?'active':''}" data-set="${h}" style="background:${h}"></button>`).join("")}</div>
    <div class="hexrow">
      <input type="color" class="nativecol" id="catNative" value="${/^#/.test(cur)?cur:'#888888'}" title="Custom color">
      <input type="text" id="catHex" placeholder="#rrggbb" value="${/^#/.test(cur)?cur:''}">
      <button class="btn" id="catHexApply">Apply Hex</button>
    </div></div>`;
}
function setCatColor(value){
  if(!catSel)return;
  const m=getCatColors(); m[catSel]=value; saveCatColors(m);
  renderCatEditor(); render();
}
function clearCatColor(){
  if(!catSel)return;
  const m=getCatColors(); delete m[catSel]; saveCatColors(m);
  renderCatEditor(); render();
}

