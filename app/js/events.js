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
  if(!editing){toast("Save the title first, then add highlights");return;}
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
    LIB_NAME=v;updateBrand();touchData();if(typeof isBoardView==="function"&&isBoardView())renderDashboard();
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
      toast(`Renamed to “${v}”. Export to save the change to the library file.`);doExport();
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
document.querySelectorAll(".page").forEach(t=>t.onclick=()=>{
  document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));t.classList.add("active");
  currentView=t.dataset.view;render();});
// ---- drag-to-reorder Pages (saved with the library, so it syncs across devices) ----
const DEFAULT_PAGE_ORDER=["library","reading","queue","dashboard","model","highlights","vocab","perennial"];
function getPageOrder(){
  try{const s=LIB_SET.tabOrder;
    if(Array.isArray(s)){const known=new Set(DEFAULT_PAGE_ORDER);
      const ordered=s.filter(v=>known.has(v));
      DEFAULT_PAGE_ORDER.forEach((v,i)=>{if(ordered.includes(v))return;   // heal: a new tab goes after its neighbor in the default order
        const prev=DEFAULT_PAGE_ORDER.slice(0,i).reverse().find(x=>ordered.includes(x));
        ordered.splice(prev?ordered.indexOf(prev)+1:0,0,v);});
      return ordered;}}catch(e){}
  return DEFAULT_PAGE_ORDER.slice();
}
function applyPageOrder(){
  const pagesEl=document.querySelector(".pages");if(!pagesEl)return;
  const actions=pagesEl.querySelector(".actions");
  getPageOrder().forEach(v=>{const btn=pagesEl.querySelector(`.page[data-view="${v}"]`);
    if(btn)pagesEl.insertBefore(btn,actions);});   // move into saved order, always before the action buttons
}
// Pointer-based dragging (HTML5 drag-and-drop is unreliable in the Tauri/WKWebView Mac app).
function savePageOrder(){setLibSet("tabOrder",[...document.querySelectorAll(".pages .page")].map(x=>x.dataset.view));saveDash();}
let pageDragMoved=false;   // set true when a real drag happened, to suppress the click that follows
function initPageDrag(){
  const pagesEl=document.querySelector(".pages");if(!pagesEl)return;
  let dragEl=null,startX=0,dragging=false;
  function reorderTo(clientX){
    const others=[...pagesEl.querySelectorAll(".page")].filter(t=>t!==dragEl);
    let target=null;
    for(const t of others){const r=t.getBoundingClientRect();
      if(clientX < r.left + r.width/2){target=t;break;}}
    pagesEl.insertBefore(dragEl, target || pagesEl.querySelector(".actions"));
  }
  function onMove(e){
    if(!dragEl)return;
    if(!dragging){ if(Math.abs(e.clientX-startX)<5)return; dragging=true; pageDragMoved=true;
      dragEl.classList.add("page-dragging"); document.body.style.userSelect="none"; }
    reorderTo(e.clientX); e.preventDefault();
  }
  function onUp(){
    document.removeEventListener("pointermove",onMove);
    document.removeEventListener("pointerup",onUp);
    if(dragEl)dragEl.classList.remove("page-dragging");
    document.body.style.userSelect="";
    if(dragging){ savePageOrder(); setTimeout(()=>{pageDragMoved=false;},0); }  // clear after the click fires
    dragEl=null;dragging=false;
  }
  pagesEl.querySelectorAll(".page").forEach(t=>{
    t.addEventListener("pointerdown",e=>{ if(e.button!==0)return;
      dragEl=t;startX=e.clientX;dragging=false;
      document.addEventListener("pointermove",onMove);
      document.addEventListener("pointerup",onUp);
    });
    // if this turned into a drag, swallow the click so the view doesn't switch
    t.addEventListener("click",e=>{ if(pageDragMoved){e.stopPropagation();e.preventDefault();} },true);
  });
}
applyPageOrder(); applyPageNames(); applyPerennialStyle(); initPageDrag();
// ---- swipe left/right to switch tabs (touch devices) ----
function switchPageByOffset(dir){
  if(document.querySelector(".overlay.open"))return;        // don't switch while a modal is open
  const tabs=[...document.querySelectorAll(".pages .page")].filter(t=>!t.hidden);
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
    if(t.closest&&t.closest("input,textarea,select,button,a,.pages,.floatwin,.modal,canvas"))return;
    if(inHScroll(t))return;
    switchPageByOffset(dx<0?1:-1);   // swipe left → next tab, swipe right → previous
  },{passive:true});
})();
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&THEME_ED){e.stopImmediatePropagation();closeThemeEditor();}},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(document.getElementById("newLibOverlay").classList.contains("open")){closeNewLibrary();return;}closeModal();closeSettings();document.getElementById("exportOverlay").classList.remove("open");}});
document.getElementById("themeList").addEventListener("click",e=>{
  const ed=e.target.closest("[data-theme-edit]");if(ed){e.stopPropagation();openThemeEditor(ed.dataset.themeEdit);return;}
  const b=e.target.closest("[data-theme-id]");if(b)applyTheme(b.dataset.themeId);});
