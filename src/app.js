
"use strict";
/* ============ CONFIG ============ */
const REGIONS=["North America","Western Europe","Eastern Europe","Asia Pacific","Latin America","Middle East","Africa"];
// Country -> region (seeded from your data, plus common extras)
const COUNTRY_REGION={
 "United States":"North America","Canada":"North America","Mexico":"Latin America",
 "United Kingdom":"Western Europe","Ireland":"Western Europe","France":"Western Europe","Germany":"Western Europe",
 "Spain":"Western Europe","Italy":"Western Europe","Portugal":"Western Europe","Netherlands":"Western Europe",
 "Belgium":"Western Europe","Switzerland":"Western Europe","Austria":"Western Europe","Sweden":"Western Europe",
 "Norway":"Western Europe","Denmark":"Western Europe","Finland":"Western Europe","Iceland":"Western Europe","Greece":"Western Europe",
 "Russia":"Eastern Europe","Poland":"Eastern Europe","Hungary":"Eastern Europe","Czech Republic":"Eastern Europe","Czechia":"Eastern Europe",
 "Ukraine":"Eastern Europe","Romania":"Eastern Europe","Bulgaria":"Eastern Europe","Serbia":"Eastern Europe","Croatia":"Eastern Europe",
 "China":"Asia Pacific","Japan":"Asia Pacific","India":"Asia Pacific","Australia":"Asia Pacific","New Zealand":"Asia Pacific",
 "Bangladesh":"Asia Pacific","Pakistan":"Asia Pacific","South Korea":"Asia Pacific","Korea":"Asia Pacific","Vietnam":"Asia Pacific",
 "Indonesia":"Asia Pacific","Thailand":"Asia Pacific","Philippines":"Asia Pacific","Taiwan":"Asia Pacific","Singapore":"Asia Pacific",
 "Israel":"Middle East","Lebanon":"Middle East","Palestine":"Middle East","Iran":"Middle East","Turkey":"Middle East",
 "Egypt":"Middle East","Saudi Arabia":"Middle East","Iraq":"Middle East","Syria":"Middle East",
 "Nigeria":"Africa","Somalia":"Africa","Kenya":"Africa","South Africa":"Africa","Ghana":"Africa","Zimbabwe":"Africa","Ethiopia":"Africa",
 "Chile":"Latin America","Colombia":"Latin America","Argentina":"Latin America","Brazil":"Latin America","Peru":"Latin America",
 "Cuba":"Latin America","Venezuela":"Latin America","Guatemala":"Latin America"
};
// Wikidata label normalization
const COUNTRY_ALIAS={"United States of America":"United States","People's Republic of China":"China",
 "Kingdom of the Netherlands":"Netherlands","Czech Republic":"Czechia"};
const SUBGENRES=["Fantasy","Sci-Fi","Literary Fiction","Satire","Horror","Thriller","Biography","History","Long Form","Policy","Politics & Society","Science"];
// Word-count model — log-log regression on PAGES, trained on exact word counts from
// Project Gutenberg full texts (ground truth), with page counts from Open Library
// (the same source the app auto-fills, so train & inference match).
//   words = exp(c) * pages^a
// 5-fold CV: median error ~18%, MAPE ~27%, R² ~0.75 (n=200).
// Notes: fiction vs nonfiction made no real difference on true data, so no genre term.
// The relationship is genuinely scattered (real variation in words/page + edition-level
// page-count noise). The user's own "actual" counts are audiobook-derived estimates that
// run ~13% lower, so they are treated as estimates, not ground truth.
const WORD_MODEL={a:1.056781, c:5.448192, mape:26.5, medape:17.6, r2:0.746, n:200,
  // other factors tried (Dec 2026, 50× repeated 5-fold CV): change in median error vs pages only. None helped.
  tested:[["Fiction or nonfiction",0.6],["Topic (history, science…)",1.4],["Author's region",0.2],["Publication year",0.4],["All of these",1.7]],
  est(pages,genre){if(!pages||pages<=0)return null;
    return Math.round(Math.exp(this.a*Math.log(pages)+this.c));}};

/* ============ STATE ============ */
let BOOKS=[];                 // array of book objects
let HL=[];                    // highlights: {id,key,title,author,type,text,page,location,added,source,fav}
let HL_SELECTED=null;         // Highlights view: selected title key (null = all titles)
let FAV=[];                   // durable favorite archive: [{sig,title,author,text,type,location,page,added,source,favedAt}] — survives Kindle re-imports & overwrites
let SUPPRESSED=[];            // hlSig() signatures of highlights the user removed as duplicates — skipped on future Kindle imports
let VOCAB_SELECTED=null;      // Vocabulary view: selected title key (null = all)
let NOTES=[];                 // book notes: [{id,key,title,author,text,added}], keyed by title like highlights
let EXTRA={};                 // top-level keys this version doesn't know, written back unchanged
let QUEUE=[];                 // reading list: books to read next (not in the library until started)
let ALIASES={};               // Kindle title → library title (normalized key → title), for books Kindle names differently
let DEFS={};                  // cached word definitions {wordLower:{ok,def,pos}} — persisted so they're offline after first fetch
let HL_UPDATED=null;          // ISO timestamp highlights were last changed (any source)
let DATA_UPDATED=null;        // ISO timestamp shown in the "Updated …" pill (= last DATA edit, not import/open)
let LIB_UPDATED=null;         // canonical "data last modified" — only bumped on real edits, round-trips in the file
function touchData(){LIB_UPDATED=DATA_UPDATED=new Date().toISOString();}  // call whenever book/highlight data changes
let LIB_NAME=null;            // active library's display name (shown as the app title)
let DATA_LOADED=false;        // true once a real library is in memory — Mac app never saves before this
let fileHandle=null;          // FileSystemFileHandle when connected
let sortKey="id", sortDir=-1; // default newest first
let currentView="library";
const supportsFS = "showOpenFilePicker" in window;
const LS_KEY="readingListData", IDB_DB="readingListDB";
// Native (Tauri) shell detection — dormant in normal browsers
const isNative = !!(window.__TAURI__ && window.__TAURI__.core);
function tauriInvoke(cmd,args){return window.__TAURI__.core.invoke(cmd,args);}

/* ============ IndexedDB for file handle persistence ============ */
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open(IDB_DB,1);
  r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function idbSet(k,v){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction("kv","readwrite");
  t.objectStore("kv").put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});}
async function idbGet(k){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction("kv","readonly");
  const rq=t.objectStore("kv").get(k);rq.onsuccess=()=>res(rq.result);rq.onerror=()=>rej(rq.error);});}

/* ============ DATA LOAD / SAVE ============ */
function nextId(){return BOOKS.reduce((m,b)=>Math.max(m,b.id||0),0)+1;}
// Load both books and highlights from a library JSON string, setting globals.
function loadData(text){const o=JSON.parse(text);
  BOOKS=Array.isArray(o)?o:(o.books||[]);
  HL=(o&&!Array.isArray(o)&&Array.isArray(o.highlights))?o.highlights:[];
  HL_UPDATED=(o&&!Array.isArray(o)&&o.highlightsUpdated)||null;
  LIB_NAME=(o&&!Array.isArray(o)&&o.name)||null;
  // "last updated" = when the DATA last changed (prefer updatedAt; fall back for older files)
  LIB_UPDATED=(o&&!Array.isArray(o)&&(o.updatedAt||o.exportedAt||o.highlightsUpdated))||null;
  DATA_UPDATED=LIB_UPDATED;
  FAV=(o&&!Array.isArray(o)&&Array.isArray(o.favorites))?o.favorites:[];
  SUPPRESSED=(o&&!Array.isArray(o)&&Array.isArray(o.suppressed))?o.suppressed:[];
  QUEUE=(o&&!Array.isArray(o)&&Array.isArray(o.queue))?o.queue:[];
  NOTES=(o&&!Array.isArray(o)&&Array.isArray(o.bookNotes))?o.bookNotes:[];
  EXTRA={};if(o&&!Array.isArray(o))Object.keys(o).forEach(k=>{if(!LIB_KEYS.has(k))EXTRA[k]=o[k];});
  migrateReadingNotes();
  ALIASES=(o&&!Array.isArray(o)&&o.titleAliases&&typeof o.titleAliases==="object")?o.titleAliases:{};
  DEFS=(o&&!Array.isArray(o)&&o.definitions&&typeof o.definitions==="object")?o.definitions:{};
  if(o&&!Array.isArray(o)&&o.dashboard&&(Array.isArray(o.dashboard.pages)||Array.isArray(o.dashboard.widgets)))setBoardRoot("dashboard",o.dashboard);
  if(o&&!Array.isArray(o)&&o.modelBoard&&Array.isArray(o.modelBoard.pages))setBoardRoot("model",o.modelBoard); // else keep the current layout
  if(o&&!Array.isArray(o)&&o.settings&&typeof o.settings==="object")applyFileSettings(o.settings); // else keep this device's
  DATA_LOADED=true;
  // re-apply the ★ flag to any current highlight whose content matches an archived favorite
  // (so favorites survive Kindle re-imports that create fresh highlight objects with the same text)
  const favSigs=new Set(FAV.map(f=>f.sig));
  HL.forEach(h=>{ h.fav=favSigs.has(hlSig(h)); });
  return BOOKS;}
// Older files kept one note per reading (book.notes). Each becomes its own note in the list.
function migrateReadingNotes(){
  BOOKS.forEach(b=>{if(!("notes" in b))return;
    const t=typeof b.notes==="string"?b.notes.trim():"";
    if(t&&!NOTES.some(n=>n.key===hlKey(b)&&n.text===t))
      NOTES.push({id:genId(),key:hlKey(b),title:b.title,author:authorName(b),text:t,added:b.dateFinished||b.dateStarted||null});
    delete b.notes;});
}
function fmtUpdated(ts){
  if(!ts)return"";
  const d=new Date(ts); if(isNaN(d))return"";
  return d.toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
}
// Show the active library's name as the title (falls back to a sensible default).
function updateBrand(){
  const el=document.getElementById("brandName"); if(!el)return;
  el.textContent=LIB_NAME||"My Library";
}

