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
  if(isNative){try{return (await tauriInvoke("list_libraries")).filter(n=>n!==DEFAULT_LAYOUT_NAME);}catch(e){return [];}}
  if(supportsDir){const d=await libsDir(false); if(!d)return "noaccess";
    try{const out=[];for await(const [n,h] of d.entries()){if(h.kind==="file"&&n.endsWith(".json"))out.push(n.replace(/\.json$/,""));}return out.filter(n=>n!==DEFAULT_LAYOUT_NAME).sort();}catch(e){return [];}}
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
    else{downloadJson(data,name+".json");toast(`Downloaded ${name}.json. Move it into the Libraries folder to switch to it later.`);return;}
  }catch(e){toast("Couldn't save");return;}
  LIB_NAME=name; await persist(); updateBrand();
  toast(`Saved “${name}”`); document.getElementById("libName").value=""; renderLibraries();
}
/* ============ LAYOUTS (Pages, Tabs, Tiles, columns, colors) ============ */
// Each library keeps its own layout inside its file (dashboard, modelBoard, settings). One shared default
// layout lives in Libraries/_Default layout.json (hidden from the library list), mirrored in this browser.
const DEFAULT_LAYOUT_NAME="_Default layout", DEFAULT_LAYOUT_LS="rlDefaultLayout";
function jclone(x){return x==null?x:JSON.parse(JSON.stringify(x));}
function builtInLayout(){return {dashboard:defaultDash(),modelBoard:defaultModelBoard(),settings:{}};}
function scratchLayout(){return {dashboard:{v:3,pages:[{id:pid(),name:"Dashboard",widgets:[]}]},
  modelBoard:{v:3,pages:[{id:pid(),name:"Model",widgets:[]}]},settings:{}};}
function currentLayout(){
  if(isBoardView())dashRoot();   // make sure the board on screen is normalized
  return {dashboard:jclone(boardRoot("dashboard"))||defaultDash(),modelBoard:jclone(boardRoot("model"))||defaultModelBoard(),
    settings:fileSettings()||{}};}
function layoutFrom(o){   // the layout part of a library object (or a saved layout); null if it has none
  if(!o||typeof o!=="object"||Array.isArray(o))return null;
  if(o.layout&&typeof o.layout==="object")o=o.layout;
  const hasDash=o.dashboard&&(Array.isArray(o.dashboard.pages)||Array.isArray(o.dashboard.widgets));
  const hasModel=o.modelBoard&&Array.isArray(o.modelBoard.pages);
  if(!hasDash&&!hasModel&&!o.settings)return null;
  return {dashboard:hasDash?o.dashboard:defaultDash(),modelBoard:hasModel?o.modelBoard:defaultModelBoard(),
    settings:(o.settings&&typeof o.settings==="object")?o.settings:{}};}
async function readDefaultLayout(){
  let t=null;
  if(isNative||supportsDir)t=await libRead(DEFAULT_LAYOUT_NAME);
  if(!t||!t.trim()){try{t=localStorage.getItem(DEFAULT_LAYOUT_LS);}catch(e){}}
  let o=null;try{o=t?JSON.parse(t):null;}catch(e){}
  return layoutFrom(o)||builtInLayout();}
async function saveDefaultLayout(){
  const data=JSON.stringify({kind:"layout",savedAt:new Date().toISOString(),from:LIB_NAME||null,layout:currentLayout()},null,2);
  try{localStorage.setItem(DEFAULT_LAYOUT_LS,data);}catch(e){}
  if(isNative||supportsDir)await libWrite(DEFAULT_LAYOUT_NAME,data);
  toast("Saved as the default layout");}
// Put a layout on the library that's open. Settings missing from the layout go back to built-in.
function applyLayout(L){
  L=jclone(L)||builtInLayout();
  ["dashboard","model"].forEach(n=>{try{localStorage.removeItem(BOARD_INFO[n].pageKey);}catch(e){}});
  setBoardRoot("dashboard",L.dashboard||defaultDash());setBoardRoot("model",L.modelBoard||defaultModelBoard());
  DASH_CHECKED=null;DASH_EDIT=false;DASH_SEL=null;
  [TABS_ORDER_KEY,COLS_KEY,FEAT_KEY,CAT_KEY].forEach(k=>{try{localStorage.removeItem(k);}catch(e){}});
  applyFileSettings(L.settings||{});applyTabOrder();applyFeatures();}