document.getElementById("themeList").addEventListener("keydown",e=>{const ed=e.target.closest("[data-theme-edit]");
  if(ed&&(e.key==="Enter"||e.key===" ")){e.preventDefault();e.stopPropagation();openThemeEditor(ed.dataset.themeEdit);}});
document.getElementById("themeNewBtn").onclick=()=>openThemeEditor(null);
document.getElementById("themeEdOverlay").addEventListener("input",e=>{const k=e.target.dataset&&e.target.dataset.tv;
  if(k&&THEME_ED){THEME_ED.vars[k]=e.target.value;themeEdPreview();}});
document.getElementById("themeEdFrom").addEventListener("change",e=>{if(!THEME_ED||!e.target.value)return;
  const src=themeVars(e.target.value);THEME_ED_BASE.concat(THEME_ED_COLORS).forEach(([k])=>{if(src[k])THEME_ED.vars[k]=toHex(src[k]);});
  themeEdFields();themeEdPreview();});
document.getElementById("themeEdSave").onclick=saveThemeEditor;
document.getElementById("themeEdCancel").onclick=closeThemeEditor;
document.getElementById("themeEdClose").onclick=closeThemeEditor;
document.getElementById("themeEdDelete").onclick=deleteThemeEditor;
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
  const missing=vocabItems().map(it=>it.word).filter(w=>lookIncomplete(DEFS[w.toLowerCase()])),n=new Set(missing.map(w=>w.toLowerCase())).size;
  if(!n){toast("Every word is already looked up");return;}
  if(navigator.onLine===false){toast(NEEDS_NET);return;}
  toast(`Looking up ${n} word${n!==1?"s":""}…`);
  fetchMissingDefs(missing,true);};
// Word pane
document.getElementById("vocabGroups").addEventListener("click",e=>{const it=e.target.closest(".vocab-item[data-word]");if(it)openWord(it.dataset.word);});
document.getElementById("vocabGroups").addEventListener("keydown",e=>{const it=e.target.closest(".vocab-item[data-word]");
  if(it&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openWord(it.dataset.word);}});
document.getElementById("wordSave").onclick=saveWord;
document.getElementById("wordCancel").onclick=closeWord;
document.getElementById("wordClose").onclick=closeWord;
document.getElementById("wordLookup").onclick=lookUpWordInPane;
document.getElementById("wordSpellPick").addEventListener("click",e=>{const b=e.target.closest("[data-spell]");if(b)pickSpelling(b.dataset.spell);});
document.getElementById("wordSenses").addEventListener("click",e=>{const b=e.target.closest("[data-sense]");if(b)pickSense(+b.dataset.sense);});
document.getElementById("wordPrev").onclick=()=>stepWord(-1);
document.getElementById("wordNext").onclick=()=>stepWord(1);
document.getElementById("wordOverlay").addEventListener("click",e=>{
  if(e.target.id==="wordOverlay"){closeWord();return;}
  const b=e.target.closest("[data-wordbook]");if(b){const bk=bookForHighlightKey(decodeURIComponent(b.dataset.wordbook));
    if(bk){if(wordDirty())saveWord(true);else closeWord();openProfile(bk);}}});
document.addEventListener("keydown",e=>{if(!WORD)return;
  if(e.key==="Escape"){e.stopImmediatePropagation();closeWord();}
  else if((e.metaKey||e.ctrlKey)&&e.key==="Enter"){e.preventDefault();saveWord();}},true);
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
// Settings › Categories: reset every category color
document.getElementById("catColorReset").onclick=()=>{saveCatColors({});catSel=catSelKind=null;
  renderCatEditor();render();toast("Category colors reset");};