async function init(){
  // 0) Native Mac app: read library.json straight from the iCloud folder
  // Never fall back to a browser copy or the starter list here: either could be stale, and the
  // next edit would save it over the real library. Show the problem and keep saving off instead.
  if(isNative){
    let t;
    try{t=await tauriInvoke("read_library");}
    catch(e){showLoadError("Couldn’t read library.json: "+e);return;}
    if(!t||!t.trim()){showLoadError("library.json is missing or empty in your iCloud “Reading List App” folder.");return;}
    try{loadData(t);}catch(e){showLoadError("library.json is damaged and couldn’t be opened ("+e+")");return;}
    setStatus("native");return;
  }
  // 1) Try a previously connected file handle (desktop)
  if(supportsFS){
    try{
      const h=await idbGet("fileHandle");
      if(h){const perm=await h.queryPermission({mode:"readwrite"});
        if(perm==="granted"){fileHandle=h;await loadFromFile();return;}
      }
    }catch(e){}
  }
  // 2) localStorage copy from this browser
  const ls=localStorage.getItem(LS_KEY);
  if(ls){try{const o=JSON.parse(ls),bs=Array.isArray(o)?o:o.books,hs=Array.isArray(o)?[]:o.highlights;
    if((bs&&bs.length)||(hs&&hs.length)){loadData(ls);setStatus("local");return;}}catch(e){}}
  // 3) embedded starter library
  try{loadData(shiftDemo(document.getElementById("seed").textContent));}catch(e){BOOKS=[];HL=[];}
  setStatus("seed");
}
function shiftDemo(text){
  let o;try{o=JSON.parse(text);}catch(e){return text;}
  if(!o||Array.isArray(o)||!o.demoAnchor||!Array.isArray(o.books))return text;
  const a=new Date(o.demoAnchor+"T12:00:00"),now=new Date();now.setHours(12,0,0,0);
  const days=Math.round((now-a)/864e5);delete o.demoAnchor;if(days<=0)return JSON.stringify(o);
  const mv=d=>{if(!d)return d;const x=new Date(d.slice(0,10)+"T12:00:00");x.setDate(x.getDate()+days);   // keeps any time part
    return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`+d.slice(10);};
  o.books.forEach(b=>{b.dateStarted=mv(b.dateStarted);b.dateFinished=mv(b.dateFinished);
    const d=b.dateFinished||b.dateStarted;if(d)b.year=+d.slice(0,4);});
  (o.highlights||[]).forEach(h=>{h.added=mv(h.added);});
  if(o.highlightsUpdated)o.highlightsUpdated=mv(o.highlightsUpdated);
  return JSON.stringify(o);
}
function showLoadError(msg){
  BOOKS=[];HL=[];
  setStatus("error",msg.replace(/[.\s]*$/,".")+" Nothing will be saved until it opens. Use ↻ Load latest to try again;"+
    " backups are in the archive folder.");
  toast("⚠ Couldn’t load your library — saving is paused");
}
async function loadFromFile(){
  const f=await fileHandle.getFile();const t=await f.text();
  loadData(t);setStatus("live");
}
const LIB_KEYS=new Set(["schemaVersion","name","updatedAt","exportedAt","books","highlights","highlightsUpdated","bookNotes","favorites",
  "suppressed","titleAliases","queue","definitions","dashboard","modelBoard","settings"]);
function serialize(){return JSON.stringify({...EXTRA,schemaVersion:1,name:LIB_NAME||undefined,
  updatedAt:LIB_UPDATED||new Date().toISOString(),    // when data last changed (round-trips; not bumped by save/import alone)
  exportedAt:new Date().toISOString(),                // when this file was written (save/export time)
  books:BOOKS,highlights:HL,highlightsUpdated:HL_UPDATED,bookNotes:NOTES,favorites:FAV,suppressed:SUPPRESSED,titleAliases:ALIASES,queue:QUEUE,definitions:DEFS,
  dashboard:boardRoot("dashboard")||undefined,modelBoard:boardRoot("model")||undefined,
  settings:fileSettings()},null,2);}
// Tab order and category colors travel with library.json (so the iPad gets the Mac's), and are cached
// in localStorage, where the rest of the app reads them. Color theme stays per device.
function fileSettings(){const s={};
  try{const t=JSON.parse(localStorage.getItem(TABS_ORDER_KEY));if(Array.isArray(t))s.tabOrder=t;}catch(e){}
  try{const c=JSON.parse(localStorage.getItem(CAT_KEY));if(c&&typeof c==="object"&&!Array.isArray(c))s.catColors=c;}catch(e){}
  const hc=hiddenColsAll();if(Object.keys(hc).length)s.hiddenColumns=hc;
  const fo=featuresOff();if(fo.length)s.featuresOff=fo;
  return Object.keys(s).length?s:undefined;}
function applyFileSettings(s){
  try{
    if(Array.isArray(s.tabOrder)){localStorage.setItem(TABS_ORDER_KEY,JSON.stringify(s.tabOrder));applyTabOrder();}
    if(s.catColors&&typeof s.catColors==="object"&&!Array.isArray(s.catColors))localStorage.setItem(CAT_KEY,JSON.stringify(s.catColors));
    if(s.hiddenColumns&&typeof s.hiddenColumns==="object"&&!Array.isArray(s.hiddenColumns))localStorage.setItem(COLS_KEY,JSON.stringify(s.hiddenColumns));
    // a file saved before features could be turned off has none off; keep this device's choice then
    if(Array.isArray(s.featuresOff)){localStorage.setItem(FEAT_KEY,JSON.stringify(s.featuresOff));applyFeatures();}
  }catch(e){}}   // a settings problem must never block loading the library

async function persist(){
  if(DASH_SAVE_T){clearTimeout(DASH_SAVE_T);DASH_SAVE_T=null;}   // this save includes any pending layout change
  const data=serialize();
  try{localStorage.setItem(LS_KEY,data);}catch(e){}  // mirror locally; never let a storage error block the save/status
  if(isNative){
    if(!DATA_LOADED)return;   // load failed: save nothing and keep the load error on screen
    try{await tauriInvoke("write_library",{contents:data});setStatus("native");}
    catch(e){setStatus("error","Your last change wasn’t saved to iCloud ("+e+"). It will try again with your next change.");
      toast("⚠ Not saved to iCloud");}
    return;
  }
  if(fileHandle){
    try{const w=await fileHandle.createWritable();await w.write(data);await w.close();
      setStatus("live");toast("Saved to library.json");return;}
    catch(e){setStatus("local");toast("Couldn’t save to your file. Changes are kept in this browser.");return;}
  }
  setStatus("local");
}

async function connectFile(){
  if(!supportsFS){toast("This browser can’t save to a file. Use Export to save your library.");return;}
  try{
    const [h]=await window.showOpenFilePicker({types:[{description:"JSON",accept:{"application/json":[".json"]}}]});
    fileHandle=h;await idbSet("fileHandle",h);
    // If the chosen file already has books, ask which to keep
    const f=await h.getFile();const txt=(await f.text()).trim();
    let fileObj=null,fileBooks=[];try{fileObj=txt?JSON.parse(txt):null;fileBooks=Array.isArray(fileObj)?fileObj:(fileObj&&fileObj.books)||[];}catch(e){}
    const useFile=()=>{BOOKS=fileBooks;HL=(fileObj&&!Array.isArray(fileObj)&&Array.isArray(fileObj.highlights))?fileObj.highlights:[];};
    if(fileBooks.length && BOOKS.length && fileBooks.length!==BOOKS.length){
      if(confirm(`This file has ${fileBooks.length} books, but ${BOOKS.length} are open now.\n\nOK: open the file’s books.\nCancel: keep what’s open and save it to the file.`)){useFile();}
    }else if(fileBooks.length){useFile();}
    await persist();render();
    toast("Connected. Changes now save automatically.");
  }catch(e){if(e.name!=="AbortError")toast("Connect cancelled");}
}

function setStatus(mode,detail){
  const dot=document.getElementById("statusDot"),txt=document.getElementById("statusText");
  const help=document.getElementById("syncHelp");
  dot.className="dot";
  if(mode==="error"){dot.classList.add("error");txt.textContent="⚠ Not saving";
    help.style.display="block";help.textContent=detail||"";return;}
  if(mode==="native"){dot.classList.add("live");txt.textContent="Saving to iCloud";help.style.display="none";
    document.getElementById("connectBtn").style.display="none";return;}
  if(mode==="live"){dot.classList.add("live");txt.textContent="Saving to file";help.style.display="none";
    document.getElementById("connectBtn").style.display="none";}
  else if(mode==="local"){
    // Once a real library is loaded (e.g. Imported on iPad), show WHEN it was last updated
    // instead of "Local copy"/"Starter library" — clearer that your data is in.
    if(DATA_UPDATED){txt.textContent="Updated "+fmtUpdated(DATA_UPDATED);}
    else txt.textContent="Saved in this browser";
    help.style.display="block";
    help.innerHTML = supportsFS
      ? "Changes are saved in this browser only. Click <b>🔗 Connect file</b> and choose your <code>library.json</code> to save there instead."
      : "Changes are saved in this browser only. To move them to your Mac, use <b>Export</b> here and <b>Import</b> there.";}
  else{dot.classList.add("local");
    if(DATA_UPDATED){txt.textContent="Updated "+fmtUpdated(DATA_UPDATED);}
    else txt.textContent="Sample library";
    help.style.display="block";
    help.innerHTML=supportsFS
      ? "This is a sample library. Click <b>🔗 Connect file</b> to open your own <code>library.json</code>."
      : "This is a sample library. Use <b>Import</b> to open your own <code>library.json</code>.";}
  if(/\(demo\)\s*$/i.test(LIB_NAME||"")){txt.textContent="Demo data";help.style.display="block";
    help.innerHTML=`<b>You’re looking at demo data:</b> ${BOOKS.length} public-domain books from Project Gutenberg, with sample reading dates and highlights. `+
      (supportsFS?"Click <b>🔗 Connect file</b> or <b>Import</b>":"Use <b>Import</b>")+" to open your own <code>library.json</code>.";}
}

/* ============ IMPORT / EXPORT ============ */
const supportsDir = "showDirectoryPicker" in window;
function downloadJson(data,name){
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download=name;a.click();URL.revokeObjectURL(a.href);
}
function nowStamp(){const d=new Date(),p=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;}
async function getProjectDir(){
  try{const h=await idbGet("dirHandle");
    if(h){let p=await h.queryPermission({mode:"readwrite"});if(p!=="granted")p=await h.requestPermission({mode:"readwrite"});
      if(p==="granted")return h;}}catch(e){}
  try{const h=await window.showDirectoryPicker({mode:"readwrite",id:"readingList"});await idbSet("dirHandle",h);return h;}
  catch(e){return null;}
}
let pendingDir=null;
async function doExport(){
  if(isNative){ // Mac app already auto-saves; this prompt is mainly for archiving a copy
    pendingDir="native";
    document.getElementById("exportMsg").innerHTML=
      `Your library already saves to iCloud automatically. Save it now`+
      ` (<b>${BOOKS.length}</b> books, <b>${HL.length}</b> highlights)?`;
    document.getElementById("archiveChk").checked=false;
    document.getElementById("exportOverlay").classList.add("open");return;}
  if(!supportsDir){ // Firefox/Safari: download to Downloads (then copy into the folder)
    downloadJson(serialize(),"library.json");
    toast("Downloaded library.json. Replace the one in your Reading List folder with it.");return;}
  const dir=await getProjectDir();
  if(!dir){toast("Allow folder access to save here");return;}
  pendingDir=dir;
  document.getElementById("exportMsg").innerHTML=
    `Save this library (<b>${BOOKS.length}</b> books, <b>${HL.length}</b> highlights) to `+
    `<code>library.json</code> in <b>${escapeHtml(dir.name)}</b>? This replaces the file there.`;
  document.getElementById("archiveChk").checked=false;
  document.getElementById("exportOverlay").classList.add("open");
}
async function confirmExport(){
  const dir=pendingDir;if(!dir)return;
  const data=serialize(), archive=document.getElementById("archiveChk").checked;
  if(dir==="native"){
    if(!DATA_LOADED){toast("No library is open, so there’s nothing to save");return;}
    try{await tauriInvoke("write_library",{contents:data});
      if(archive)await tauriInvoke("archive_library",{name:`library-${nowStamp()}.json`});
      document.getElementById("exportOverlay").classList.remove("open");
      toast(archive?"Saved · previous copy archived":"Saved to library.json");}
    catch(e){toast("Couldn't save to the folder");}
    return;
  }
  try{
    if(archive){
      const adir=await dir.getDirectoryHandle("archive",{create:true});
      const fh=await adir.getFileHandle(`library-${nowStamp()}.json`,{create:true});
      const w=await fh.createWritable();await w.write(data);await w.close();
    }
    const libfh=await dir.getFileHandle("library.json",{create:true});
    const w=await libfh.createWritable();await w.write(data);await w.close();
    fileHandle=libfh;await idbSet("fileHandle",libfh);localStorage.setItem(LS_KEY,data);setStatus("live");
    document.getElementById("exportOverlay").classList.remove("open");
    toast(archive?"Saved · previous copy archived":"Saved to library.json");
  }catch(e){toast("Couldn’t save to the folder");}
}
function doImport(){document.getElementById("fileInput").click();}
async function loadLatest(){
  if(isNative){
    // Live-load shell: a full reload re-fetches the latest Reading List.html AND library.json from
    // iCloud, so this pulls in both app updates and data changes in one go.
    try{location.reload();return;}catch(e){}
    try{const t=await tauriInvoke("read_library");
      if(t&&t.trim()){loadData(t);render();toast("Loaded latest from iCloud");}else toast("No saved library found");}
    catch(e){toast("Couldn't read the file");}
    return;
  }
  if(fileHandle){
    try{await loadFromFile();render();toast("Loaded latest");}catch(e){toast("Couldn't read the file");}
    return;
  }
  doImport();   // iPad / unconnected browser: pick library.json from iCloud
}

/* ============ LIBRARIES (named snapshots in Libraries/) ============ */
async function projectDirQuiet(){   // returns granted dir handle without prompting (Chrome)
  try{const h=await idbGet("dirHandle"); if(h&&(await h.queryPermission({mode:"readwrite"}))==="granted")return h;}catch(e){}
  return null;
}
async function libsDir(prompt){
  const dir=prompt?await getProjectDir():await projectDirQuiet();
  if(!dir)return null;
  try{return await dir.getDirectoryHandle("Libraries",{create:true});}catch(e){return null;}
}
async function listLibraries(){
  if(isNative){try{return await tauriInvoke("list_libraries");}catch(e){return [];}}
  if(supportsDir){const d=await libsDir(false); if(!d)return "noaccess";
    try{const out=[];for await(const [n,h] of d.entries()){if(h.kind==="file"&&n.endsWith(".json"))out.push(n.replace(/\.json$/,""));}return out.sort();}catch(e){return [];}}
  return null;   // Safari/Firefox: can't browse a folder
}
// Low-level snapshot file I/O (works for native + Chrome dir handle; no-ops elsewhere).
async function libRead(name){
  if(isNative){try{return await tauriInvoke("read_named_library",{name});}catch(e){return null;}}
  if(supportsDir){const d=await libsDir(false); if(!d)return null;
    try{return await (await (await d.getFileHandle(name+".json")).getFile()).text();}catch(e){return null;}}
  return null;
}
async function libWrite(name,contents){
  if(isNative){try{await tauriInvoke("save_named_library",{name,contents});}catch(e){}return;}
  if(supportsDir){const d=await libsDir(false); if(d){try{const fh=await d.getFileHandle(name+".json",{create:true});
    const w=await fh.createWritable();await w.write(contents);await w.close();}catch(e){}}}
}
async function libRemove(name){
  if(isNative){try{await tauriInvoke("delete_named_library",{name});}catch(e){}return;}
  if(supportsDir){const d=await libsDir(false); if(d){try{await d.removeEntry(name+".json");}catch(e){}}}
}
// When the active library is renamed, rename its matching saved snapshot too (keep its data; just
// update the file name + the `name` inside) so the Libraries list and reload stay in sync.
async function renameSnapshot(oldName,newName){
  try{
    if(!oldName||!newName||oldName===newName)return;
    const libs=await listLibraries();
    if(!Array.isArray(libs)||!libs.includes(oldName)||libs.includes(newName))return;
    const text=await libRead(oldName); if(!text)return;
    let o; try{o=JSON.parse(text);}catch(e){return;}
    if(o&&typeof o==="object"&&!Array.isArray(o))o.name=newName;
    await libWrite(newName,JSON.stringify(o,null,2));
    await libRemove(oldName);
    const ov=document.getElementById("settingsOverlay");
    if(ov&&ov.classList.contains("open"))renderLibraries();
  }catch(e){}
}
// Auto-backup safety net: drop a timestamped copy into archive/ at most ~once every 12h, on launch.
// Guarantees recent restore points even during normal use, so a bad overwrite is always recoverable.
async function maybeAutoBackup(){
  try{
    if(!(BOOKS&&BOOKS.length))return;
    if(!(isNative||fileHandle||supportsDir))return;          // only where we can actually write the file
    const last=+(localStorage.getItem("rlLastBackup")||0);
    if(Date.now()-last < 12*3600*1000)return;                 // throttle
    await archiveCurrent();
    localStorage.setItem("rlLastBackup",String(Date.now()));
  }catch(e){}
}
async function archiveCurrent(){    // snapshot the active library before a swap
  const name=`library-${nowStamp()}.json`;
  try{
    if(isNative){await tauriInvoke("archive_library",{name});return;}
    if(supportsDir){const dir=await projectDirQuiet(); if(dir){const a=await dir.getDirectoryHandle("archive",{create:true});
      const fh=await a.getFileHandle(name,{create:true});const w=await fh.createWritable();await w.write(serialize());await w.close();}}
  }catch(e){}
}
async function snapshotLibrary(name){   // silently write current active to Libraries/<name>
  const data=serialize();
  try{
    if(isNative){await tauriInvoke("save_named_library",{name,contents:data});}
    else if(supportsDir){const d=await libsDir(false); if(d){const fh=await d.getFileHandle(name+".json",{create:true});const w=await fh.createWritable();await w.write(data);await w.close();}}
  }catch(e){}
}
async function loadLibrary(name){
  let text=null;
  try{
    if(isNative)text=await tauriInvoke("read_named_library",{name});
    else if(supportsDir){const d=await libsDir(true); if(!d)return; text=await (await (await d.getFileHandle(name+".json")).getFile()).text();}
  }catch(e){}
  if(!text||!text.trim()){toast("Couldn't read that library");return;}
  if((BOOKS&&BOOKS.length) && name!=="Previous library"){
    if(LIB_NAME && LIB_NAME!==name) await snapshotLibrary(LIB_NAME); // keep the library you're LEAVING current (incl. highlights)
    await snapshotLibrary("Previous library");   // so you can always switch back
    await archiveCurrent();                       // + timestamped backup
  }
  // Prefer the name stored INSIDE the file; fall back to the filename only if it has none.
  loadData(text); if(!LIB_NAME)LIB_NAME=name; await persist(); render(); renderLibraries();
  toast(`Loaded “${LIB_NAME}”`);
}
async function saveLibraryAs(name){
  name=(name||"").replace(/[\/\\:]/g,"").trim(); if(!name){toast("Enter a name");return;}
  const data=serialize();
  try{
    if(isNative){await tauriInvoke("save_named_library",{name,contents:data});}
    else if(supportsDir){const d=await libsDir(true); if(!d)return;
      const fh=await d.getFileHandle(name+".json",{create:true});const w=await fh.createWritable();await w.write(data);await w.close();}
    else{downloadJson(data,name+".json");toast(`Downloaded ${name}.json. Move it into your Libraries folder to switch to it later.`);return;}
  }catch(e){toast("Couldn't save");return;}
  LIB_NAME=name; await persist(); updateBrand();
  toast(`Saved “${name}”`); document.getElementById("libName").value=""; renderLibraries();
}
async function renderLibraries(){
  const sel=document.getElementById("libSelect"); if(!sel)return;
  const ren=document.getElementById("libRenameInput");
  const msg=document.getElementById("libMsg");
  const loadBtn=document.getElementById("libLoadBtn");
  if(ren)ren.value=LIB_NAME||"My Library";
  const names=await listLibraries();
  const setSwitch=(enabled,note)=>{sel.disabled=!enabled;if(loadBtn)loadBtn.disabled=!enabled;if(msg)msg.innerHTML=note||"";};
  if(names===null){                       // Safari/Firefox: no folder browsing
    sel.innerHTML=""; setSwitch(false,
      `This browser can’t show saved libraries. Use <b>⬆ Import</b> to open one; <b>Save as</b> downloads a copy.`);
    return;
  }
  if(names==="noaccess"){                  // Chrome: folder not yet granted
    sel.innerHTML=""; setSwitch(false,`<button class="btn" id="libEnable" style="padding:4px 10px">Show saved libraries…</button>`);
    const b=document.getElementById("libEnable"); if(b)b.onclick=async()=>{await libsDir(true);renderLibraries();};
    return;
  }
  if(!names.length){
    sel.innerHTML=""; setSwitch(false,`No saved libraries yet. Use <b>Save as</b> above to make one.`);
    return;
  }
  sel.innerHTML=names.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if(LIB_NAME&&names.includes(LIB_NAME))sel.value=LIB_NAME;   // preselect the current library
  setSwitch(true,"");
}
document.getElementById("fileInput").addEventListener("change",e=>{
  const f=e.target.files[0];if(!f)return;const r=new FileReader();
  r.onload=async()=>{try{await archiveCurrent();   // back up what we're about to replace
    loadData(r.result);persist();render();toast(`Imported ${BOOKS.length} books`);}
    catch(err){toast("Couldn't read that file");}};
  r.readAsText(f);e.target.value="";
});

/* ============ DERIVED / STATS ============ */
// Every word count is the model's estimate from page count (trained on Gutenberg books), so all
// figures are consistent. Old stored counts (wordsActual) stay in library.json but are not used.
function wordsOf(b){return WORD_MODEL.est(b.pages) || 0;}
function daysOf(b){
  if(b.dateStarted&&b.dateFinished){
    const d=Math.round((new Date(b.dateFinished)-new Date(b.dateStarted))/864e5)+1;
    return d>0?d:null;
  }
  return (typeof b.days==="number"&&b.days>0)?b.days:null;
}
let TITLE_COUNTS={};
function normTitle(s){return (s||"").trim().toLowerCase();}
function timesRead(b){const t=normTitle(b.title);return t?(TITLE_COUNTS[t]||1):1;}
// Reading year, computed live & consistently: finish year, else start year, else stored value.
function yearOf(b){return b.dateFinished?+String(b.dateFinished).slice(0,4)
  :(b.dateStarted?+String(b.dateStarted).slice(0,4):(b.year||""));}
function bookKey(b){return `${normTitle(b.title)}|${normTitle(b.authorFirst)}|${normTitle(b.authorLast)}`;}
/* ----- highlights (keyed by normalized title, shared across re-reads) ----- */
function hlKey(b){return normTitle(b.title);}
function bareTitle(s){return normTitle(s).split(":")[0].trim();}
// Match highlights to a book even if the book's subtitle was split off
// (Kindle stores the full "Title: Subtitle", our title may be just "Title").
// The small source / page / location line under a highlight (Highlights tab and the book dialog).
const hlMeta=h=>`<span class="hl-src ${h.source}">${h.source==="kindle"?"Kindle":h.source==="gutenberg"?"Gutenberg":"Manual"}</span>`+
    (h.location?` · loc ${escapeHtml(h.location)}`:h.page?` · p ${escapeHtml(h.page)}`:"")+(h.type==="note"?" · note":"");
function highlightsFor(b){
  const full=normTitle(b.title);
  const withSub=b.subtitle?normTitle(b.title+": "+b.subtitle):null;
  const bare=bareTitle(b.title);
  return HL.filter(h=>{const k=h.key||normTitle(h.title);
    return k===full || (withSub&&k===withSub) || bareTitle(h.title||k)===bare;});
}
// Highlight counts for a whole table at once: scanning every highlight for every row grows with
// books × highlights (seconds at a few thousand books), so render() indexes them once and looks counts up.
// Same matching rules as highlightsFor().
let HL_IDX=null;
function buildHlIndex(){
  const byKey=new Map(),byBare=new Map(),add=(m,k,i)=>{const a=m.get(k);if(a)a.push(i);else m.set(k,[i]);};
  HL.forEach((h,i)=>{const k=h.key||normTitle(h.title);add(byKey,k,i);add(byBare,bareTitle(h.title||k),i);});
  return {byKey,byBare};
}
function countHighlights(b){
  if(!HL_IDX)return highlightsFor(b).length;
  const full=normTitle(b.title),withSub=b.subtitle?normTitle(b.title+": "+b.subtitle):null;
  const lists=[HL_IDX.byKey.get(full),withSub&&HL_IDX.byKey.get(withSub),HL_IDX.byBare.get(bareTitle(b.title))].filter(Boolean);
  if(lists.length===1)return lists[0].length;
  return new Set(lists.flat()).size;
}
function genId(){return "m"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
function addManualHighlights(book,texts){
  const today=new Date().toISOString().slice(0,10);
  texts.forEach(t=>HL.push({id:genId(),key:hlKey(book),title:book.title,
    author:[book.authorFirst,book.authorLast].filter(Boolean).join(" "),
    type:"highlight",text:t,page:null,location:null,added:today,source:"manual"}));
  HL_UPDATED=new Date().toISOString();touchData();persist();
}
function deleteHighlight(id){HL=HL.filter(h=>h.id!==id);HL_UPDATED=new Date().toISOString();touchData();persist();}
// Move a title's highlights to a new title. Their content signatures include the title, so the
// favorites archive and the removed-duplicates list follow them, and the old title becomes an alias
// so a later Kindle import files its highlights under the new title instead of re-adding them.
function moveHighlightsToTitle(oldKey,newTitle){
  const newKey=normTitle(newTitle); if(!oldKey||oldKey===newKey)return;
  const remap=new Map(),oldTitles=new Set();
  HL.forEach(h=>{if((h.key||normTitle(h.title))!==oldKey)return;
    const a=hlSig(h); oldTitles.add(normTitle(h.title)); h.key=newKey; h.title=newTitle; remap.set(a,hlSig(h));});
  const swap=s=>remap.get(s)||(s.startsWith(oldKey+"|")?newKey+s.slice(oldKey.length):s);
  FAV.forEach(f=>{const n=swap(f.sig); if(n!==f.sig){f.sig=n;f.title=newTitle;}});
  SUPPRESSED=SUPPRESSED.map(swap);
  Object.keys(ALIASES).forEach(k=>{if(normTitle(ALIASES[k])===oldKey)ALIASES[k]=newTitle;});
  oldTitles.add(oldKey); oldTitles.forEach(t=>{if(t&&t!==newKey)ALIASES[t]=newTitle;});
  delete ALIASES[newKey];
  NOTES.forEach(n=>{if(n.key===oldKey){n.key=newKey;n.title=newTitle;}});   // notes follow the title too
}
function notesFor(b){const k=hlKey(b);return NOTES.filter(n=>n.key===k);}
function addNote(b,text,added){const t=String(text||"").trim();if(!t)return null;
  const n={id:genId(),key:hlKey(b),title:b.title,author:authorName(b),text:t,added:added||todayStr()};NOTES.push(n);return n;}
// Star/unstar a highlight. Favorites are mirrored into the durable FAV archive (keyed by content
// signature) so they survive Kindle re-imports and library overwrites.
function toggleFav(id){
  const h=HL.find(x=>x.id===id); if(!h)return;
  h.fav=!h.fav;
  const sig=hlSig(h);
  if(h.fav){ if(!FAV.some(f=>f.sig===sig))FAV.push({sig,title:h.title,author:h.author||"",text:h.text,
    type:h.type,location:h.location||null,page:h.page||null,added:h.added||null,source:h.source||null,favedAt:new Date().toISOString()}); }
  else { FAV=FAV.filter(f=>f.sig!==sig); }
  touchData();persist();archiveFavorites();
}
// The ☆/★ button shown with a highlight. One handler below covers every place it appears.
function favBtn(h){const on=h.fav===true;
  return `<button class="hl-fav${on?" on":""}" data-fav="${escapeHtml(String(h.id))}" aria-pressed="${on}" title="${on?"Favorite · click to remove":"Add to favorites"}" aria-label="${on?"Remove from favorites":"Add to favorites"}">${on?"★":"☆"}</button>`;}
document.addEventListener("click",e=>{
  const b=e.target.closest(".hl-fav[data-fav]");if(!b)return;
  if(typeof DASH_EDIT!=="undefined"&&DASH_EDIT&&b.closest("#dashCharts"))return;   // editing the layout: a click selects the tile
  e.preventDefault();e.stopPropagation();
  const id=b.dataset.fav;toggleFav(id);
  const h=HL.find(x=>String(x.id)===id);if(!h)return;
  document.querySelectorAll(".hl-fav[data-fav]").forEach(x=>{if(x.dataset.fav===id)x.outerHTML=favBtn(h);});
  toast(h.fav?"★ Added to favorites":"Removed from favorites");
  if(currentView==="highlights")renderHighlightsView();   // its counts and Favorites filter
  if(document.getElementById("profileOverlay").classList.contains("open")&&!PROF.editing&&PROF.noteEdit==null)keepScroll(renderProfile);
});
// Best-effort separate copy of the favorites archive (never touched by Kindle imports).
async function archiveFavorites(){
  const data=JSON.stringify({favorites:FAV,updatedAt:new Date().toISOString()},null,2);
  try{
    if(isNative){await tauriInvoke("archive_highlights",{name:"favorites.json",contents:data});return;}
    if(supportsDir){const dir=await projectDirQuiet(); if(dir){
      const a=await dir.getDirectoryHandle("archive",{create:true});
      const hd=await a.getDirectoryHandle("highlights",{create:true});
      const fh=await hd.getFileHandle("favorites.json",{create:true});const w=await fh.createWritable();await w.write(data);await w.close();}}
  }catch(e){}
}
/* ---- overlapping-highlight cleanup (Kindle re-highlights the same passage with slightly different bounds) ---- */
function normHlText(s){return (s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
function parseLocRange(loc){const m=/(\d+)\s*-\s*(\d+)/.exec(loc||"")||/(\d+)/.exec(loc||"");
  return m?(m[2]?[+m[1],+m[2]]:[+m[1],+m[1]]):null;}
function hlSamePassage(a,b){
  const la=parseLocRange(a.location), lb=parseLocRange(b.location);
  if(la&&lb && la[0]<=lb[1]+3 && lb[0]<=la[1]+3)return true;     // overlapping/adjacent Kindle locations
  const A=normHlText(a.text), B=normHlText(b.text); if(!A||!B)return false;
  const short=A.length<=B.length?A:B, long=A.length<=B.length?B:A;
  if(long.includes(short))return true;                            // one fully contains the other
  const aw=A.split(" "), bw=B.split(" ");                          // longest shared contiguous word-run
  let best=0; for(let i=0;i<aw.length;i++)for(let j=0;j<bw.length;j++){let k=0;
    while(i+k<aw.length&&j+k<bw.length&&aw[i+k]===bw[j+k])k++; if(k>best)best=k;}
  return best>=Math.max(6, Math.floor(Math.min(aw.length,bw.length)*0.6));
}
// Returns the highlight objects that would be removed (shorter fragments of each overlapping cluster).
function findDupFragments(){
  const byKey={}; HL.forEach(h=>{(byKey[h.key]=byKey[h.key]||[]).push(h);});
  const remove=[];
  Object.values(byKey).forEach(list=>{
    const clusters=[];
    list.forEach(h=>{const c=clusters.find(cl=>cl.some(m=>hlSamePassage(m,h))); if(c)c.push(h); else clusters.push([h]);});
    clusters.forEach(cl=>{ if(cl.length<2)return;
      cl.sort((a,b)=>(b.text||"").length-(a.text||"").length);   // keep the longest/most complete
      remove.push(...cl.slice(1));});
  });
  return remove;
}
let dedupeArmed=false, dedupePlan=null, dedupeTimer=null;
function dedupeStatus(msg,show){const s=document.getElementById("hlDedupeStatus");if(!s)return;
  s.textContent=msg||""; s.style.display=(show===false||!msg)?"none":"block";}
function cleanupDuplicates(){
  const btn=document.getElementById("hlDedupeBtn");
  if(!dedupeArmed){
    dedupePlan=findDupFragments();
    if(!dedupePlan.length){dedupeStatus("No duplicates found.");toast("No duplicates found");return;}
    const books=new Set(dedupePlan.map(h=>h.key)).size;
    dedupeArmed=true; btn.textContent=`Remove ${dedupePlan.length} duplicate${dedupePlan.length!==1?"s":""}?`;
    dedupeStatus(`Found ${dedupePlan.length} duplicate highlight${dedupePlan.length!==1?"s":""} in ${books} book${books!==1?"s":""}. Click the button again to remove them; a backup is saved first.`);
    clearTimeout(dedupeTimer); dedupeTimer=setTimeout(()=>{dedupeArmed=false;dedupePlan=null;btn.textContent="⚑ Clean up duplicates";dedupeStatus("",false);},10000);
    return;
  }
  clearTimeout(dedupeTimer); dedupeArmed=false;
  const remove=dedupePlan||[]; dedupePlan=null;
  if(!remove.length){btn.textContent="⚑ Clean up duplicates";return;}
  btn.disabled=true; btn.textContent="Cleaning up…"; dedupeStatus("Saving a backup, then removing duplicates…");
  setTimeout(async()=>{                               // yield so the "Cleaning up…" state paints first
    await archiveCurrent();                            // back up the pre-cleanup library BEFORE changing it
    const removeSet=new Set(remove);
    HL=HL.filter(h=>!removeSet.has(h));
    const keptSigs=new Set(HL.map(hlSig)); const supp=new Set(SUPPRESSED);
    remove.forEach(h=>{const s=hlSig(h); if(!keptSigs.has(s)&&!supp.has(s)){SUPPRESSED.push(s);supp.add(s);}});  // don't suppress a sig still in use
    HL_UPDATED=new Date().toISOString(); touchData(); persist();
    btn.disabled=false; btn.textContent="⚑ Clean up duplicates";
    renderHighlightsView();
    dedupeStatus(`✓ Removed ${remove.length} duplicate${remove.length!==1?"s":""}. A backup is in the archive folder.`);
    toast(`Removed ${remove.length} duplicate${remove.length!==1?"s":""}`);
  },30);
}
// content signature for de-dup — MUST match import_kindle_highlights.py sig()
function hlSig(h){return `${normTitle(h.title)}|${h.type}|${h.location||""}|${(h.text||"").slice(0,80).trim().toLowerCase()}`;}
function parseAuthor(raw){raw=(raw||"").trim();const p=raw.split(",");
  return (p.length===2&&p[0].trim()&&p[1].trim())?`${p[1].trim()} ${p[0].trim()}`:raw;}
function parseClippings(text){
  const out=[]; text=text.replace(/^﻿/,"");
  text.split("==========").forEach(block=>{
    const lines=block.trim().split(/\r?\n/).map(s=>s.replace(/\s+$/,""));
    if(lines.length<2)return;
    const meta=lines[1].trim(), body=lines.slice(2).join("\n").trim();
    const tm=meta.match(/Your (Highlight|Note|Bookmark)/i), kind=tm?tm[1].toLowerCase():"highlight";
    if(kind==="bookmark"||!body)return;
    let title=lines[0].trim(), author="";
    const m=title.match(/^(.*)\(([^()]*)\)\s*$/); if(m){title=m[1].trim();author=parseAuthor(m[2]);}
    const page=(meta.match(/page ([0-9ivxlcdm]+)/i)||[])[1]||null;
    const loc=(meta.match(/Location (\d+(?:-\d+)?)/i)||[])[1]||null;
    let added=(meta.match(/Added on (.+)$/)||[])[1]||null;
    if(added){const d=new Date(added.replace(/^[A-Za-z]+,\s*/,""));if(!isNaN(d))added=d.toISOString().slice(0,10);}
    out.push({title,author,type:kind,text:body,page,location:loc,added});
  });
  return out;
}
function mergeKindleHighlights(parsed){
  const titles={}; BOOKS.forEach(b=>{titles[normTitle(b.title)]=b.title;});
  const sigs=new Set(HL.map(hlSig)); const supp=new Set(SUPPRESSED); let added=0,matched=0;
  parsed.forEach(p=>{
    const t0=ALIASES[normTitle(p.title)]||p.title, key=normTitle(t0);   // Kindle's title → the library's
    const h={id:genId(),key,title:titles[key]||t0,author:p.author||"",
      type:p.type,text:p.text,page:p.page,location:p.location,added:p.added,source:"kindle"};
    const s=hlSig(h); if(sigs.has(s)||supp.has(s))return;   // skip existing and previously-removed duplicates
    if(titles[key])matched++;
    sigs.add(s); HL.push(h); added++;
  });
  // re-apply ★ to any (re)imported highlight that matches an archived favorite
  const favSigs=new Set(FAV.map(f=>f.sig)); HL.forEach(h=>{if(favSigs.has(hlSig(h)))h.fav=true;});
  if(added){HL_UPDATED=new Date().toISOString();touchData();persist();}
  return {added,matched,total:parsed.length};
}
// Keep a raw, timestamped copy of an imported clippings file in archive/highlights/ — a durable
// source backup, so highlights can always be re-imported even if a library swap clears them.
async function archiveClippings(text){
  if(!text)return;
  const name=`My Clippings-${nowStamp()}.txt`;
  try{
    if(isNative){await tauriInvoke("archive_highlights",{name,contents:text});return;}
    if(supportsDir){const dir=await projectDirQuiet(); if(dir){
      const a=await dir.getDirectoryHandle("archive",{create:true});
      const hd=await a.getDirectoryHandle("highlights",{create:true});
      const fh=await hd.getFileHandle(name,{create:true});const w=await fh.createWritable();await w.write(text);await w.close();}}
  }catch(e){}
}
function ingestClippings(text){
  const parsed=parseClippings(text);
  if(!parsed.length){toast("No Kindle highlights found in that file");return;}
  archiveClippings(text);                 // stash a raw copy first, as a safety net
  const r=mergeKindleHighlights(parsed); render();
  if(r.added && !isNative && !fileHandle)
    toast(`Imported ${r.added} new highlight${r.added!==1?"s":""}. Use ⬇ Export to save them to your file.`);
  else
    toast(r.added?`Imported ${r.added} new highlight${r.added!==1?"s":""}`:"No new highlights");
}
// Pick My Clippings.txt via a normal file input — works in every browser (incl. Firefox/Safari).
function importKindle(){document.getElementById("kindleInput").click();}
// Split pasted text into individual highlights (blank-line blocks; else one per line).
function parseHighlightText(raw){
  raw=(raw||"").replace(/\r/g,"").trim();if(!raw)return [];
  let blocks=raw.split(/\n\s*\n+/).map(s=>s.trim()).filter(Boolean);
  if(blocks.length<=1)blocks=raw.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  // drop obvious Kindle metadata-only lines
  return blocks.map(b=>b.split(/\n/).filter(l=>!/^(yellow|blue|pink|orange)\s+highlight|^\s*(location|page)\b|added on/i.test(l.trim())).join(" ").trim()).filter(Boolean);
}
function computeStats(list, days){
  const done=list.filter(b=>b.completed!==false && b.dateFinished && !b.abandoned);  // finished only
  const words=done.reduce((s,b)=>s+wordsOf(b),0);
  const pages=done.reduce((s,b)=>s+(b.pages||0),0);
  const years=new Set(list.map(b=>b.year).filter(Boolean));
  return {books:done.length, words, pages, years:years.size,
    fiction:done.filter(b=>b.genre==="Fiction").length,
    nonfiction:done.filter(b=>b.genre==="Nonfiction").length,
    pagesPerDay: days&&days>0 ? pages/days : null};
}
function fmt(n){return n.toLocaleString();}
function fmtK(n){return n>=1e6?(n/1e6).toFixed(2)+"M":n>=1e3?Math.round(n/1e3)+"k":""+n;}

/* ============ RENDER ============ */
const COLUMNS=[
  {k:"title",label:"Title",cls:"title",get:b=>b.title||"",
    render:b=>escapeHtml(b.title||"")},
  {k:"author",label:"Author",get:b=>`${b.authorFirst||""} ${b.authorLast||""}`.trim()},
  {k:"year",label:"Year",cls:"num hide-m",get:b=>yearOf(b)},
  {k:"genre",label:"Genre",render:b=>{if(!b.genre)return"";const name=b.subgenre||b.genre,col=catColor(name);
    return `<span class="tag" style="background:${hexToRgba(col,0.2)};color:color-mix(in srgb, ${col} 62%, var(--ink))">${escapeHtml(name)}</span>`;}},
  {k:"gender",label:"Gender",cls:"hide-m",render:b=>escapeHtml(personGender(b.gender))},
  {k:"country",label:"Country",cls:"hide-m"},
  {k:"region",label:"Region",cls:"hide-m"},
  {k:"tags",label:"Tags",cls:"hide-m",get:b=>bookTags(b).join(", ").toLowerCase(),
    render:b=>bookTags(b).map(t=>`<span class="tag">${escapeHtml(t)}</span>`).join(" ")},
  {k:"published",label:"Published",cls:"num hide-m",get:b=>b.published||0,render:b=>b.published?pubLabel(b.published):""},
  {k:"pages",label:"Pages",cls:"num"},
  {k:"words",label:"Words (est.)",cls:"num",get:b=>wordsOf(b),
    render:b=>wordsOf(b)?fmt(wordsOf(b)):""},
  {k:"days",label:"Days",cls:"num",get:b=>daysOf(b)||0,
    render:b=>{const d=daysOf(b);return d!=null?d:'<span class="muted">—</span>';}},
  {k:"times",label:"Times read",cls:"num",get:b=>timesRead(b),
    render:b=>{const n=timesRead(b);return n>1?`<strong>${n}</strong>`:'<span class="muted">1</span>';}},
  {k:"highlights",label:"Highlights",cls:"num hide-m",get:b=>countHighlights(b),
    render:b=>{const n=countHighlights(b);return n?n:'<span class="muted">0</span>';}},
  {k:"status",label:"Status",get:b=>b.abandoned?0:(b.completed!==false&&b.dateFinished?2:1),
    render:b=>b.abandoned?`<span class="muted">Abandoned</span>`:(b.completed!==false&&b.dateFinished?`<span class="pill-done">✓ ${b.dateFinished}</span>`:`<span class="pill-read">Reading</span>`)}
];
// Columns for features that are off (highlights, tags) are left out.
function libColumns(){return COLUMNS.filter(c=>!(c.k==="highlights"&&!featureOn("highlights"))&&!(c.k==="tags"&&!featureOn("tags")));}
function val(b,c){return c.get?c.get(b):(b[c.k]??"");}

function render(){
  updateBrand();
  document.getElementById("yearsub").textContent =
    BOOKS.length?`${BOOKS.length} books`:"";
  // count occurrences of each title (needed by several views for "Times read")
  TITLE_COUNTS={};
  BOOKS.forEach(b=>{const t=normTitle(b.title);if(t)TITLE_COUNTS[t]=(TITLE_COUNTS[t]||0)+1;});
  // view toggle
  if(!tabOn(currentView))applyFeatures();   // its tab was turned off: back to the Library
  const v=currentView, isList=(v==="library"||v==="reading");
  document.getElementById("dashboard").style.display=v==="dashboard"?"block":"none";
  document.getElementById("model").style.display=v==="model"?"block":"none";
  document.getElementById("highlights").style.display=v==="highlights"?"block":"none";
  document.getElementById("vocab").style.display=v==="vocab"?"block":"none";
  document.getElementById("perennialShelf").style.display=v==="perennial"?"block":"none";
  document.getElementById("queue").style.display=v==="queue"?"block":"none";
  document.querySelector("main > .toolbar").style.display=isList?"flex":"none";
  document.getElementById("tablewrap").style.display=isList?"block":"none";
  document.getElementById("stats").style.display=(v==="library"&&featureOn("stats"))?"block":"none";   // ribbons only on Library
  if(v==="dashboard"||v==="model"){useBoard(v);renderDashboard();return;}
  if(v==="highlights"){renderHighlightsView();return;}
  if(v==="vocab"){renderVocab();return;}
  if(v==="perennial"){renderPerennialShelf();return;}
  if(v==="queue"){renderQueue();return;}
  // filters population
  const yrs=[...new Set(BOOKS.map(yearOf).filter(Boolean))].sort((a,b)=>b-a);
  fillSelect("fYear",yrs,"All years");
  fillSelect("fRegion",REGIONS.filter(r=>BOOKS.some(b=>b.region===r)),"All regions");
  // header
  const hr=document.getElementById("headrow");hr.innerHTML="";
  libColumns().forEach(c=>{const th=document.createElement("th");th.className=(c.cls||"").replace("title","").trim();
    th.innerHTML=c.label+(sortKey===c.k?` <span class="ar">${sortDir>0?"▲":"▼"}</span>`:"");
    th.onclick=()=>{if(sortKey===c.k)sortDir*=-1;else{sortKey=c.k;sortDir=1;}render();};hr.appendChild(th);});

  HL_IDX=buildHlIndex();
  try{renderRows(v);}finally{HL_IDX=null;}
}
function renderRows(v){
  let list=applyFilters(BOOKS);
  if(sortKey==="id")list.sort((a,b)=>((a.id||0)-(b.id||0))*sortDir);
  else{   // work out each book's sort value once, not on every comparison
    const c=COLUMNS.find(x=>x.k===sortKey)||COLUMNS[0],key=new Map();
    list.forEach(b=>{let x=val(b,c);if(typeof x==="string")x=x.toLowerCase();key.set(b,x);});
    list.sort((a,b)=>{const x=key.get(a),y=key.get(b);return (x>y?1:x<y?-1:0)*sortDir;});}

  // summary: Current year + All years rows (always full library, not filtered)
  if(v==="library")document.getElementById("stats").innerHTML=ribbonsHtml();  // ribbons on Library only

  const tb=document.getElementById("rows");tb.innerHTML="";
  list.forEach(b=>{const tr=document.createElement("tr");tr.onclick=()=>openProfile(b,list);
    if(b.perennial)tr.classList.add("perennial-row");
    libColumns().forEach(c=>{const td=document.createElement("td");
      if(c.cls)td.className=c.cls;
      td.innerHTML=c.render?c.render(b):escapeHtml(String(val(b,c)??""));tr.appendChild(td);});
    tb.appendChild(tr);});
  document.getElementById("empty").style.display=list.length?"none":"block";
  document.getElementById("count").textContent=`${list.length} of ${BOOKS.length}`;
  colToggle(document.querySelector("#tablewrap table"),v);
}
// Gender is stored as the chart's group name ("Women"); a single book's author reads better as "Woman".
function personGender(g){return {Men:"Man",Women:"Woman"}[g]||g||"";}
function stat(k,v,sub){return `<div class="stat"><div class="k">${k}</div><div class="v">${v}${sub?` <small>${sub}</small>`:""}</div></div>`;}
function statRow(label,scope,st){
  return `<div class="statrow">
    <div class="statrow-head">${label}<span>${scope}</span></div>
    <div class="stats">
      ${stat("Books finished",fmt(st.books))}
      ${stat("Words read",fmtK(st.words),"≈ "+fmt(st.words))}
      ${stat("Pages",fmt(st.pages))}
      ${stat("Pages / day",st.pagesPerDay!=null?st.pagesPerDay.toFixed(1):"—")}
      ${stat("Fiction / Nonfiction",st.fiction+" / "+st.nonfiction)}
    </div></div>`;
}
function fillSelect(id,vals,all){const s=document.getElementById(id);const cur=s.value;
  s.innerHTML=`<option value="">${all}</option>`+vals.map(v=>`<option>${v}</option>`).join("");s.value=cur;}
function applyFilters(arr){
  const q=document.getElementById("search").value.trim().toLowerCase();
  const y=document.getElementById("fYear").value,g=document.getElementById("fGenre").value,r=document.getElementById("fRegion").value;
  const tagOnly=q.startsWith("#")?q.slice(1).trim():null, words=tagOnly==null?q.split(/\s+/).filter(Boolean):[];
  const tagsOf=new Map();   // book → its tags (shared by all readings), worked out once per search
  const useTags=featureOn("tags"),useNotes=featureOn("notes");
  const tags=b=>{if(!useTags)return [];const k=bookKey(b);if(!tagsOf.has(k))tagsOf.set(k,bookTags(b).map(t=>t.toLowerCase()));return tagsOf.get(k);};
  return arr.filter(b=>{
    if(currentView==="reading" && ((b.completed!==false && b.dateFinished) || b.abandoned))return false;
    if(tagOnly!=null){if(tagOnly&&!tags(b).includes(tagOnly))return false;}
    else if(words.length){const hay=[b.title,b.subtitle,b.authorFirst,b.authorLast,b.genre,b.subgenre,b.country,b.region,b.published,yearOf(b),...(useNotes?notesFor(b).map(n=>n.text):[]),...tags(b)]
        .filter(x=>x!=null&&x!=="").join(" ").normalize("NFC").toLowerCase();
      if(!words.every(w=>hay.includes(w.normalize("NFC"))))return false;}
    if(y&&String(yearOf(b))!==y)return false;
    if(g&&b.genre!==g)return false;
    if(r&&b.region!==r)return false;
    return true;});
}
function escapeHtml(s){return s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}

/* ============ MODAL / EDIT ============ */
let editing=null;
// Single source of truth for the book form: record key ↔ DOM element, type, and scope.
//   scope "book"    = an attribute of the work (copied to a re-read via the autocomplete)
//   scope "reading" = specific to this reading instance (left blank on a re-read)
// Add a new field by adding one row here (+ the input in the modal HTML).
const FIELD_DEFS=[
  {key:"title",       el:"afTitle",   type:"text", scope:"book"},
  {key:"subtitle",    el:"fSubtitle", type:"text", scope:"book"},
  {key:"authorFirst", el:"fFirst",    type:"text", scope:"book"},
  {key:"authorLast",  el:"fLast",     type:"text", scope:"book"},
  {key:"genre",       el:"fGenreSel", type:"text", scope:"book"},
  {key:"subgenre",    el:"fSub",      type:"text", scope:"book"},
  {key:"gender",      el:"fGender",   type:"text", scope:"book"},
  {key:"country",     el:"fCountry",  type:"text", scope:"book"},
  {key:"region",      el:"fRegionSel",type:"text", scope:"book"},
  {key:"pages",       el:"fPages",    type:"num",  scope:"book"},
  {key:"published",   el:"fPublished",type:"num",  scope:"book"},
  {key:"perennial",   el:"fPerennial",type:"check",scope:"book"},
  {key:"dateStarted", el:"fStart",    type:"text", scope:"reading"},
  {key:"dateFinished",el:"fFinish",   type:"text", scope:"reading"},
  {key:"abandoned",   el:"fAbandoned",type:"check",scope:"reading"},
  {key:"notes",       el:"fNotes",    type:"text", scope:"reading"},
];
function writeForm(book,onlyBook){             // populate form from a book (or blank if null)
  FIELD_DEFS.forEach(d=>{
    if(onlyBook && d.scope!=="book")return;
    const el=document.getElementById(d.el);
    if(d.type==="check")el.checked=book?!!book[d.key]:false;
    else el.value=(book&&book[d.key]!=null)?book[d.key]:"";
  });
}
function readForm(){                           // collect a record from the form
  const rec={};
  FIELD_DEFS.forEach(d=>{
    const el=document.getElementById(d.el);
    if(d.type==="check")rec[d.key]=el.checked;
    else if(d.type==="num"){const v=el.value;rec[d.key]=v?+v:null;}
    else rec[d.key]=el.value.trim()||null;
  });
  return rec;
}
function openModal(book){
  editing=book||null;
  document.getElementById("modalTitle").textContent=book?"Edit book":"Add book";
  document.getElementById("deleteBtn").style.display=book?"inline-flex":"none";
  resetDelete();
  writeForm(book,false);
  if(!book){                                   // Add book: suggest today as the start date (still editable), leave finished blank
    const d=new Date();
    document.getElementById("fStart").value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }
  document.getElementById("afAuthor").value=book?`${book.authorFirst||""} ${book.authorLast||""}`.trim():"";
  // perennial is a property of the work — reflect it if any copy of this book is flagged
  if(book)document.getElementById("fPerennial").checked=BOOKS.some(b=>bookKey(b)===bookKey(book)&&b.perennial);
  const fm=document.getElementById("fillMsg");fm.textContent="";fm.className="fillmsg";
  {const ss=document.getElementById("splitSuggest");ss.style.display="none";ss.dataset.dismissed="";}
  document.getElementById("acList").style.display="none";
  // highlights: only for an existing (saved) book
  document.getElementById("hlSection").style.display=book&&featureOn("highlights")?"flex":"none";
  document.getElementById("hlPaste").style.display="none";
  document.getElementById("hlText").value="";
  renderHlList(book);
  updateEst();
  document.getElementById("overlay").classList.add("open");
}
function renderHlList(book){
  const items=book?highlightsFor(book):[];
  document.getElementById("hlCount").textContent=items.length;
  const meta=hlMeta;
  document.getElementById("hlList").innerHTML=items.length?items.map(h=>`
    <div class="hl-item"><div class="hl-text">${escapeHtml(h.text)}</div>
      <div class="hl-meta">${meta(h)}${favBtn(h)}<button class="hl-del" data-id="${h.id}" title="Delete">×</button></div></div>`).join("")
    :`<div class="muted" style="font-size:12.5px">No highlights yet — Kindle ones arrive via the importer; add hardcopy ones with ＋ Add.</div>`;
}
// drag a panel by a handle (move freely within the window)
function makeDraggable(panel,handle){
  let drag=false,sx,sy,ox,oy;
  handle.addEventListener("mousedown",e=>{
    if(e.target.closest("button,input,select,textarea,a"))return;
    const r=panel.getBoundingClientRect();
    panel.style.position="fixed";panel.style.margin="0";panel.style.transform="none";
    panel.style.left=r.left+"px";panel.style.top=r.top+"px";
    drag=true;sx=e.clientX;sy=e.clientY;ox=r.left;oy=r.top;
    document.body.style.userSelect="none";e.preventDefault();
  });
  window.addEventListener("mousemove",e=>{if(!drag)return;
    // clamp so the panel always keeps part of itself on-screen (can't be lost off an edge)
    const maxX=window.innerWidth-60, maxY=window.innerHeight-40;
    panel.style.left=Math.min(maxX,Math.max(0,ox+e.clientX-sx))+"px";
    panel.style.top =Math.min(maxY,Math.max(0,oy+e.clientY-sy))+"px";});
  window.addEventListener("mouseup",()=>{if(drag){drag=false;document.body.style.userSelect="";}});
}
// Custom corner-grip resize (CSS `resize` doesn't expose a grabbable handle inside a flex panel / WKWebView)
function makeResizable(panel,grip){
  let res=false,sx,sy,sw,sh;
  grip.addEventListener("mousedown",e=>{
    const r=panel.getBoundingClientRect();res=true;sx=e.clientX;sy=e.clientY;
    sw=r.width||parseFloat(panel.style.width)||panel.offsetWidth||480;
    sh=r.height||parseFloat(panel.style.height)||panel.offsetHeight||540;
    document.body.style.userSelect="none";e.preventDefault();e.stopPropagation();
  });
  window.addEventListener("mousemove",e=>{if(!res)return;
    panel.style.width=Math.max(300,sw+(e.clientX-sx))+"px";
    panel.style.height=Math.max(220,sh+(e.clientY-sy))+"px";});
  window.addEventListener("mouseup",()=>{if(res){res=false;document.body.style.userSelect="";}});
}
// Build the highlight list HTML for a book (shared by the float window and the native pop-out)
function hlItemsHtml(items,readOnly){
  const meta=hlMeta;
  return items.length?items.map(h=>
    `<div class="hl-item"><div class="hl-text">${escapeHtml(h.text)}</div><div class="hl-meta">${meta(h)}${readOnly?(h.fav===true?'<span class="hl-fav on" title="Favorite">★</span>':""):favBtn(h)}</div></div>`).join("")
    :`<div class="muted" style="font-size:12.5px">No highlights for this book yet.</div>`;
}
// Dispatcher: in the Mac app TRY a real OS window (draggable outside the app). If that isn't permitted
// (capability not granted) or fails for any reason, ALWAYS fall back to the in-app float window so the
// button reliably does something everywhere.
function openHighlightsWindow(book){
  if(!book){toast("Save the book first");return;}
  const WW = window.__TAURI__ && window.__TAURI__.webviewWindow && window.__TAURI__.webviewWindow.WebviewWindow;
  if(isNative && WW){
    try{
      const label="hl_"+String(book.id);
      const ex = WW.getByLabel ? WW.getByLabel(label) : null;
      if(ex && ex.setFocus){ex.setFocus();return;}
      let created=false;
      const w=new WW(label,{url:"index.html#hl="+encodeURIComponent(book.id),
        title:book.title+" — Highlights",width:480,height:600,resizable:true});
      if(w&&w.once){
        w.once("tauri://created",()=>{created=true;});
        w.once("tauri://error",()=>{if(!created)openHighlightsFloat(book);}); // capability missing → in-app window
      }
      return;
    }catch(e){/* fall through to in-app window */}
  }
  openHighlightsFloat(book);
}
function openHighlightsFloat(book){
  const items=highlightsFor(book);
  document.getElementById("hlWinTitle").textContent=`${book.title} — ${items.length} highlight${items.length!==1?"s":""}`;
  document.getElementById("hlWinBody").innerHTML=hlItemsHtml(items);
  const w=document.getElementById("hlWindow");
  w.style.left="50%";w.style.top="90px";w.style.transform="translateX(-50%)";w.style.width="480px";w.style.height="540px";w.style.position="fixed";w.style.margin="0";
  w.style.display="flex";
}
// Pop-out mode: a Tauri window opened with #hl=<id> shows ONLY that book's highlights, filling the window.
function popoutBookId(){const m=(location.hash||"").match(/^#hl=(.+)$/);return m?decodeURIComponent(m[1]):null;}
function enterPopout(id){
  const book=BOOKS.find(b=>String(b.id)===String(id));
  const hdr=document.querySelector("header.app"),mn=document.querySelector("main");
  if(hdr)hdr.style.display="none"; if(mn)mn.style.display="none";
  const items=book?highlightsFor(book):[];
  document.title=(book?book.title:"Highlights")+" — Highlights";
  document.getElementById("poTitle").textContent=`${book?book.title:"Highlights"} — ${items.length} highlight${items.length!==1?"s":""}`;
  document.getElementById("poBody").innerHTML=hlItemsHtml(items,true);   // this window can't save: star in the main window
  document.getElementById("popoutRoot").style.display="block";
}
function closeModal(){document.getElementById("overlay").classList.remove("open");editing=null;closeQueueForm();}
function updateEst(){
  const pages=+document.getElementById("fPages").value,genre=document.getElementById("fGenreSel").value;
  const est=WORD_MODEL.est(pages,genre);
  document.getElementById("fWordsEst").value=est?est.toLocaleString():"";
  document.getElementById("estHint").textContent="Estimated from page count";
}
["fPages","fGenreSel"].forEach(id=>document.getElementById(id).addEventListener("input",updateEst));
document.getElementById("fCountry").addEventListener("change",e=>{
  const r=COUNTRY_REGION[e.target.value.trim()];if(r)document.getElementById("fRegionSel").value=r;});

function saveBook(){
  if(QUEUE_FORM){saveQueueItem();return;}
  const rec=readForm();delete rec.notes;   // book notes live in the profile's notes list
  rec.id=editing?editing.id:nextId();
  if(!rec.title){toast("Please enter a title");return;}
  rec.completed = !!rec.dateFinished && !rec.abandoned;
  rec.year = rec.dateFinished?+rec.dateFinished.slice(0,4):(rec.dateStarted?+rec.dateStarted.slice(0,4):(editing?editing.year:new Date().getFullYear()));
  if(rec.dateStarted&&rec.dateFinished){rec.days=Math.round((new Date(rec.dateFinished)-new Date(rec.dateStarted))/864e5)+1;}
  // if an existing book's title changed, move its highlights to the new title key
  if(editing)moveHighlightsToTitle(hlKey(editing),rec.title);
  if(editing){Object.assign(editing,rec);}else{BOOKS.push(rec);}
  // "Perennial" is a property of the book (title+author), not one reading — sync across all copies
  const k=bookKey(rec); let synced=0;
  BOOKS.forEach(b=>{if(b!==editing && bookKey(b)===k && b.perennial!==rec.perennial){b.perennial=rec.perennial;synced++;}});
  touchData();persist();render();closeModal();
  fillPublished(editing||rec);   // look up a missing publication year in the background
  toast(editing?(synced?`Updated · ★ Perennial set on all ${synced+1} readings`:"Updated"):"Added");
}
// Two-step inline confirm (window.confirm is a no-op in the Tauri webview)
let delArmed=false, delTimer=null;
function resetDelete(){delArmed=false;clearTimeout(delTimer);const b=document.getElementById("deleteBtn");if(b)b.textContent="Delete";}
function deleteBook(){
  if(QUEUE_FORM){removeQueueItem();return;}
  if(!editing)return;
  const btn=document.getElementById("deleteBtn");
  if(!delArmed){delArmed=true;btn.textContent="Click again to delete";
    clearTimeout(delTimer);delTimer=setTimeout(resetDelete,4000);return;}
  resetDelete();
  BOOKS=BOOKS.filter(b=>b!==editing);touchData();persist();render();closeModal();toast("Deleted");
}

/* ============ TITLE / SUBTITLE SPLIT GUESS ============ */
function splitTitleGuess(t){
  t=(t||"").trim();const i=t.indexOf(": ");
  if(i<2)return null;
  const main=t.slice(0,i).trim(), sub=t.slice(i+2).trim();
  if(!main||!sub)return null;
  // skip likely series / volume patterns (the part after ":" is usually the real book title)
  if(/\b(book|vol\.?|volume|part)\s*(\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(main))return null;
  if(/\b(trilogy|saga|series|cycle|chronicles)\b/i.test(main))return null;
  if(/\s\d+$/.test(main))return null;
  if(/^(part|book|vol\.?|volume|no\.?|#)\s*\d/i.test(sub))return null;
  if(/^[ivxlc]+$/i.test(sub))return null;
  return {title:main, subtitle:sub};
}
function maybeSuggestSplit(){
  const titleEl=document.getElementById("afTitle"), sugg=document.getElementById("splitSuggest");
  const g=splitTitleGuess(titleEl.value), subFilled=document.getElementById("fSubtitle").value.trim();
  if(g && !subFilled && sugg.dataset.dismissed!==titleEl.value){
    sugg.innerHTML=`<span>Looks like a subtitle. Split into <b>“${escapeHtml(g.title)}”</b> + subtitle <b>“${escapeHtml(g.subtitle)}”</b>?</span>
      <span class="ss-actions"><button type="button" class="btn primary" id="splitApply">Split</button>
      <button type="button" class="btn" id="splitDismiss">Keep as is</button></span>`;
    sugg.style.display="flex";
    document.getElementById("splitApply").onclick=()=>{
      titleEl.value=g.title;document.getElementById("fSubtitle").value=g.subtitle;sugg.style.display="none";};
    document.getElementById("splitDismiss").onclick=()=>{sugg.style.display="none";sugg.dataset.dismissed=titleEl.value;};
  }else{sugg.style.display="none";}
}

/* ============ TITLE AUTOCOMPLETE (from existing library) ============ */
function renderAutocomplete(){
  const inp=document.getElementById("afTitle"), list=document.getElementById("acList");
  if(editing){list.style.display="none";return;}          // only when adding a new book
  const q=inp.value.trim().toLowerCase();
  if(q.length<2){list.style.display="none";return;}
  const seen=new Set(), matches=[];
  for(const b of BOOKS){
    if(!b.title || !b.title.toLowerCase().includes(q))continue;
    const k=bookKey(b); if(seen.has(k))continue; seen.add(k); matches.push(b);
  }
  if(!matches.length){list.style.display="none";return;}
  list.innerHTML=matches.slice(0,8).map(b=>`<div class="ac-item" data-key="${encodeURIComponent(bookKey(b))}">
     <span class="ac-t">${escapeHtml(b.title)}</span>
     <span class="ac-a">${escapeHtml([b.authorFirst,b.authorLast].filter(Boolean).join(" "))}</span></div>`).join("")
     +`<div class="ac-hint">Reading it again? Pick it to copy its details.</div>`;
  list.style.display="block";
}
function fillFromBook(src){
  writeForm(src,true);   // book-scope fields only; reading-scope (dates/words/abandoned/notes) stay blank
  document.getElementById("afAuthor").value=[src.authorFirst,src.authorLast].filter(Boolean).join(" ");
  document.getElementById("acList").style.display="none";
  updateEst(); toast("Copied details from your library");
}

/* ============ AUTO-FILL (Open Library + Wikidata) ============ */
async function autofill(){
  const title=document.getElementById("afTitle").value.trim();
  const author=document.getElementById("afAuthor").value.trim();
  const msg=document.getElementById("fillMsg");
  if(!title){msg.className="fillmsg err";msg.textContent="Enter at least a title.";return;}
  msg.className="fillmsg";msg.innerHTML='<span class="spinner"></span> Searching Open Library…';
  try{
    const params=new URLSearchParams({title,limit:"3",
      fields:"title,subtitle,author_name,author_key,first_publish_year,number_of_pages_median,subject,key"});
    if(author)params.set("author",author);
    const res=await fetch("https://openlibrary.org/search.json?"+params.toString());
    const data=await res.json();
    const doc=(data.docs||[]).find(d=>d.number_of_pages_median)|| (data.docs||[])[0];
    if(!doc){msg.className="fillmsg err";msg.textContent="No match found. Fill in the details yourself.";return;}
    // names
    const an=(doc.author_name&&doc.author_name[0])||author;
    if(an){const parts=an.split(" ");document.getElementById("fLast").value=parts.slice(-1)[0];
      document.getElementById("fFirst").value=parts.slice(0,-1).join(" ");}
    // subtitle (only fill if empty, so we don't overwrite a manual entry)
    if(doc.subtitle && !document.getElementById("fSubtitle").value)document.getElementById("fSubtitle").value=doc.subtitle;
    // pages, published year
    if(doc.number_of_pages_median)document.getElementById("fPages").value=doc.number_of_pages_median;
    if(doc.first_publish_year && !document.getElementById("fPublished").value)document.getElementById("fPublished").value=doc.first_publish_year;
    // genre guess
    const subj=(doc.subject||[]).map(s=>s.toLowerCase());
    const isFic=subj.some(s=>/fiction|novel|fantasy|sci-fi|science fiction|stories|literary/.test(s)) &&
                !subj.some(s=>/non-?fiction|biography|history of/.test(s));
    let genre=subj.length?(isFic?"Fiction":"Nonfiction"):"";
    if(subj.some(s=>/biography|memoir/.test(s)))genre="Nonfiction";
    document.getElementById("fGenreSel").value=genre;
    document.getElementById("fSub").value=guessSub(subj,genre);
    // nationality via Wikidata
    msg.innerHTML='<span class="spinner"></span> Looking up author origin…';
    let country=null;
    if(doc.author_key&&doc.author_key[0]){country=await authorCountry(doc.author_key[0]);}
    if(country){document.getElementById("fCountry").value=country;
      const reg=COUNTRY_REGION[country];if(reg)document.getElementById("fRegionSel").value=reg;}
    updateEst();
    const bits=[`${doc.number_of_pages_median||"?"} pages`, genre||"genre unknown", country?country:"country unknown"];
    msg.className="fillmsg ok";
    msg.textContent=`Filled from “${doc.title}”${doc.first_publish_year?" ("+doc.first_publish_year+")":""}: ${bits.join(" · ")}. Check the details, then save.`;
  }catch(e){msg.className="fillmsg err";msg.textContent="Couldn’t look it up. Check your connection, or fill in the details yourself.";}
}
function guessSub(subj,genre){
  const t=subj.join(" ");
  if(/fantasy/.test(t))return "Fantasy";
  if(/science fiction|sci-fi/.test(t))return "Sci-Fi";
  if(/horror/.test(t))return "Horror";
  if(/satire/.test(t))return "Satire";
  if(/biography|memoir/.test(t))return "Biography";
  if(/histor/.test(t))return "History";
  if(/politic|society|social/.test(t))return "Politics & Society";
  if(/science|physics|biology/.test(t))return "Science";
  if(genre==="Fiction")return "Literary Fiction";
  return "";
}
async function authorCountry(olKey){
  try{
    const a=await(await fetch(`https://openlibrary.org/authors/${olKey}.json`)).json();
    const qid=a.remote_ids&&a.remote_ids.wikidata;if(!qid)return null;
    const cl=await(await fetch(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${qid}&property=P27&format=json&origin=*`)).json();
    const claims=(cl.claims&&cl.claims.P27)||[];if(!claims.length)return null;
    const cqid=claims[0].mainsnak.datavalue.value.id;
    const lab=await(await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${cqid}&props=labels&languages=en&format=json&origin=*`)).json();
    let name=lab.entities[cqid].labels.en.value;
    return COUNTRY_ALIAS[name]||name;
  }catch(e){return null;}
}

