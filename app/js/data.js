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
  Object.values(DEFS).forEach(e=>{if(!e||typeof e!=="object")return;   // older files: a hand-written definition moves into the notes
    const own=e.edited?e.def:e.udef,ownPos=e.edited?e.pos:e.upos;
    if(own)e.note=[`Definition: ${ownPos?"("+ownPos+") ":""}${own}`,e.note].filter(Boolean).join("\n");
    if(e.edited){delete e.def;delete e.pos;delete e.ok;}delete e.edited;delete e.udef;delete e.upos;
    if(e.ok&&!e.src)e.src="freedict";});
  // words saved before punctuation was fully trimmed ("elocution?'"): notes move to the clean word; a failed look-up is dropped
  Object.keys(DEFS).forEach(k=>{const c=vocabWord(k).toLowerCase();if(!c||c===k)return;const e=DEFS[k];delete DEFS[k];
    if(!e||typeof e!=="object")return;const keep=e.ok?e:Object.fromEntries(Object.entries(e).filter(([f])=>f==="note"));
    if(!Object.keys(keep).length)return;
    DEFS[c]=DEFS[c]?{...keep,...DEFS[c],note:[DEFS[c].note,keep.note].filter(Boolean).join("\n")||undefined}:keep;});
  CATS=(o&&!Array.isArray(o))?readCats(o.categories):null;refreshCategoryPickers();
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
    if(!t||!t.trim()){showLoadError("library.json is missing or empty in the iCloud “Reading List App” folder.");return;}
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
  // 3) the demo library (only the demo build has one); otherwise an empty library
  const seed=document.getElementById("seed"),demo=seed&&seed.textContent.trim();
  if(demo){try{loadData(shiftDemo(demo));}catch(e){BOOKS=[];HL=[];}setStatus("seed");return;}
  BOOKS=[];HL=[];DATA_LOADED=true;setStatus("new");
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
  setStatus("error",msg.replace(/[.\s]*$/,".")+" Nothing will be saved until it opens. Use Load Latest to try again."+
    " Backups are saved in the archive folder.");
  toast("Couldn’t load the library. Saving is paused.");
}
async function loadFromFile(){
  const f=await fileHandle.getFile();const t=await f.text();
  loadData(t);setStatus("live");
}
const LIB_KEYS=new Set(["schemaVersion","name","updatedAt","exportedAt","books","highlights","highlightsUpdated","bookNotes","favorites",
  "suppressed","titleAliases","queue","definitions","dashboard","modelBoard","settings","categories"]);
function serialize(){return JSON.stringify({...EXTRA,schemaVersion:1,name:LIB_NAME||undefined,
  updatedAt:LIB_UPDATED||new Date().toISOString(),    // when data last changed (round-trips; not bumped by save/import alone)
  exportedAt:new Date().toISOString(),                // when this file was written (save/export time)
  books:BOOKS,highlights:HL,highlightsUpdated:HL_UPDATED,bookNotes:NOTES,favorites:FAV,suppressed:SUPPRESSED,titleAliases:ALIASES,queue:QUEUE,definitions:DEFS,
  categories:CATS||undefined,dashboard:boardRoot("dashboard")||undefined,modelBoard:boardRoot("model")||undefined,
  settings:fileSettings()},null,2);}
// The library's settings as saved in library.json (empty ones left out). See LIB_SET.
function fileSettings(){const s={};
  if(Array.isArray(LIB_SET.tabOrder))s.tabOrder=LIB_SET.tabOrder;
  if(LIB_SET.catColors&&Object.keys(LIB_SET.catColors).length)s.catColors=LIB_SET.catColors;
  if(LIB_SET.hiddenColumns&&Object.keys(LIB_SET.hiddenColumns).length)s.hiddenColumns=LIB_SET.hiddenColumns;
  if(Array.isArray(LIB_SET.featuresOff)&&LIB_SET.featuresOff.length)s.featuresOff=LIB_SET.featuresOff;
  if(LIB_SET.pageNames&&Object.keys(LIB_SET.pageNames).length)s.pageNames=LIB_SET.pageNames;
  if(LIB_SET.perennialStyle)s.perennialStyle=LIB_SET.perennialStyle;
  if(LIB_SET.startPage)s.startPage=LIB_SET.startPage;
  return Object.keys(s).length?s:undefined;}
// A library's settings replace the current ones (anything it leaves out is back to built-in).
function applyFileSettings(s){
  try{LIB_SET=readSettings(s);applyPageOrder();applyPageNames();applyFeatures();applyPerennialStyle();
    if(!START_SHOWN){START_SHOWN=true;showPage(LIB_SET.startPage);}}   // the Page on launch, once (not on Load Latest or switching libraries)
  catch(e){}}
let START_SHOWN=false;   // a settings problem must never block loading the library

async function persist(){
  if(DASH_SAVE_T){clearTimeout(DASH_SAVE_T);DASH_SAVE_T=null;}   // this save includes any pending layout change
  const data=serialize();
  try{localStorage.setItem(LS_KEY,data);}catch(e){}
  try{Object.values(LEGACY_SET_KEYS).forEach(k=>localStorage.removeItem(k));}catch(e){}   // settings now live in the library  // mirror locally; never let a storage error block the save/status
  if(isNative){
    if(!DATA_LOADED)return;   // load failed: save nothing and keep the load error on screen
    try{await tauriInvoke("write_library",{contents:data});setStatus("native");}
    catch(e){setStatus("error","The last change wasn’t saved to iCloud ("+e+"). Saving will retry with the next change.");
      toast("Not saved to iCloud");}
    return;
  }
  if(fileHandle){
    try{const w=await fileHandle.createWritable();await w.write(data);await w.close();
      setStatus("live");toast("Saved to library.json");return;}
    catch(e){setStatus("local");toast("Couldn’t save to the library file. Changes are kept in this browser.");return;}
  }
  setStatus("local");
}