async function replaceLayout(L,msg){
  const before=currentLayout();
  applyLayout(L);await persist();render();
  toastUndo(msg,async()=>{applyLayout(before);await persist();render();toast("Layout restored");});}
async function renderLayoutSources(names){
  const sel=document.getElementById("layoutFromSel"),btn=document.getElementById("layoutCopyBtn"),msg=document.getElementById("layoutFromMsg");
  if(!sel)return;
  const others=Array.isArray(names)?names.filter(n=>n!==LIB_NAME&&n!=="Previous library"):[];
  sel.innerHTML=others.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  sel.disabled=btn.disabled=!others.length;
  msg.textContent=Array.isArray(names)?(others.length?"":"No other saved libraries yet."):"Saved libraries aren't available in this browser.";}
async function copyLayoutFrom(name){
  if(!name)return;
  const t=await libRead(name);let o=null;try{o=t?JSON.parse(t):null;}catch(e){}
  const L=layoutFrom(o);
  if(!L){toast(`“${name}” has no saved layout`);return;}
  await replaceLayout(L,`Copied the layout of “${name}”`);}
// New, empty library. The one that's open is saved under its name (and as Previous library) first.
function openNewLibrary(){
  if(!(isNative||supportsDir)){toast("A new library needs the Mac app, or Chrome with folder access");return;}
  if(!DATA_LOADED&&isNative){toast("Open a library before making a new one");return;}
  document.getElementById("newLibName").value="";
  document.getElementById("newLibCur").textContent=LIB_NAME||"this library";
  document.querySelector('input[name="newLibLayout"][value="default"]').checked=true;
  document.getElementById("newLibOverlay").classList.add("open");
  setTimeout(()=>document.getElementById("newLibName").focus(),30);}
function closeNewLibrary(){document.getElementById("newLibOverlay").classList.remove("open");}
async function createLibrary(){
  const name=(document.getElementById("newLibName").value||"").replace(/[\/\\:]/g,"").trim();
  if(!name){toast("Enter a name");document.getElementById("newLibName").focus();return;}
  if(name.startsWith(".")||name===DEFAULT_LAYOUT_NAME||name==="Previous library"){toast("Choose a different name");return;}
  if(isNative||supportsDir){const d=isNative?null:await libsDir(true);if(!isNative&&!d)return;}
  const names=await listLibraries();
  if(Array.isArray(names)&&names.includes(name)){toast(`A library named “${name}” already exists`);return;}
  const choice=(document.querySelector('input[name="newLibLayout"]:checked')||{}).value||"default";
  const L=choice==="copy"?currentLayout():choice==="scratch"?scratchLayout():await readDefaultLayout();
  // keep the library being left
  const leaving=LIB_NAME||"My Library";
  await snapshotLibrary(leaving);
  if((BOOKS&&BOOKS.length)||(HL&&HL.length)){await snapshotLibrary("Previous library");await archiveCurrent();}
  const now=new Date().toISOString();
  loadData(JSON.stringify({schemaVersion:1,name,updatedAt:now,books:[],highlights:[],bookNotes:[],favorites:[],
    suppressed:[],titleAliases:{},queue:[],definitions:{},categories:jclone(CATS)||undefined}));
  LIB_NAME=name;applyLayout(L);
  await libWrite(name,serialize());await persist();
  closeNewLibrary();updateBrand();render();renderLibraries();
  toast(`Created “${name}”. “${leaving}” is in the Switch library list.`);}

async function renderLibraries(){
  const sel=document.getElementById("libSelect"); if(!sel)return;
  const ren=document.getElementById("libRenameInput");
  const msg=document.getElementById("libMsg");
  const loadBtn=document.getElementById("libLoadBtn");
  if(ren)ren.value=LIB_NAME||"My Library";
  const names=await listLibraries();
  const setSwitch=(enabled,note)=>{sel.disabled=!enabled;if(loadBtn)loadBtn.disabled=!enabled;if(msg)msg.innerHTML=note||"";};
  renderLayoutSources(names);
  if(names===null){                       // Safari/Firefox: no folder browsing
    sel.innerHTML=""; setSwitch(false,
      `This browser can’t show saved libraries. Use <b>Import</b> to open one; <b>Save as</b> downloads a copy.`);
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
    loadData(r.result);persist();render();toast(`Imported ${BOOKS.length} titles`);}
    catch(err){toast("Couldn't read that file");}};
  r.readAsText(f);e.target.value="";
});