// First-publication year from Open Library. The author must match, and the most-reprinted edition
// group wins (so a new translation doesn't hide the original date). Returns a year or null.
async function lookupPubYear(title,author){
  const fold=x=>String(x||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const last=fold(String(author||"").split(",")[0].trim().split(/\s+/).pop());
  const t=String(title||"").replace(/\s*\([^)]*\)/g,"").trim();
  const docs=[];   // full title and both sides of a ":" (series prefixes; split volumes carry later reprint dates)
  for(const q of [...new Set([t,t.split(":")[0].trim(),t.split(":").slice(1).join(":").trim()].filter(Boolean))]){
    const p=new URLSearchParams({title:q,limit:"5",fields:"title,author_name,first_publish_year,edition_count"});
    if(author)p.set("author",author);
    const d=await(await fetch("https://openlibrary.org/search.json?"+p)).json();
    docs.push(...(d.docs||[]).filter(x=>x.first_publish_year&&(!last||(x.author_name||[]).some(a=>fold(a).includes(last)))));
  }
  return docs.length?docs.reduce((a,b)=>(b.edition_count||0)>(a.edition_count||0)?b:a).first_publish_year:null;
}
// Fill in a missing publication year: from another reading of the same book, else Open Library.
async function fillPublished(rec){
  if(!rec||rec.published)return;
  const k=bookKey(rec), other=[...BOOKS,...QUEUE].find(b=>b.published&&bookKey(b)===k);
  let y=other?other.published:null;
  if(!y){try{y=await lookupPubYear(rec.title,[rec.authorFirst,rec.authorLast].filter(Boolean).join(" "));}catch(e){return;}}
  if(!y||rec.published||!(BOOKS.includes(rec)||QUEUE.includes(rec)))return;
  [...BOOKS,...QUEUE].filter(b=>bookKey(b)===k&&!b.published).forEach(b=>b.published=y);
  touchData();persist();render();
}
async function lookupPublished(){
  const title=document.getElementById("afTitle").value.trim();
  const author=document.getElementById("afAuthor").value.trim()||`${document.getElementById("fFirst").value} ${document.getElementById("fLast").value}`.trim();
  if(!title){toast("Enter a title first");return;}
  const btn=document.getElementById("pubLookup"),old=btn.textContent;btn.textContent="…";
  try{
    const y=await lookupPubYear(title,author);
    if(y){document.getElementById("fPublished").value=y;toast("Published "+y);}else toast("No year found");
  }catch(e){toast("Couldn’t look it up. Check your connection.");}
  btn.textContent=old;
}