// settings tabs
document.querySelectorAll(".set-tab").forEach(t=>t.onclick=()=>{
  const pane=t.dataset.spane;
  document.querySelectorAll(".set-tab").forEach(x=>x.classList.toggle("active",x===t));
  document.querySelectorAll(".set-pane").forEach(p=>{p.hidden = p.dataset.spane!==pane;});
});
// library tab: rename / save-as / switch
document.getElementById("langFillBtn").onclick=fillMissingLangs;
document.getElementById("libRenameBtn").onclick=()=>renameLibrary(document.getElementById("libRenameInput").value);
document.getElementById("libRenameInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();renameLibrary(e.target.value);}});
document.getElementById("libNewBtn").onclick=openNewLibrary;
document.getElementById("newLibCreate").onclick=createLibrary;
document.getElementById("newLibCancel").onclick=closeNewLibrary;
document.getElementById("newLibClose").onclick=closeNewLibrary;
document.getElementById("newLibOverlay").onclick=e=>{if(e.target.id==="newLibOverlay")closeNewLibrary();};
document.getElementById("newLibName").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();createLibrary();}};
document.getElementById("layoutSaveDefaultBtn").onclick=saveDefaultLayout;
document.getElementById("layoutUseDefaultBtn").onclick=async()=>replaceLayout(await readDefaultLayout(),"Now using the default layout");
document.getElementById("layoutCopyBtn").onclick=()=>copyLayoutFrom(document.getElementById("layoutFromSel").value);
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

/* ---- smart Title Case for tile headings and table headers (CSS can't do it). Small words stay lowercase
   unless first, last, or after a colon, dash or "·"; mixed-case words and acronyms (iCloud, USA) stay as written. ---- */
const TC_MINOR=new Set(("a an the and but or nor for so yet as at by in of off on per to via vs vs. v. "+
  "from into onto upon with over than till like near past versus").split(" "));
function titleCase(s){
  const words=[...s.matchAll(/[A-Za-z\u00C0-\u024F'’.]+(?:-[A-Za-z\u00C0-\u024F'’.]+)*/g)];if(!words.length)return s;
  const shouting=s===s.toUpperCase()&&/[A-Z]{2}/.test(s),out=s.split("");
  const cap=w=>w.charAt(0).toUpperCase().length===1?w.charAt(0).toUpperCase()+w.slice(1):w;
  words.forEach((m,i)=>{let w=shouting?m[0].toLowerCase():m[0];
    const before=s.slice(0,m.index).trimEnd(),first=i===0||/[:—–?!·|]$|\s-$/.test(before),last=i===words.length-1;
    const fix=(part,edge)=>{if(/[A-Z]/.test(part.slice(1))||/^[A-Z]{2,}$/.test(part))return part;
      if(!edge&&TC_MINOR.has(part.toLowerCase()))return part.toLowerCase();return cap(part);};
    w=w.split("-").map((p,j)=>fix(p,j===0?(first||last):false)).join("-");
    if(w.length===m[0].length)for(let k=0;k<w.length;k++)out[m.index+k]=w[k];});
  return out.join("");}
function titleCaseEl(el){   // the whole element is one title, across its inner parts
  const nodes=[],tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);while(tw.nextNode())nodes.push(tw.currentNode);
  const all=nodes.map(n=>n.data).join(""),tc=titleCase(all);if(tc===all)return;
  let at=0;nodes.forEach(n=>{const p=tc.slice(at,at+n.data.length);at+=n.data.length;if(p!==n.data)n.data=p;});}
// Tile headings, table headers and every action button (.btn) read in Title Case, wherever they're made.
function titleCaseHeads(){document.querySelectorAll(".whead h3:not([data-custom]), th, .btn, .tab-act, .tab-add, .pnote-add").forEach(titleCaseEl);}
let tcQueued=false;
new MutationObserver(()=>{if(tcQueued)return;tcQueued=true;requestAnimationFrame(()=>{tcQueued=false;titleCaseHeads();});})
  .observe(document.body,{childList:true,subtree:true});   // text edits made here are characterData, so this never loops
titleCaseHeads();

document.getElementById("perenHl").addEventListener("change",setPerennialStyle);
document.getElementById("perenText").addEventListener("change",setPerennialStyle);