async function connectFile(){
  if(!supportsFS){toast("This browser can’t save to a file. Use Export to save the library.");return;}
  try{
    const [h]=await window.showOpenFilePicker({types:[{description:"JSON",accept:{"application/json":[".json"]}}]});
    fileHandle=h;await idbSet("fileHandle",h);
    // If the chosen file already has books, ask which to keep
    const f=await h.getFile();const txt=(await f.text()).trim();
    let fileObj=null,fileBooks=[];try{fileObj=txt?JSON.parse(txt):null;fileBooks=Array.isArray(fileObj)?fileObj:(fileObj&&fileObj.books)||[];}catch(e){}
    const useFile=()=>{BOOKS=fileBooks;HL=(fileObj&&!Array.isArray(fileObj)&&Array.isArray(fileObj.highlights))?fileObj.highlights:[];};
    if(fileBooks.length && BOOKS.length && fileBooks.length!==BOOKS.length){
      if(confirm(`This file has ${fileBooks.length} titles, but ${BOOKS.length} are open now.\n\nOK: open the file’s titles.\nCancel: keep what’s open and save it to the file.`)){useFile();}
    }else if(fileBooks.length){useFile();}
    await persist();render();
    toast("Connected. Changes now save automatically.");
  }catch(e){if(e.name!=="AbortError")toast("Connect cancelled");}
}

function setStatus(mode,detail){
  const dot=document.getElementById("statusDot"),txt=document.getElementById("statusText");
  const help=document.getElementById("syncHelp");
  dot.className="dot";
  if(mode==="error"){dot.classList.add("error");txt.textContent="Not saving"+(isNative?" >> library.json":"");
    help.style.display="block";help.textContent=detail||"";return;}
  if(mode==="native"){dot.classList.add("live");txt.textContent="Saving to iCloud // library.json";help.style.display="none";
    document.getElementById("connectBtn").style.display="none";return;}
  if(mode==="live"){dot.classList.add("live");txt.textContent="Saving locally // "+((fileHandle&&fileHandle.name)||"library.json");help.style.display="none";
    document.getElementById("connectBtn").style.display="none";}
  else if(mode==="local"){dot.classList.add("local");   // amber: changes stay in this browser
    // Once a real library is loaded (e.g. Imported on iPad), show WHEN it was last updated
    // instead of "Local copy"/"Starter library" — clearer that your data is in.
    txt.textContent="Saving in this browser"+(DATA_UPDATED?" // updated "+fmtUpdated(DATA_UPDATED):"");
    help.style.display="block";
    help.innerHTML = supportsFS
      ? "Changes are saved in this browser only. Select <b>Connect file</b> and choose <code>library.json</code> to save there instead."
      : "Changes are saved in this browser only. To move them to a Mac, use <b>Export</b> here and <b>Import</b> there.";}
  else if(mode==="new"){dot.classList.add("local");txt.textContent="New library";
    help.style.display="block";
    help.innerHTML=supportsFS
      ? "No library is open. Select <b>Connect file</b> and choose <code>library.json</code>, or add a title to start a new library in this browser."
      : "No library is open. Use <b>Import</b> to open <code>library.json</code>, or add a title to start a new library in this browser.";}
  else{dot.classList.add("local");
    if(DATA_UPDATED){txt.textContent="Updated "+fmtUpdated(DATA_UPDATED);}
    else txt.textContent="Sample library";
    help.style.display="block";
    help.innerHTML=supportsFS
      ? "This is a sample library. Select <b>Connect file</b> to open a library <code>library.json</code>."
      : "This is a sample library. Use <b>Import</b> to open a library <code>library.json</code>.";}
  if(/\(demo\)\s*$/i.test(LIB_NAME||"")){txt.textContent="Viewing Demo library";help.style.display="block";
    help.innerHTML=`<b>Demo data:</b> ${BOOKS.length} public-domain titles from Project Gutenberg, with sample reading dates and highlights. `+
      (supportsFS?"Select <b>Connect file</b> or <b>Import</b>":"Use <b>Import</b>")+" to open a <code>library.json</code> file.";}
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
      `The library already saves to iCloud automatically. Save it now`+
      ` (<b>${BOOKS.length}</b> titles, <b>${HL.length}</b> highlights)?`;
    document.getElementById("archiveChk").checked=false;
    document.getElementById("exportOverlay").classList.add("open");return;}
  if(!supportsDir){ // Firefox/Safari: download to Downloads (then copy into the folder)
    downloadJson(serialize(),"library.json");
    toast("Downloaded library.json. Replace the copy in the Reading List folder with it.");return;}
  const dir=await getProjectDir();
  if(!dir){toast("Allow folder access to save here");return;}
  pendingDir=dir;
  document.getElementById("exportMsg").innerHTML=
    `Save this library (<b>${BOOKS.length}</b> titles, <b>${HL.length}</b> highlights) to `+
    `<code>library.json</code> in <b>${escapeHtml(dir.name)}</b>? This replaces the file there.`;
  document.getElementById("archiveChk").checked=false;
  document.getElementById("exportOverlay").classList.add("open");
}
async function confirmExport(){
  const dir=pendingDir;if(!dir)return;
  const data=serialize(), archive=document.getElementById("archiveChk").checked;
  if(dir==="native"){
    if(!DATA_LOADED){toast("Open a library before saving");return;}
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