/* ============ datalists ============ */
function initLists(){
  document.getElementById("subList").innerHTML=SUBGENRES.map(s=>`<option value="${s}">`).join("");
  document.getElementById("countryList").innerHTML=Object.keys(COUNTRY_REGION).map(c=>`<option value="${c}">`).join("");
  document.getElementById("fRegionSel").innerHTML='<option value="">—</option>'+REGIONS.map(r=>`<option>${r}</option>`).join("");
}

/* ============ THEME ============ */
const THEME_KEY="rlTheme",THEME_LIGHT_KEY="rlThemeLight",THEME_DARK_KEY="rlThemeDark";
// [value, label, light?, group]
const THEMES=[
  ["light","☀️ Light",true,"Simple"],["dark","🌑 Dark",false,"Simple"],
  ["latte","☕ Catppuccin Latte",true,"Light"],["paper","📜 Paper",true,"Light"],["solarized-light","🌅 Solarized Light",true,"Light"],
  ["gruvbox-light","🌾 Gruvbox Light",true,"Light"],["rose-pine-dawn","🌸 Rosé Pine Dawn",true,"Light"],["high-contrast","◐ High Contrast",true,"Light"],
  ["mocha","🌿 Catppuccin Mocha",false,"Dark"],["macchiato","🌙 Catppuccin Macchiato",false,"Dark"],["frappe","🪻 Catppuccin Frappé",false,"Dark"],
  ["nord","❄️ Nord",false,"Dark"],["gruvbox","🍂 Gruvbox",false,"Dark"],["dracula","🧛 Dracula",false,"Dark"],
  ["solarized-dark","🌌 Solarized Dark",false,"Dark"],["tokyo-night","🌃 Tokyo Night",false,"Dark"],["rose-pine","🌹 Rosé Pine",false,"Dark"],
  ["everforest","🌲 Everforest",false,"Dark"],["kanagawa","🌊 Kanagawa",false,"Dark"],["one-dark","🌘 One Dark",false,"Dark"]];
const SYS_DARK=matchMedia("(prefers-color-scheme: dark)");
function themeOpts(list){const groups=[...new Set(list.map(t=>t[3]))];
  return groups.map(g=>`<optgroup label="${g}">`+list.filter(t=>t[3]===g).map(t=>`<option value="${t[0]}">${t[1]}</option>`).join("")+`</optgroup>`).join("");}
function lsGet(k,d){try{return localStorage.getItem(k)||d;}catch(e){return d;}}
// "system" follows the device's light/dark appearance, using the light and dark themes chosen for it.
function resolveTheme(name){
  if(name!=="system")return THEMES.some(t=>t[0]===name)?name:"mocha";
  const n=SYS_DARK.matches?lsGet(THEME_DARK_KEY,"dark"):lsGet(THEME_LIGHT_KEY,"light");
  return THEMES.some(t=>t[0]===n)?n:(SYS_DARK.matches?"dark":"light");
}
function setThemeAttr(){
  const name=lsGet(THEME_KEY,"mocha"),real=resolveTheme(name),t=THEMES.find(x=>x[0]===real);
  document.documentElement.dataset.theme=real;
  document.documentElement.style.colorScheme=t&&t[2]?"light":"dark";   // native scrollbars and controls match
  document.getElementById("themeSel").value=name;
  document.getElementById("themeSysRow").hidden=name!=="system";
  document.getElementById("themeLightSel").value=lsGet(THEME_LIGHT_KEY,"light");
  document.getElementById("themeDarkSel").value=lsGet(THEME_DARK_KEY,"dark");
}
function applyTheme(name){
  try{localStorage.setItem(THEME_KEY,name);}catch(e){}
  setThemeAttr();
  if(currentView==="dashboard"||currentView==="model")render(); // recolor charts
}
function initTheme(){
  document.getElementById("themeSel").innerHTML=`<optgroup label="Automatic"><option value="system">🌓 Match system</option></optgroup>`+themeOpts(THEMES);
  document.getElementById("themeLightSel").innerHTML=themeOpts(THEMES.filter(t=>t[2]));
  document.getElementById("themeDarkSel").innerHTML=themeOpts(THEMES.filter(t=>!t[2]));
  setThemeAttr();
  SYS_DARK.addEventListener("change",()=>{if(lsGet(THEME_KEY,"")==="system")applyTheme("system");});
}
function cssVar(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim();}
function themeColors(){
  const v=n=>cssVar("--"+n);
  const C={blue:v("blue"),mauve:v("mauve"),green:v("green"),peach:v("peach"),yellow:v("yellow"),
    teal:v("teal"),sapphire:v("sapphire"),pink:v("pink"),maroon:v("maroon"),red:v("red"),lav:v("lavender")};
  return {C, palette:[C.blue,C.mauve,C.green,C.peach,C.teal,C.yellow,C.pink,C.sapphire,C.maroon,C.red]};
}

/* ============ DASHBOARD ============ */
const charts={};
function destroyCharts(){Object.values(charts).forEach(c=>{try{c.destroy();}catch(e){}});}
function finishedBooks(){return BOOKS.filter(b=>b.completed!==false && b.dateFinished && !b.abandoned);}
function median(arr){if(!arr.length)return 0;const s=[...arr].sort((a,b)=>a-b);const m=s.length>>1;
  return s.length%2?s[m]:Math.round((s[m-1]+s[m])/2);}
function hexToRgba(hex,a){
  if(typeof hex!=="string"||hex[0]!=="#"||hex.length<7)return hex;
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${a})`;}

/* ===== central category (genre/subgenre) color system ===== */
// Defaults reference Catppuccin var names so they adapt to the active theme.
const DEFAULT_CAT={Fiction:"sapphire",Nonfiction:"peach",
  Fantasy:"mauve","Sci-Fi":"blue","Literary Fiction":"sky",Satire:"teal",Horror:"red",Thriller:"lavender",
  "Politics & Society":"peach",History:"yellow",Science:"green",Biography:"maroon","Long Form":"pink",Policy:"sapphire",
  // regions
  "North America":"blue","Western Europe":"mauve","Eastern Europe":"red","Asia Pacific":"green",
  "Latin America":"yellow","Middle East":"peach","Africa":"teal",
  // gender
  Men:"blue",Women:"pink","Non-binary":"mauve"};
const CAT_KEY="rlCatColors";
const CPP_SWATCHES=["blue","sapphire","sky","teal","green","yellow","peach","maroon","red","mauve","pink","lavender"];
const EXTENDED_SWATCHES=["#e74c3c","#e67e22","#f39c12","#f1c40f","#2ecc71","#16a085","#1abc9c","#3498db",
  "#2980b9","#9b59b6","#8e44ad","#e84393","#fd79a8","#636e72","#b2bec3","#dfe6e9"];
function getCatColors(){try{return JSON.parse(localStorage.getItem(CAT_KEY))||{};}catch(e){return {};}}
function saveCatColors(m){localStorage.setItem(CAT_KEY,JSON.stringify(m));saveDash();}   // saveDash: batched save to library.json
function resolveCatValue(v){return v&&v.startsWith("cat:")?cssVar("--"+v.slice(4)):v;}
function catColor(name){
  const ov=getCatColors()[name];
  if(ov)return resolveCatValue(ov);
  if(DEFAULT_CAT[name])return cssVar("--"+DEFAULT_CAT[name]);
  let h=0;for(let i=0;i<name.length;i++)h=(h*31+name.charCodeAt(i))>>>0;
  return cssVar("--"+CPP_SWATCHES[h%CPP_SWATCHES.length]);
}

/* --- card registry & layout --- */
const CARD_DEFS={
  genre:{title:'Genre &amp; subgenre <span class="cardsub">· inner: genre, outer: subgenre</span>',name:"Genre & subgenre",build:buildGenre},
  gender:{title:"Author gender",name:"Author gender",build:buildGender},
  region:{title:"Books by region",name:"Books by region",build:buildRegion},
  sub:{title:"Top subgenres",name:"Top subgenres",build:buildSub},
  booksYear:{title:"Books per year",pubTitle:"Books",name:"Books per year",build:buildBooksYear},
  wordsYear:{title:"Words read per year",pubTitle:"Words read",name:"Words read per year",build:buildWordsYear},
};
const LAYOUT_KEY="rlDashLayout";   // legacy per-device layout; read once to migrate into library.json

function ribbonsHtml(){
  const now=new Date(), curYear=now.getFullYear();
  const dayOfYear=Math.max(1,Math.floor((now-new Date(curYear,0,0))/864e5));
  const finished=BOOKS.filter(b=>b.completed!==false && b.dateFinished);
  const yrsArr=finished.map(b=>b.year).filter(Boolean);
  const minYear=yrsArr.length?Math.min(...yrsArr):curYear;
  const totalDays=Math.max(1,Math.floor((now-new Date(minYear,0,1))/864e5)+1);
  const curStats=computeStats(BOOKS.filter(b=>b.year===curYear),dayOfYear);
  const allStats=computeStats(BOOKS,totalDays);
  return statRow("Current year",String(curYear),curStats)+
         statRow("All years",(minYear===curYear?String(curYear):minYear+"–"+curYear),allStats);
}

const SCOPE_LABEL={all:"all books",current:"this year",reading:"currently reading",perennial:"perennials",abandoned:"abandoned books"};
function scopedBooks(scope){
  const cy=new Date().getFullYear();
  const inProgress=b=>!b.dateFinished && !b.abandoned;
  if(scope==="current")return BOOKS.filter(b=>b.year===cy && !b.abandoned);
  if(scope==="reading")return BOOKS.filter(inProgress);
  if(scope==="perennial")return BOOKS.filter(b=>b.perennial);
  if(scope==="abandoned")return BOOKS.filter(b=>b.abandoned);
  return finishedBooks(); // "all" = your read library
}
function dashCtx(){
  const scope=document.getElementById("dashScope").value||"all";
  const all=scopedBooks(scope);
  const allYears=[...new Set(all.map(b=>b.year).filter(Boolean))].sort((a,b)=>a-b);
  const {C,palette}=themeColors();
  const axis={grid:{display:false},ticks:{color:cssVar("--muted")}};                 // category axis (labels shown)
  const valAxis={grid:{display:false},border:{display:false},ticks:{display:false},beginAtZero:true}; // value axis (numbers hidden; we label bar ends)
  return {scope,all,allYears,list:all,C,palette,axis,valAxis,panel:cssVar("--panel"),noLegend:{plugins:{legend:{display:false}}}};
}

/* --- chart builders --- */
// Bars for the per-year charts: by year read (default), or by when the books were first published.
function pubLabel(y,dec){return y<0?`${-y}${dec?"s":""} BC`:`${y}${dec?"s":""}`;}
function yearGroups(ctx){
  if(ctx.by==="pubDecade"||ctx.by==="pubYear"){
    const dec=ctx.by==="pubDecade", k=b=>dec?Math.floor(b.published/10)*10:b.published;
    const bs=ctx.all.filter(b=>b.published);let ks=[...new Set(bs.map(k))].sort((a,b)=>a-b);
    if(dec&&ks.length&&ks[ks.length-1]-ks[0]<=400)ks=Array.from({length:(ks[ks.length-1]-ks[0])/10+1},(_,i)=>ks[0]+i*10);   // keep empty decades so spacing is true
    return {labels:ks.map(x=>pubLabel(x,dec)),groups:ks.map(x=>bs.filter(b=>k(b)===x))};
  }
  const ys=[...new Set(ctx.all.map(b=>b.year).filter(Boolean))].sort((a,b)=>a-b);
  return {labels:ys,groups:ys.map(y=>ctx.all.filter(b=>b.year===y))};
}
function buildBooksYear(id,ctx){
  const {labels:ys,groups}=yearGroups(ctx);
  return new Chart(id,{type:"bar",data:{labels:ys,datasets:[{data:groups.map(g=>g.length),backgroundColor:ctx.C.blue,borderRadius:5,_books:groups}]},
    options:{maintainAspectRatio:false,layout:{padding:{top:18}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")}},
      scales:{x:ctx.axis,y:ctx.valAxis}},
    plugins:[barLabels,barRowClicks]});
}
function buildWordsYear(id,ctx){
  const {labels:ys,groups}=yearGroups(ctx);
  const data=groups.map(g=>g.reduce((s,b)=>s+wordsOf(b),0));
  return new Chart(id,{type:"bar",data:{labels:ys,datasets:[{data,backgroundColor:ctx.C.mauve,borderRadius:5,_books:groups}]},
    options:{maintainAspectRatio:false,layout:{padding:{top:18}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink"),fmt:fmtK},
        tooltip:{callbacks:{label:c=>fmt(c.parsed.y)+" words"}}},
      scales:{x:ctx.axis,y:ctx.valAxis}},
    plugins:[barLabels,barRowClicks]});
}
// Draws labels for inner genres (all) and the N largest subgenres (outer), with a halo for legibility.
const sunburstLabels={
  id:"sunburstLabels",
  afterDatasetsDraw(chart,args,opts){
    const ctx=chart.ctx, ink=opts.ink||"#000", pill=opts.pill||"rgba(0,0,0,.55)";
    chart.data.datasets.forEach((ds,di)=>{
      if(di===0)return;   // inner genre ring: no labels (genres conveyed by color)
      const meta=chart.getDatasetMeta(di); if(!meta||!meta.data)return;
      const idxs=ds.data.map((v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]).slice(0,3).filter(p=>p[0]>0).map(p=>p[1]);
      idxs.forEach(i=>{
        const arc=meta.data[i]; if(!arc)return;
        if((arc.endAngle-arc.startAngle)<0.14)return; // skip too-thin arcs
        const ang=(arc.startAngle+arc.endAngle)/2, r=(arc.innerRadius+arc.outerRadius)/2;
        const x=arc.x+Math.cos(ang)*r, y=arc.y+Math.sin(ang)*r;
        const label=(ds._labels&&ds._labels[i])||""; if(!label)return;
        drawPill(ctx,label,x,y,arc.outerRadius*0.85,ink,pill);   // soft capsule chip; wraps long names
      });
    });
  }
};
// Capsule labels for a single-ring doughnut (e.g. gender) — same look as the sunburst's outer ring.
const wedgeLabels={
  id:"wedgeLabels",
  afterDatasetsDraw(chart,args,opts){
    const ctx=chart.ctx, ink=opts.ink||"#000", pill=opts.pill||"rgba(0,0,0,.55)";
    const ds=chart.data.datasets[0]; const meta=chart.getDatasetMeta(0); if(!ds||!meta||!meta.data)return;
    meta.data.forEach((arc,i)=>{
      if(!arc||(arc.endAngle-arc.startAngle)<0.14)return; // skip too-thin slivers
      const label=(ds._labels&&ds._labels[i])||(chart.data.labels&&chart.data.labels[i])||""; if(!label)return;
      const ang=(arc.startAngle+arc.endAngle)/2, r=(arc.innerRadius+arc.outerRadius)/2;
      const x=arc.x+Math.cos(ang)*r, y=arc.y+Math.sin(ang)*r;
      drawPill(ctx,label,x,y,arc.outerRadius*0.85,ink,pill);
    });
  }
};
// Value label just past the end of each bar (works for horizontal indexAxis:"y" and vertical bars).
const barLabels={
  id:"barLabels",
  afterDatasetsDraw(chart,args,opts){
    const horizontal=chart.options.indexAxis==="y";
    const fmtFn=(opts&&opts.fmt)||(v=>String(v));
    const ctx=chart.ctx;
    ctx.save();
    ctx.fillStyle=(opts&&opts.ink)||"#000";
    ctx.font="600 11px -apple-system,Segoe UI,Roboto,sans-serif";
    chart.data.datasets.forEach((ds,di)=>{
      const meta=chart.getDatasetMeta(di); if(!meta||meta.hidden||!meta.data)return;
      meta.data.forEach((el,i)=>{
        const v=ds.data[i]; if(v==null||v===0)return;
        const t=fmtFn(v);
        if(horizontal){ctx.textAlign="left";ctx.textBaseline="middle";ctx.fillText(t,el.x+6,el.y);}
        else{ctx.textAlign="center";ctx.textBaseline="bottom";ctx.fillText(t,el.x,el.y-5);}
      });
    });
    ctx.restore();
  }
};
// Click a bar → floating list of the books in that bucket (datasets carry _books aligned to labels).
// In a bar chart, anywhere in a bar's row or column counts, including its label, so thin bars are easy to hit.
function barBooksTarget(e,els,chart){
  if(els&&els.length)return els[0];
  if(chart.config.type!=="bar"||!e)return null;
  const horiz=chart.options.indexAxis==="y", sc=horiz?chart.scales.y:chart.scales.x;
  if(!sc)return null;
  const p=horiz?e.y:e.x, n=(chart.data.labels||[]).length;
  if(horiz?(p<sc.top||p>sc.bottom):(p<sc.left||p>sc.right))return null;
  const i=Math.round(sc.getValueForPixel(p));
  return i>=0&&i<n?{datasetIndex:0,index:i}:null;
}
function barBooksHover(e,els,chart){
  const c=chart&&chart.canvas;if(c)c.style.cursor=barBooksTarget(e,els,chart)?"pointer":"";
}
// Chart.js only reports clicks inside the plot area; this passes clicks and hovers on the axis labels through too.
const barRowClicks={id:"barRowClicks",afterEvent(chart,args){
  if(args.inChartArea)return;const e=args.event;
  if(e.type==="click")barBooksOnClick(e,[],chart);else if(e.type==="mousemove")barBooksHover(e,[],chart);}};
function barBooksOnClick(e,els,chart){
  const el=barBooksTarget(e,els,chart);if(!el)return;
  const ds=chart.data.datasets[el.datasetIndex];
  const books=(ds&&ds._books&&ds._books[el.index])||[];
  const label=(ds&&ds._labels&&ds._labels[el.index])||(chart.data.labels&&chart.data.labels[el.index])||"";
  showBarBooks(String(label), books);
}
function showBarBooks(label,books){
  const t=document.getElementById("barBooksTitle"), body=document.getElementById("barBooksBody");
  t.textContent=`${label} — ${books.length} book${books.length!==1?"s":""}`;
  const sorted=[...books].sort((a,b)=>String(a.title||"").localeCompare(String(b.title||"")));
  body.innerHTML=books.length?sorted.map((b,i)=>{
    const au=[b.authorFirst,b.authorLast].filter(Boolean).join(" ");
    return `<div class="bb-item clickable" data-i="${i}" role="button" tabindex="0"><div class="bb-title">${escapeHtml(b.title||"Untitled")}</div>${au?`<div class="bb-author">${escapeHtml(au)}</div>`:""}</div>`;
  }).join(""):`<div class="muted" style="font-size:12.5px">No books.</div>`;
  body.onclick=e=>{const it=e.target.closest(".bb-item[data-i]");if(it)openProfile(sorted[+it.dataset.i],sorted);};
  body.onkeydown=e=>{if(e.key==="Enter"){const it=e.target.closest(".bb-item[data-i]");if(it)openProfile(sorted[+it.dataset.i],sorted);}};
  const w=document.getElementById("barBooksWin");
  w.style.left="50%";w.style.top="90px";w.style.transform="translateX(-50%)";w.style.width="380px";w.style.height="460px";w.style.position="fixed";w.style.margin="0";w.style.display="flex";
}
function buildGenre(id,ctx){
  const gset=ctx.list.filter(b=>b.genre==="Fiction"||b.genre==="Nonfiction");
  const subsFor=g=>{const m={};gset.filter(b=>b.genre===g).forEach(b=>{const s=b.subgenre||"(unspecified)";m[s]=(m[s]||0)+1;});
    return Object.entries(m).sort((a,b)=>b[1]-a[1]);};
  const ficS=subsFor("Fiction"), nonS=subsFor("Nonfiction");
  const ficTot=ficS.reduce((s,e)=>s+e[1],0), nonTot=nonS.reduce((s,e)=>s+e[1],0);
  const outerLabels=[...ficS.map(e=>e[0]),...nonS.map(e=>e[0])];
  const outerData=[...ficS.map(e=>e[1]),...nonS.map(e=>e[1])];
  const outerColors=outerLabels.map(catColor);   // per-subgenre color (consistent app-wide)
  // books behind each wedge (inner = genre, outer = subgenre) for click-to-list
  const innerBooks=[gset.filter(b=>b.genre==="Fiction"),gset.filter(b=>b.genre==="Nonfiction")];
  const outerBooks=[...ficS.map(([s])=>gset.filter(b=>b.genre==="Fiction"&&(b.subgenre||"(unspecified)")===s)),
                    ...nonS.map(([s])=>gset.filter(b=>b.genre==="Nonfiction"&&(b.subgenre||"(unspecified)")===s))];
  const ink=cssVar("--ink");
  return new Chart(id,{type:"doughnut",data:{labels:outerLabels,datasets:[
      {data:[ficTot,nonTot],backgroundColor:[catColor("Fiction"),catColor("Nonfiction")],borderColor:cssVar("--ink"),borderWidth:0.5,weight:0.7,_labels:["Fiction","Nonfiction"],_books:innerBooks},
      {data:outerData,backgroundColor:outerColors,borderColor:cssVar("--ink"),borderWidth:0.5,weight:1.1,_labels:outerLabels,_books:outerBooks}]},
    options:{maintainAspectRatio:false,cutout:"26%",onClick:barBooksOnClick,onHover:barBooksHover,plugins:{legend:{display:false},
      sunburstLabels:{ink:ink,pill:hexToRgba(ctx.panel,0.78)},
      tooltip:{callbacks:{title:cs=>{const c=cs[0];if(!c)return "";const ds=c.dataset;return (ds._labels&&ds._labels[c.dataIndex])||c.label||"";},
        label:c=>{const ds=c.dataset,tot=ds.data.reduce((a,b)=>a+b,0);return ` ${fmt(c.parsed)} book${c.parsed===1?"":"s"} (${tot?Math.round(c.parsed/tot*100):0}%)`;}}}}},
    plugins:[sunburstLabels]});
}
function buildGender(id,ctx){
  const genders=["Men","Women","Non-binary"]
    .map(g=>[g,ctx.list.filter(b=>b.gender===g)]).filter(p=>p[1].length);
  const ink=cssVar("--ink");
  return new Chart(id,{type:"doughnut",data:{labels:genders.map(p=>p[0]),
    datasets:[{data:genders.map(p=>p[1].length),backgroundColor:genders.map(p=>catColor(p[0])),borderColor:ink,borderWidth:0.5,_labels:genders.map(p=>p[0]),_books:genders.map(p=>p[1])}]},
    options:{maintainAspectRatio:false,cutout:"26%",onClick:barBooksOnClick,onHover:barBooksHover,plugins:{legend:{display:false},
      wedgeLabels:{ink:ink,pill:hexToRgba(ctx.panel,0.78)},
      tooltip:{callbacks:{title:cs=>{const c=cs[0];if(!c)return "";const ds=c.dataset;return (ds._labels&&ds._labels[c.dataIndex])||c.label||"";},
        label:c=>{const ds=c.dataset,tot=ds.data.reduce((a,b)=>a+b,0);return ` ${fmt(c.parsed)} book${c.parsed===1?"":"s"} (${tot?Math.round(c.parsed/tot*100):0}%)`;}}}}},
    plugins:[wedgeLabels]});
}
function buildRegion(id,ctx){
  const pairs=REGIONS.map(r=>[r,ctx.list.filter(b=>b.region===r)]).filter(p=>p[1].length).sort((a,b)=>b[1].length-a[1].length);
  return new Chart(id,{type:"bar",data:{labels:pairs.map(p=>p[0]),
    datasets:[{data:pairs.map(p=>p[1].length),backgroundColor:pairs.map(p=>catColor(p[0])),borderRadius:5,_books:pairs.map(p=>p[1])}]},
    options:{indexAxis:"y",maintainAspectRatio:false,layout:{padding:{right:40}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")}},
      scales:{x:ctx.valAxis,y:wrapYAxis(ctx)}},
    plugins:[barLabels,barRowClicks]});
}
function buildSub(id,ctx){
  const m={};ctx.list.forEach(b=>{if(b.subgenre)(m[b.subgenre]=m[b.subgenre]||[]).push(b);});
  const pairs=Object.entries(m).sort((a,b)=>b[1].length-a[1].length).slice(0,8);
  return new Chart(id,{type:"bar",data:{labels:pairs.map(p=>p[0]),
    datasets:[{data:pairs.map(p=>p[1].length),backgroundColor:pairs.map(p=>catColor(p[0])),borderRadius:5,_books:pairs.map(p=>p[1])}]},
    options:{indexAxis:"y",maintainAspectRatio:false,layout:{padding:{right:40}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")}},
      scales:{x:ctx.valAxis,y:wrapYAxis(ctx)}},
    plugins:[barLabels,barRowClicks]});
}

/*@include tiles.js*/
/*@include profile.js*/
/*@include queue.js*/
/*@include columns.js*/
/*@include features.js*/
/* --- settings --- */
function openSettings(){
  setThemeAttr();
  // always open on the Theme tab
  document.querySelectorAll(".set-tab").forEach((x,i)=>x.classList.toggle("active",i===0));
  document.querySelectorAll(".set-pane").forEach(p=>{p.hidden = p.dataset.spane!=="theme";});
  renderCatColorList(); renderCatPalette();
  renderLibraries(); renderFeatureSettings();
  document.getElementById("settingsOverlay").classList.add("open");
}
function closeSettings(){document.getElementById("settingsOverlay").classList.remove("open");}
/* ----- category color picker ----- */
const CAT_GROUPS=()=>[["Genre",["Fiction","Nonfiction"]],["Subgenre",SUBGENRES],
  ["Region",REGIONS],["Gender",["Men","Women","Non-binary"]]];
let catSel=null;
function renderCatColorList(){
  const chip=name=>`<button class="catchip ${catSel===name?'sel':''}" data-cat="${name}">
       <span class="sw" style="background:${catColor(name)}"></span>${escapeHtml(name)}</button>`;
  document.getElementById("catColorList").innerHTML=CAT_GROUPS().map(([label,names])=>
    `<div class="catgroup"><div class="catgroup-label">${label}</div><div class="catgroup-chips">${names.map(chip).join("")}</div></div>`).join("");
}
function renderCatPalette(){
  const host=document.getElementById("catPalette");
  if(!catSel){host.style.display="none";return;}
  const cur=catColor(catSel), ov=getCatColors()[catSel];
  host.style.display="block";
  host.innerHTML=`
    <div class="pphead">Color for “${escapeHtml(catSel)}”
      <button class="btn ghost" id="catUseDefault" style="padding:2px 7px;float:right">Use default</button></div>
    <div class="pplabel">Catppuccin (follows your theme)</div>
    <div class="swrow">${CPP_SWATCHES.map(n=>`<button class="swatch ${ov==='cat:'+n?'active':''}" title="${n}" data-set="cat:${n}" style="background:${cssVar('--'+n)}"></button>`).join("")}</div>
    <div class="pplabel">More colors</div>
    <div class="swrow">${EXTENDED_SWATCHES.map(h=>`<button class="swatch ${(ov||'').toLowerCase()===h?'active':''}" data-set="${h}" style="background:${h}"></button>`).join("")}</div>
    <div class="hexrow">
      <input type="color" class="nativecol" id="catNative" value="${/^#/.test(cur)?cur:'#888888'}" title="Custom color">
      <input type="text" id="catHex" placeholder="#rrggbb" value="${/^#/.test(cur)?cur:''}">
      <button class="btn" id="catHexApply">Apply hex</button>
    </div>`;
}
function setCatColor(value){
  if(!catSel)return;
  const m=getCatColors(); m[catSel]=value; saveCatColors(m);
  renderCatColorList(); renderCatPalette(); render();
}
function clearCatColor(){
  if(!catSel)return;
  const m=getCatColors(); delete m[catSel]; saveCatColors(m);
  renderCatColorList(); renderCatPalette(); render();
}

/* ============ MODEL TAB ============ */
let TRAIN_DATA=[];
try{TRAIN_DATA=JSON.parse(document.getElementById("traindata").textContent);}catch(e){TRAIN_DATA=[];}
/* ============ HIGHLIGHTS TAB ============ */
// Perennial Shelf: one row per unique perennial work (deduped by title+author), with times read & last read.
function renderPerennialShelf(){
  const host=document.getElementById("perennialShelf");
  const groups={};
  BOOKS.filter(b=>b.perennial).forEach(b=>{const k=bookKey(b);(groups[k]=groups[k]||[]).push(b);});
  const rows=Object.values(groups).map(readings=>{
    const b0=readings[0];
    const finishedDates=readings.map(r=>r.dateFinished).filter(Boolean).sort();
    return {b:b0, title:b0.title||"Untitled",
      author:[b0.authorFirst,b0.authorLast].filter(Boolean).join(" "),
      times:timesRead(b0), last:finishedDates.slice(-1)[0]||""};
  }).sort((a,b)=> b.times-a.times || (a.last<b.last?1:a.last>b.last?-1:0) || a.title.localeCompare(b.title));
  document.getElementById("count").textContent=rows.length?`${rows.length} perennial${rows.length!==1?"s":""}`:"";
  if(!rows.length){
    host.innerHTML=`<div class="empty">No perennials yet. Open a book and check <b>★ Perennial</b> to add it to your shelf.</div>`;
    return;
  }
  const totalReads=rows.reduce((s,r)=>s+r.times,0);
  const top=rows[0];
  const summary=`<div class="shelf-summary"><b>${rows.length}</b> perennial title${rows.length!==1?"s":""} · `+
    `<b>${totalReads}</b> total reading${totalReads!==1?"s":""}`+
    (top&&top.times>1?` · most re-read: <b>${escapeHtml(top.title)}</b> (${top.times}×)`:"")+`</div>`;
  const body=rows.map(r=>`<tr data-id="${r.b.id}">
      <td class="title">${escapeHtml(r.title)}</td>
      <td>${escapeHtml(r.author)}</td>
      <td class="num">${r.times>1?`<strong>${r.times}</strong>`:1}</td>
      <td>${r.last?escapeHtml(r.last):'<span class="muted">—</span>'}</td></tr>`).join("");
  host.innerHTML=summary+`<div class="tablewrap"><table>
      <thead><tr><th>Title</th><th>Author</th><th class="num">Times read</th><th>Last read</th></tr></thead>
      <tbody id="shelfRows">${body}</tbody></table></div>`;
  colToggle(host.querySelector("table"),"perennial");
  host.querySelectorAll("#shelfRows tr").forEach(tr=>{
    tr.classList.add("perennial-row");
    tr.onclick=()=>{const bk=BOOKS.find(b=>String(b.id)===tr.dataset.id);if(bk)openProfile(bk,rows.map(r=>r.b));};});
}
/* ============ VOCABULARY ============ */
// A highlight of a single word (optionally with punctuation) is treated as a vocab lookup.
function isVocabText(t){t=(t||"").trim();return !!t && !/\s/.test(t) && /[A-Za-z]/.test(t);}
function vocabWord(t){return (t||"").trim().replace(/^[^A-Za-z'’-]+|[^A-Za-z'’-]+$/g,"");}
// One entry per (book, word); dedupes repeats of the same word within a title.
function vocabItems(){
  const seen=new Set(), out=[];
  HL.forEach(h=>{ if(!isVocabText(h.text))return; const w=vocabWord(h.text); if(w.length<2)return;
    const key=h.key||normTitle(h.title); const id=key+"|"+w.toLowerCase();
    if(seen.has(id))return; seen.add(id);
    out.push({key,title:h.title||key,word:w,added:h.added||null}); });
  return out;
}
// Fetch a definition from the free Dictionary API; cache in DEFS (persisted). Returns after resolving.
async function fetchDefinition(word){
  const k=word.toLowerCase();
  if(DEFS[k])return DEFS[k];
  if(typeof fetch!=="function")return null;
  try{
    const r=await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/"+encodeURIComponent(k));
    if(!r.ok){DEFS[k]={ok:false};return DEFS[k];}
    const j=await r.json(); const e=Array.isArray(j)?j[0]:null;
    const m=e&&e.meanings&&e.meanings[0]; const d=m&&m.definitions&&m.definitions[0];
    DEFS[k]=d?{ok:true,def:d.definition,pos:m.partOfSpeech||""}:{ok:false};
  }catch(e){DEFS[k]={ok:false};}
  return DEFS[k];
}
// Fetch all missing definitions with light concurrency, then persist + re-render.
let vocabFetching=false;
async function fetchMissingDefs(words){
  const need=[...new Set(words.map(w=>w.toLowerCase()))].filter(w=>!DEFS[w]);
  if(!need.length || vocabFetching)return;
  vocabFetching=true;
  const q=need.slice();
  const worker=async()=>{ while(q.length){const w=q.shift(); await fetchDefinition(w);} };
  await Promise.all([worker(),worker(),worker()]);   // 3 at a time
  vocabFetching=false;
  persist(); if(currentView==="vocab")renderVocab();
}
function defText(word){
  const e=DEFS[word.toLowerCase()];
  if(!e)return `<span class="muted">Looking up…</span>`;
  if(!e.ok)return `<span class="muted">No definition found</span>`;
  return `${e.pos?`<i class="vpos">${escapeHtml(e.pos)}</i> `:""}${escapeHtml(e.def)}`;
}
function renderVocabNav(byKey){
  const nav=document.getElementById("vocabNav"); if(!nav)return;
  const total=Object.values(byKey).reduce((s,a)=>s+a.length,0);
  if(VOCAB_SELECTED && !byKey[VOCAB_SELECTED])VOCAB_SELECTED=null;
  const titles=Object.keys(byKey).map(k=>({key:k,title:byKey[k][0].title||k,n:byKey[k].length}))
    .sort((a,b)=>a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  const item=(key,label,count,sel)=>`<div class="navitem ${sel?"sel":""}" data-key="${key==null?"":encodeURIComponent(key)}">`+
    `<span class="t">${escapeHtml(label)}</span><span class="c">${count}</span></div>`;
  nav.innerHTML=item(null,"All words",total,!VOCAB_SELECTED)+titles.map(t=>item(t.key,t.title,t.n,VOCAB_SELECTED===t.key)).join("");
}
function renderVocab(){
  const q=document.getElementById("vocabSearch").value.trim().toLowerCase();
  const all=vocabItems();
  const navGroups={}; all.forEach(it=>{(navGroups[it.key]=navGroups[it.key]||[]).push(it);});
  renderVocabNav(navGroups);
  let items=all;
  if(VOCAB_SELECTED)items=items.filter(it=>it.key===VOCAB_SELECTED);
  if(q)items=items.filter(it=>it.word.toLowerCase().includes(q)||(it.title||"").toLowerCase().includes(q));
  const groups={}; items.forEach(it=>{(groups[it.key]=groups[it.key]||[]).push(it);});
  const keys=Object.keys(groups).sort((a,b)=>(groups[a][0].title||a).toLowerCase().localeCompare((groups[b][0].title||b).toLowerCase()));
  document.getElementById("vocabCount").textContent=
    `${items.length} word${items.length!==1?"s":""} · ${keys.length} book${keys.length!==1?"s":""}`;
  document.getElementById("vocabGroups").innerHTML=keys.length?keys.map(k=>{
    const arr=groups[k].slice().sort((a,b)=>a.word.toLowerCase().localeCompare(b.word.toLowerCase()));
    return `<div class="card" style="margin-bottom:12px">
      <h3 style="text-transform:none;color:var(--ink)">${escapeHtml(arr[0].title||k)}<span class="cardsub">${arr.length} word${arr.length!==1?"s":""}</span></h3>
      <div class="vocab-list">${arr.map(it=>`<div class="vocab-item"><span class="vword">${escapeHtml(it.word)}</span><span class="vdef">${defText(it.word)}</span></div>`).join("")}</div></div>`;
  }).join(""):(all.length?`<div class="empty">No words match.</div>`
    :`<div class="empty">No vocabulary yet. Highlight a single word on your Kindle and it shows up here.</div>`);
  // auto-fetch any missing definitions for what's shown
  fetchMissingDefs(items.map(it=>it.word));
}
// Left nav: every title with highlights (respects the ★ filter); click to focus one title.
function renderHlNav(){
  const nav=document.getElementById("hlNav"); if(!nav)return;
  const favOnly=document.getElementById("hlFavOnly").checked;
  const base=favOnly?HL.filter(h=>h.fav):HL;
  const g={}; base.forEach(h=>{(g[h.key]=g[h.key]||[]).push(h);});
  if(HL_SELECTED && !g[HL_SELECTED])HL_SELECTED=null;        // selected title dropped out of the filter
  const total=base.length;
  const titles=Object.keys(g).map(k=>({key:k,title:(g[k][0].title||k),n:g[k].length}))
    .sort((a,b)=>a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  const item=(key,label,count,sel)=>`<div class="navitem ${sel?"sel":""}" data-key="${key==null?"":encodeURIComponent(key)}">`+
    `<span class="t">${escapeHtml(label)}</span><span class="c">${count}</span></div>`;
  nav.innerHTML=item(null,"All highlights",total,!HL_SELECTED)+
    titles.map(t=>item(t.key,t.title,t.n,HL_SELECTED===t.key)).join("");
}
function renderHighlightsView(){
  const q=document.getElementById("hlSearch").value.trim().toLowerCase();
  const favOnly=document.getElementById("hlFavOnly").checked;
  renderHlNav();
  let items=favOnly?HL.filter(h=>h.fav):HL.slice();
  if(HL_SELECTED)items=items.filter(h=>h.key===HL_SELECTED);       // focus one title
  if(q)items=items.filter(h=>(h.text||"").toLowerCase().includes(q)||(h.title||"").toLowerCase().includes(q));
  const groups={};items.forEach(h=>{(groups[h.key]=groups[h.key]||[]).push(h);});
  const keys=Object.keys(groups).sort((a,b)=>groups[b].length-groups[a].length);
  document.getElementById("hlViewCount").textContent=
    `${items.length} highlight${items.length!==1?"s":""} · ${keys.length} book${keys.length!==1?"s":""}`;
  let upd="";
  if(HL_UPDATED){const d=new Date(HL_UPDATED);
    upd=isNaN(d)?"":"Highlights last updated "+d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});}
  document.getElementById("hlUpdated").textContent=upd;
  const meta=hlMeta;
  document.getElementById("hlGroups").innerHTML=keys.length?keys.map(k=>{
    const arr=groups[k],g0=arr[0];
    return `<div class="card" style="margin-bottom:12px">
      <h3 style="text-transform:none;color:var(--ink)">${bookForHighlightKey(k)?`<span class="hl-booklink" data-hlkey="${encodeURIComponent(k)}" title="Open the book's profile">${escapeHtml(g0.title||k)}</span>`:escapeHtml(g0.title||k)}
        <span class="cardsub">${escapeHtml(g0.author||"")}${g0.author?" · ":""}${arr.length}</span></h3>
      <div class="hl-list" style="max-height:none">${arr.map(h=>`<div class="hl-item">
        <div class="hl-text">${escapeHtml(h.text)}</div><div class="hl-meta">${meta(h)}${favBtn(h)}</div></div>`).join("")}</div></div>`;
  }).join(""):(HL.length?`<div class="empty">No highlights match.</div>`
    :`<div class="empty">No highlights yet. Import them from your Kindle, or add your own from a book’s editor.</div>`);
}

/* ============ TOAST ============ */
let toastT;function toast(m){const t=document.getElementById("toast");if(typeof undoT!=="undefined")clearTimeout(undoT);t.classList.remove("undo");t.textContent=m;t.classList.add("show");
  clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("show"),2200);}

/* ============ EVENTS ============ */
document.getElementById("addBtn").onclick=()=>openModal(null);
document.getElementById("closeBtn").onclick=closeModal;
document.getElementById("cancelBtn").onclick=closeModal;
document.getElementById("saveBtn").onclick=saveBook;
document.getElementById("deleteBtn").onclick=deleteBook;
document.getElementById("fillBtn").onclick=autofill;
document.getElementById("afTitle").addEventListener("blur",maybeSuggestSplit);
document.getElementById("afTitle").addEventListener("input",renderAutocomplete);
document.getElementById("afTitle").addEventListener("blur",()=>setTimeout(()=>{document.getElementById("acList").style.display="none";},150));
document.getElementById("acList").addEventListener("mousedown",e=>{
  const it=e.target.closest(".ac-item"); if(!it)return;
  e.preventDefault();                                  // keep focus, avoid blur race
  const src=BOOKS.find(b=>bookKey(b)===decodeURIComponent(it.dataset.key));
  if(src)fillFromBook(src);
});
document.getElementById("pubLookup").onclick=lookupPublished;
// editor highlights
document.getElementById("hlAddToggle").onclick=()=>{const p=document.getElementById("hlPaste");
  p.style.display=p.style.display==="none"?"block":"none";if(p.style.display==="block")document.getElementById("hlText").focus();};
document.getElementById("hlCancelBtn").onclick=()=>{document.getElementById("hlPaste").style.display="none";document.getElementById("hlText").value="";};
document.getElementById("hlSaveBtn").onclick=()=>{
  if(!editing){toast("Save the book first, then add highlights");return;}
  const parsed=parseHighlightText(document.getElementById("hlText").value);
  if(!parsed.length){toast("Nothing to add");return;}
  addManualHighlights(editing,parsed);
  document.getElementById("hlText").value="";document.getElementById("hlPaste").style.display="none";
  renderHlList(editing);render();toast(`Added ${parsed.length} highlight${parsed.length!==1?"s":""}`);};
document.getElementById("hlList").addEventListener("click",e=>{
  const btn=e.target.closest(".hl-del");if(!btn||!editing)return;
  deleteHighlight(btn.dataset.id);renderHlList(editing);render();});
// highlights window + draggable/resizable panels
document.getElementById("hlWinBtn").onclick=()=>openHighlightsWindow(editing);
document.getElementById("hlWinClose").onclick=()=>document.getElementById("hlWindow").style.display="none";
makeDraggable(document.getElementById("hlWindow"),document.getElementById("hlWinHead"));
makeResizable(document.getElementById("hlWindow"),document.getElementById("hlWinGrip"));
// Rename the active library: write library.json with the new name, keep its saved snapshot in sync,
// and surface any failure in the status pill (used by the title dbl-click AND the Library settings tab).
async function renameLibrary(v){
  v=(v||"").trim(); const cur=LIB_NAME||"My Library";
  if(!v||v===cur)return false;
  const st=document.getElementById("statusText");
  try{
    LIB_NAME=v;updateBrand();touchData();
    const data=serialize();
    try{localStorage.setItem(LS_KEY,data);}catch(_){}     // isolate: a storage error must not block the file write
    if(isNative){
      if(!DATA_LOADED)throw new Error("no library loaded");
      await tauriInvoke("write_library",{contents:data});
      setStatus("native");await renameSnapshot(cur,v);
      toast(`Renamed to “${v}”`);
    }else if(fileHandle){
      const w=await fileHandle.createWritable();await w.write(data);await w.close();
      setStatus("live");await renameSnapshot(cur,v);
      toast(`Renamed to “${v}”`);
    }else{
      toast(`Renamed to “${v}”. Export to save the change to your file.`);doExport();
    }
    renderLibraries();
    return true;
  }catch(e){
    const msg="Rename save failed: "+((e&&e.message)||e);
    toast(msg); if(st)st.textContent=msg;
    return false;
  }
}
// Double-click the title to rename; Enter saves, Escape cancels.
(function(){const brand=document.getElementById("brandName");brand.title="Double-click to rename";
  brand.addEventListener("dblclick",()=>{
    const cur=LIB_NAME||"My Library";
    const inp=document.createElement("input");inp.className="brand-edit";inp.value=cur;
    brand.replaceWith(inp);inp.focus();inp.select();
    let done=false;
    const finish=async save=>{if(done)return;done=true;
      const v=inp.value.trim();
      inp.replaceWith(brand);
      if(save&&v&&v!==cur){await renameLibrary(v);} else updateBrand();
    };
    inp.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();finish(true);}
      else if(e.key==="Escape"){e.preventDefault();finish(false);}});
    inp.addEventListener("blur",()=>finish(true));
  });
})();
document.getElementById("connectBtn").onclick=connectFile;
document.getElementById("importBtn").onclick=doImport;
document.getElementById("reloadBtn").onclick=loadLatest;
document.getElementById("exportBtn").onclick=doExport;
document.getElementById("overlay").onclick=e=>{if(e.target.id==="overlay")closeModal();};
["search","fYear","fGenre","fRegion"].forEach(id=>document.getElementById(id).addEventListener("input",render));
// bar-books popup window
document.getElementById("barBooksClose").onclick=()=>document.getElementById("barBooksWin").style.display="none";
makeDraggable(document.getElementById("barBooksWin"),document.getElementById("barBooksHead"));
makeResizable(document.getElementById("barBooksWin"),document.getElementById("barBooksGrip"));
document.querySelectorAll(".tab").forEach(t=>t.onclick=()=>{
  document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));t.classList.add("active");
  currentView=t.dataset.view;render();});
// ---- drag-to-reorder tabs (cached in localStorage and saved in library.json, so it syncs across devices) ----
const TABS_ORDER_KEY="readingListTabOrder";
const DEFAULT_TAB_ORDER=["library","reading","queue","dashboard","model","highlights","vocab","perennial"];
function getTabOrder(){
  try{const s=JSON.parse(localStorage.getItem(TABS_ORDER_KEY));
    if(Array.isArray(s)){const known=new Set(DEFAULT_TAB_ORDER);
      const ordered=s.filter(v=>known.has(v));
      DEFAULT_TAB_ORDER.forEach((v,i)=>{if(ordered.includes(v))return;   // heal: a new tab goes after its neighbor in the default order
        const prev=DEFAULT_TAB_ORDER.slice(0,i).reverse().find(x=>ordered.includes(x));
        ordered.splice(prev?ordered.indexOf(prev)+1:0,0,v);});
      return ordered;}}catch(e){}
  return DEFAULT_TAB_ORDER.slice();
}
function applyTabOrder(){
  const tabsEl=document.querySelector(".tabs");if(!tabsEl)return;
  const actions=tabsEl.querySelector(".actions");
  getTabOrder().forEach(v=>{const btn=tabsEl.querySelector(`.tab[data-view="${v}"]`);
    if(btn)tabsEl.insertBefore(btn,actions);});   // move into saved order, always before the action buttons
}
// Pointer-based dragging (HTML5 drag-and-drop is unreliable in the Tauri/WKWebView Mac app).
function saveTabOrder(){localStorage.setItem(TABS_ORDER_KEY,
  JSON.stringify([...document.querySelectorAll(".tabs .tab")].map(x=>x.dataset.view)));saveDash();}
let tabDragMoved=false;   // set true when a real drag happened, to suppress the click that follows
function initTabDrag(){
  const tabsEl=document.querySelector(".tabs");if(!tabsEl)return;
  let dragEl=null,startX=0,dragging=false;
  function reorderTo(clientX){
    const others=[...tabsEl.querySelectorAll(".tab")].filter(t=>t!==dragEl);
    let target=null;
    for(const t of others){const r=t.getBoundingClientRect();
      if(clientX < r.left + r.width/2){target=t;break;}}
    tabsEl.insertBefore(dragEl, target || tabsEl.querySelector(".actions"));
  }
  function onMove(e){
    if(!dragEl)return;
    if(!dragging){ if(Math.abs(e.clientX-startX)<5)return; dragging=true; tabDragMoved=true;
      dragEl.classList.add("tab-dragging"); document.body.style.userSelect="none"; }
    reorderTo(e.clientX); e.preventDefault();
  }
  function onUp(){
    document.removeEventListener("pointermove",onMove);
    document.removeEventListener("pointerup",onUp);
    if(dragEl)dragEl.classList.remove("tab-dragging");
    document.body.style.userSelect="";
    if(dragging){ saveTabOrder(); setTimeout(()=>{tabDragMoved=false;},0); }  // clear after the click fires
    dragEl=null;dragging=false;
  }
  tabsEl.querySelectorAll(".tab").forEach(t=>{
    t.addEventListener("pointerdown",e=>{ if(e.button!==0)return;
      dragEl=t;startX=e.clientX;dragging=false;
      document.addEventListener("pointermove",onMove);
      document.addEventListener("pointerup",onUp);
    });
    // if this turned into a drag, swallow the click so the view doesn't switch
    t.addEventListener("click",e=>{ if(tabDragMoved){e.stopPropagation();e.preventDefault();} },true);
  });
}
applyTabOrder(); initTabDrag();
// ---- swipe left/right to switch tabs (touch devices) ----
function switchTabByOffset(dir){
  if(document.querySelector(".overlay.open"))return;        // don't switch while a modal is open
  const tabs=[...document.querySelectorAll(".tabs .tab")].filter(t=>!t.hidden);
  let i=tabs.findIndex(t=>t.dataset.view===currentView); if(i<0)return;
  const j=Math.min(tabs.length-1,Math.max(0,i+dir)); if(j===i)return;
  tabs.forEach(x=>x.classList.remove("active")); tabs[j].classList.add("active");
  currentView=tabs[j].dataset.view; render();
  try{tabs[j].scrollIntoView({inline:"nearest",block:"nearest"});}catch(_){}
}
(function initSwipeTabs(){
  const inHScroll=el=>{ for(let n=el;n&&n!==document.body;n=n.parentElement){
    if(n.scrollWidth-n.clientWidth>4){const ov=getComputedStyle(n).overflowX; if(ov==="auto"||ov==="scroll")return true;} } return false; };
  let sx=0,sy=0,st=0,starget=null;
  // touchstart stays trivial (just record) — no style reads, so it can't add latency to taps/scrolls
  document.addEventListener("touchstart",e=>{
    if(e.touches.length!==1){starget=null;return;}
    const p=e.touches[0]; sx=p.clientX; sy=p.clientY; st=Date.now(); starget=e.target;
  },{passive:true});
  document.addEventListener("touchend",e=>{
    const t=starget; starget=null; if(!t)return;
    const p=e.changedTouches[0]; if(!p)return;
    const dx=p.clientX-sx, dy=p.clientY-sy;
    if(Date.now()-st>=800 || Math.abs(dx)<60 || Math.abs(dx)<=Math.abs(dy)*1.8)return;  // not a horizontal swipe
    // only now (rarely) do the costlier ignore checks
    if(t.closest&&t.closest("input,textarea,select,button,a,.tabs,.floatwin,.modal,canvas"))return;
    if(inHScroll(t))return;
    switchTabByOffset(dx<0?1:-1);   // swipe left → next tab, swipe right → previous
  },{passive:true});
})();
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeModal();closeSettings();document.getElementById("exportOverlay").classList.remove("open");}});
document.getElementById("themeSel").addEventListener("change",e=>applyTheme(e.target.value));
document.getElementById("themeLightSel").addEventListener("change",e=>{try{localStorage.setItem(THEME_LIGHT_KEY,e.target.value);}catch(_){}applyTheme("system");});
document.getElementById("themeDarkSel").addEventListener("change",e=>{try{localStorage.setItem(THEME_DARK_KEY,e.target.value);}catch(_){}applyTheme("system");});
document.getElementById("dashScope").addEventListener("change",renderDashboard);
document.getElementById("hlSearch").addEventListener("input",renderHighlightsView);
document.getElementById("hlFavOnly").addEventListener("change",renderHighlightsView);
document.getElementById("hlDedupeBtn").onclick=cleanupDuplicates;
document.getElementById("vocabSearch").addEventListener("input",renderVocab);
document.getElementById("vocabNav").addEventListener("click",e=>{
  const it=e.target.closest(".navitem"); if(!it)return;
  VOCAB_SELECTED=it.dataset.key?decodeURIComponent(it.dataset.key):null;
  renderVocab();});
document.getElementById("vocabLookupBtn").onclick=()=>{
  const missing=vocabItems().map(it=>it.word).filter(w=>!DEFS[w.toLowerCase()]);
  if(!missing.length){toast("All words already have definitions");return;}
  toast(`Looking up ${new Set(missing.map(w=>w.toLowerCase())).size} word${missing.length!==1?"s":""}…`);
  fetchMissingDefs(missing);};
document.getElementById("hlNav").addEventListener("click",e=>{
  const it=e.target.closest(".navitem"); if(!it)return;
  HL_SELECTED=it.dataset.key?decodeURIComponent(it.dataset.key):null;
  renderHighlightsView();});
document.getElementById("exportConfirm").onclick=confirmExport;
document.getElementById("exportCancel").onclick=()=>document.getElementById("exportOverlay").classList.remove("open");
document.getElementById("exportClose").onclick=()=>document.getElementById("exportOverlay").classList.remove("open");
document.getElementById("exportOverlay").onclick=e=>{if(e.target.id==="exportOverlay")document.getElementById("exportOverlay").classList.remove("open");};
document.getElementById("kindleBtn").onclick=importKindle;
document.getElementById("kindleBtn").style.display="inline-flex";
document.getElementById("kindleInput").addEventListener("change",e=>{
  const f=e.target.files[0];if(!f)return;const r=new FileReader();
  r.onload=()=>ingestClippings(r.result); r.readAsText(f); e.target.value="";});
// settings modal
document.getElementById("settingsBtn").onclick=openSettings;
document.getElementById("settingsClose").onclick=closeSettings;
document.getElementById("settingsDone").onclick=closeSettings;
document.getElementById("settingsOverlay").onclick=e=>{if(e.target.id==="settingsOverlay")closeSettings();};
// category color picker
document.getElementById("catColorList").addEventListener("click",e=>{
  const chip=e.target.closest(".catchip");if(!chip)return;
  catSel=(catSel===chip.dataset.cat)?null:chip.dataset.cat;
  renderCatColorList();renderCatPalette();});
document.getElementById("catPalette").addEventListener("click",e=>{
  const sw=e.target.closest(".swatch[data-set]");
  if(sw){setCatColor(sw.dataset.set);return;}
  if(e.target.id==="catUseDefault"){clearCatColor();return;}
  if(e.target.id==="catHexApply"){const v=document.getElementById("catHex").value.trim();
    if(/^#?[0-9a-fA-F]{6}$/.test(v))setCatColor(v[0]==="#"?v:"#"+v);else toast("Enter a 6-digit hex, e.g. #a6e3a1");}});
document.getElementById("catPalette").addEventListener("input",e=>{if(e.target.id==="catNative")setCatColor(e.target.value);});
document.getElementById("catColorReset").onclick=()=>{saveCatColors({});catSel=null;
  renderCatColorList();renderCatPalette();render();toast("Category colors reset");};
// settings tabs
document.querySelectorAll(".set-tab").forEach(t=>t.onclick=()=>{
  const pane=t.dataset.spane;
  document.querySelectorAll(".set-tab").forEach(x=>x.classList.toggle("active",x===t));
  document.querySelectorAll(".set-pane").forEach(p=>{p.hidden = p.dataset.spane!==pane;});
});
// library tab: rename / save-as / switch
document.getElementById("libRenameBtn").onclick=()=>renameLibrary(document.getElementById("libRenameInput").value);
document.getElementById("libRenameInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();renameLibrary(e.target.value);}});
document.getElementById("libSaveBtn").onclick=()=>saveLibraryAs(document.getElementById("libName").value);
document.getElementById("libName").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();saveLibraryAs(e.target.value);}});
document.getElementById("libLoadBtn").onclick=()=>{const v=document.getElementById("libSelect").value;if(v)loadLibrary(v);};
if(!supportsFS)document.getElementById("connectBtn").style.display="none";

initTheme();initLists();applyFeatures();
const _poId=popoutBookId();
init().then(()=>{ if(_poId)enterPopout(_poId); else { render(); maybeAutoBackup(); } });
// Build stamp (so you can confirm the device is running the latest version)
const BUILD="2026-12-19 tiles";
(function(){const el=document.getElementById("buildStamp"); if(el)el.textContent="Reading List · build "+(BUILD||"dev");})();
// Hosted web version only: a network-first service worker keeps the installed iPad/iPhone app
// up to date (iOS otherwise serves a stale cached shell). Not used in the native Mac app.
if(!isNative && location.protocol==="https:" && "serviceWorker" in navigator){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
