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
  {key:"lang",        el:"fLang",     type:"text", scope:"book"},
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
    else setRowValue(el,(book&&book[d.key]!=null)?String(book[d.key]):"");   // a select keeps a value that isn't in its list
  });
  writeAuthorRows(book?authorsOf(book):[{}]);   // authors are part of the work
}
// Author rows in the form. The first row is the main author (its inputs keep the old field ids).
function authorRowHtml(){
  const opts=catOptions;
  return `<div class="arow">
    <label class="af"><span>First name</span><input data-a="first"></label>
    <label class="af"><span>Last name</span><input data-a="last"></label>
    <label class="af"><span>Role</span><select data-a="role"><option value="">Author</option><option value="editor">Editor</option></select></label>
    <button class="arow-x" type="button" data-arm title="Remove this author" aria-label="Remove this author">×</button>
    <label class="af"><span>Gender</span><select data-a="gender" data-cat="gender">${opts("gender")}</select></label>
    <label class="af"><span>Country of origin</span><input data-a="country" list="countryList" placeholder="Where the author was born"></label>
    <label class="af"><span>Region of origin</span><select data-a="region" data-cat="region">${opts("region")}</select></label></div>`;}
function readAuthorRows(){
  return [...document.querySelectorAll("#authorRows .arow")].map(r=>{const a={};
    r.querySelectorAll("[data-a]").forEach(el=>{const v=el.value.trim();if(v)a[el.dataset.a]=v;});return a;});}
function setRowValue(el,v){
  if(el.tagName==="SELECT"&&v&&![...el.options].some(o=>o.value===v)){const o=document.createElement("option");o.textContent=v;
    el.insertBefore(o,el.querySelector('option[value="__add"]'));}
  el.value=v||"";if(el.dataset.cat)el.dataset.prev=el.value;}
function writeAuthorRows(list){
  const host=document.getElementById("authorRows");if(!host)return;
  list=list&&list.length?list:[{}];
  host.querySelectorAll(".arow:not([data-main])").forEach(r=>r.remove());
  list.forEach((a,i)=>{let row=host.querySelector(".arow[data-main]");
    if(i>0){host.insertAdjacentHTML("beforeend",authorRowHtml());row=host.lastElementChild;}
    row.querySelectorAll("[data-a]").forEach(el=>setRowValue(el,a[el.dataset.a]));});
  updateAuthorRowsUi();}
function updateAuthorRowsUi(){
  const host=document.getElementById("authorRows"),n=host.querySelectorAll(".arow").length;
  host.classList.toggle("single",n<2);
  const eds=readAuthorRows().filter(a=>a.first||a.last);
  document.getElementById("authorsLabel").textContent=n<2?(eds[0]&&eds[0].role==="editor"?"Editor":"Author"):
    (eds.length&&eds.every(a=>a.role==="editor")?"Editors":"Authors");}
(function wireAuthorRows(){
  const host=document.getElementById("authorRows");
  document.getElementById("addAuthorBtn").onclick=()=>{host.insertAdjacentHTML("beforeend",authorRowHtml());updateAuthorRowsUi();
    host.lastElementChild.querySelector('[data-a="first"]').focus();};
  host.addEventListener("click",e=>{const x=e.target.closest("[data-arm]");if(!x)return;
    const rows=[...host.querySelectorAll(".arow")];if(rows.length<2)return;
    const list=readAuthorRows();list.splice(rows.indexOf(x.closest(".arow")),1);writeAuthorRows(list);});
  host.addEventListener("change",e=>{const el=e.target;
    if(el.dataset.a==="country"){const r=COUNTRY_REGION[el.value.trim()];if(r)setRowValue(el.closest(".arow").querySelector('[data-a="region"]'),r);}
    if(el.dataset.a==="role")updateAuthorRowsUi();});
})();
function readForm(){                           // collect a record from the form
  const rec={};
  FIELD_DEFS.forEach(d=>{
    const el=document.getElementById(d.el);
    if(d.type==="check")rec[d.key]=el.checked;
    else if(d.type==="num"){const v=el.value;rec[d.key]=v?+v:null;}
    else rec[d.key]=el.value.trim()||null;
  });
  setAuthors(rec,readAuthorRows());   // first author → flat fields; the list when there's more than one
  return rec;
}
function openModal(book){
  editing=book||null;
  document.getElementById("modalTitle").textContent=book?"Edit title":"Add title";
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
  document.getElementById("overlay").classList.add("open");
}
function renderHlList(book){
  const items=book?highlightsFor(book):[];
  document.getElementById("hlCount").textContent=items.length;
  const meta=hlMeta;
  document.getElementById("hlList").innerHTML=items.length?items.map(h=>`
    <div class="hl-item"><div class="hl-text">${escapeHtml(h.text)}</div>
      <div class="hl-meta">${meta(h)}${favBtn(h)}<button class="hl-del" data-id="${h.id}" title="Delete">×</button></div></div>`).join("")
    :`<div class="muted" style="font-size:12.5px">No highlights yet. Import them from a Kindle, or add them with Add.</div>`;
}
// Pop-out panes stay wholly inside the app window: dragging, resizing, opening and window resizes all keep them in.
const PANE_EDGE=8, PANES=[];
function fitPane(panel){
  if(!panel||getComputedStyle(panel).display==="none")return;
  const W=window.innerWidth,H=window.innerHeight,r=panel.getBoundingClientRect();
  const w=Math.min(r.width,W-2*PANE_EDGE),h=Math.min(r.height,H-2*PANE_EDGE);
  if(w<r.width)panel.style.width=w+"px"; if(h<r.height)panel.style.height=h+"px";
  panel.style.position="fixed";panel.style.margin="0";panel.style.transform="none";
  panel.style.left=Math.min(W-w-PANE_EDGE,Math.max(PANE_EDGE,r.left))+"px";
  panel.style.top=Math.min(H-h-PANE_EDGE,Math.max(PANE_EDGE,r.top))+"px";
}
window.addEventListener("resize",()=>PANES.forEach(fitPane));
// drag a panel by a handle (move freely within the window)
function makeDraggable(panel,handle){
  if(!PANES.includes(panel))PANES.push(panel);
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
    // the whole panel stays inside the window
    const maxX=Math.max(PANE_EDGE,window.innerWidth-panel.offsetWidth-PANE_EDGE), maxY=Math.max(PANE_EDGE,window.innerHeight-panel.offsetHeight-PANE_EDGE);
    panel.style.left=Math.min(maxX,Math.max(PANE_EDGE,ox+e.clientX-sx))+"px";
    panel.style.top =Math.min(maxY,Math.max(PANE_EDGE,oy+e.clientY-sy))+"px";});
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
    const r=panel.getBoundingClientRect();   // can't grow past the window's right or bottom edge
    panel.style.width=Math.max(300,Math.min(sw+(e.clientX-sx),window.innerWidth-r.left-PANE_EDGE))+"px";
    panel.style.height=Math.max(220,Math.min(sh+(e.clientY-sy),window.innerHeight-r.top-PANE_EDGE))+"px";});
  window.addEventListener("mouseup",()=>{if(res){res=false;document.body.style.userSelect="";}});
}
// Build the highlight list HTML for a book (shared by the float window and the native pop-out)
function hlItemsHtml(items,readOnly){
  const meta=hlMeta;
  return items.length?items.map(h=>
    `<div class="hl-item"><div class="hl-text">${escapeHtml(h.text)}</div><div class="hl-meta">${meta(h)}${readOnly?(h.fav===true?'<span class="hl-fav on" title="Favorite">★</span>':""):favBtn(h)}</div></div>`).join("")
    :`<div class="muted" style="font-size:12.5px">No highlights yet.</div>`;
}
// Dispatcher: in the Mac app TRY a real OS window (draggable outside the app). If that isn't permitted
// (capability not granted) or fails for any reason, ALWAYS fall back to the in-app float window so the
// button reliably does something everywhere.
function openHighlightsWindow(book){
  if(!book){toast("Save the title first");return;}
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
  w.style.display="flex";fitPane(w);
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
  const oldKey=editing?bookKey(editing):null;
  if(editing){Object.assign(editing,rec);if(!rec.authors)delete editing.authors;}else{BOOKS.push(rec);}
  if(oldKey)BOOKS.forEach(b=>{if(b!==editing&&bookKey(b)===oldKey)setAuthors(b,jclone(authorsOf(editing)));});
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
  if(!delArmed){delArmed=true;btn.textContent="Select Again to Delete";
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
      <button type="button" class="btn" id="splitDismiss">Keep as Is</button></span>`;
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
     <span class="ac-a">${escapeHtml(authorLine(b))}</span></div>`).join("")
     +`<div class="ac-hint">Re-reading? Select the title to copy its details.</div>`;
  list.style.display="block";
}
function fillFromBook(src){
  writeForm(src,true);   // book-scope fields only; reading-scope (dates/words/abandoned/notes) stay blank
  document.getElementById("afAuthor").value=[src.authorFirst,src.authorLast].filter(Boolean).join(" ");
  document.getElementById("acList").style.display="none";
  toast("Details copied from the library");
}

/* ============ AUTO-FILL ============
   Open Library first; Google Books fills what it lacks (no match, pages or subjects); Wikidata gives the
   author's birthplace (present-day country). The message credits the source of each detail. Only the title
   and author are sent. */
const FILL_OFFLINE="Auto-fill requires internet access. Fill in the details by hand, or try again when online.";
// Network failures throw a TypeError (offline); an answer that isn't OK (a busy or rate-limited source) throws Error.
class SourceDown extends Error{}
async function getJson(url){const r=await fetch(url);if(!r.ok)throw new SourceDown(r.status);return r.json();}
async function olSearch(title,author){
  const params=new URLSearchParams({title,limit:"3",
    fields:"title,subtitle,author_name,author_key,first_publish_year,number_of_pages_median,subject,key"});
  if(author)params.set("author",author);
  const data=await getJson("https://openlibrary.org/search.json?"+params.toString());
  return (data.docs||[]).find(d=>d.number_of_pages_median)||(data.docs||[])[0]||null;
}
async function gbSearch(title,author){
  const q=`intitle:${title}`+(author?` inauthor:${author}`:"");
  const data=await getJson("https://www.googleapis.com/books/v1/volumes?"+new URLSearchParams({q,maxResults:"5",printType:"books",langRestrict:"en"}));
  const vs=(data.items||[]).map(i=>i.volumeInfo||{});
  return vs.find(v=>v.pageCount&&v.categories)||vs.find(v=>v.pageCount)||vs[0]||null;
}
// Wikidata's record of the book: {title,pages,year,fiction} or null
async function wdBook(title,author){
  const j=await getJson(WD+"action=wbsearchentities&type=item&language=en&limit=7&search="+encodeURIComponent(title));
  const last=String(author||"").trim().split(/\s+/).pop().toLowerCase();
  const hits=(j.search||[]).filter(x=>/novel|book|non-fiction|nonfiction|memoir|biography|novella|written work|literary work|essay/i.test(x.description||""));
  const hit=hits.find(x=>last&&(x.description||"").toLowerCase().includes(last))||hits[0];if(!hit)return null;
  const e=(await getJson(WD+`action=wbgetentities&ids=${hit.id}&props=claims|labels&languages=en`)).entities[hit.id];
  const v=p=>{const c=(e.claims&&e.claims[p])||[];return c[0]&&c[0].mainsnak.datavalue?c[0].mainsnak.datavalue.value:null;};
  const pages=v("P1104"),date=v("P577"),d=(hit.description||"").toLowerCase();
  return {title:(e.labels.en||{}).value||hit.label,pages:pages?+String(pages.amount).replace("+",""):null,
    year:date&&date.time?+date.time.slice(1,5):null,fiction:/novel|fiction|short stor/.test(d)&&!/non-?fiction/.test(d)?true:/non-?fiction|memoir|biography|history|essay/.test(d)?false:null};
}
async function autofill(){
  const title=document.getElementById("afTitle").value.trim();
  const author=document.getElementById("afAuthor").value.trim();
  const msg=document.getElementById("fillMsg");
  const fail=t=>{msg.className="fillmsg err";msg.textContent=t;};
  if(!title){fail("Enter at least a title.");return;}
  if(navigator.onLine===false){fail(FILL_OFFLINE);return;}
  const src={};   // source name -> details it gave
  const credit=(name,what)=>{(src[name]=src[name]||[]).push(what);};
  msg.className="fillmsg";msg.innerHTML='<span class="spinner"></span> Searching Open Library…';
  let doc=null,gb=null,wd=null,reached=false;
  const tryIt=async f=>{try{const r=await f();reached=true;return r;}catch(e){if(e instanceof SourceDown)reached=true;return null;}};
  doc=await tryIt(()=>olSearch(title,author));
  if(!doc||!doc.number_of_pages_median||!(doc.subject||[]).length){
    msg.innerHTML='<span class="spinner"></span> Searching Google Books…';
    gb=await tryIt(()=>gbSearch(title,author));
  }
  const need=()=>!((doc&&doc.number_of_pages_median)||(gb&&gb.pageCount))||!((doc&&(doc.subject||[]).length)||(gb&&(gb.categories||[]).length));
  if(need()){msg.innerHTML='<span class="spinner"></span> Searching Wikidata…';wd=await tryIt(()=>wdBook(title,author));}
  if(!reached){fail(FILL_OFFLINE);return;}
  if(!doc&&!gb&&!wd){fail("No match in Open Library, Google Books or Wikidata. Fill in the details yourself.");return;}
  const OL="Open Library",GB="Google Books";
  // names
  const an=author||(doc&&doc.author_name&&doc.author_name[0])||(gb&&gb.authors&&gb.authors[0])||"";   // a typed author wins (sources may give another script)
  if(an){const parts=an.split(" ");document.getElementById("fLast").value=parts.slice(-1)[0];
    document.getElementById("fFirst").value=parts.slice(0,-1).join(" ");
    if(an!==author)credit(doc&&doc.author_name?OL:GB,"author");}
  // subtitle (only fill if empty, so we don't overwrite a manual entry)
  const sub=(doc&&doc.subtitle)||(gb&&gb.subtitle);
  if(sub&&!document.getElementById("fSubtitle").value){document.getElementById("fSubtitle").value=sub;credit(doc&&doc.subtitle?OL:GB,"subtitle");}
  // pages, published year (Google Books gives an edition's date, so Open Library's first-publication year comes first)
  const WDN="Wikidata",pick=(...c)=>c.find(x=>x&&x[0])||[null,null];
  const [pages,pagesSrc]=pick([doc&&doc.number_of_pages_median,OL],[gb&&gb.pageCount,GB],[wd&&wd.pages,WDN]);
  if(pages){document.getElementById("fPages").value=pages;credit(pagesSrc,"pages");}
  const gbYear=gb&&/^\d{4}/.test(gb.publishedDate||"")?+gb.publishedDate.slice(0,4):null;
  const [year,yearSrc]=pick([doc&&doc.first_publish_year,OL],[wd&&wd.year,WDN],[gbYear,GB]);
  if(year&&!document.getElementById("fPublished").value){document.getElementById("fPublished").value=year;credit(yearSrc,"year");}
  // genre guess
  const subjSrc=doc&&(doc.subject||[]).length?OL:(gb&&(gb.categories||[]).length?GB:null);
  const subj=((subjSrc===OL?doc.subject:subjSrc===GB?gb.categories:[])||[]).map(s=>s.toLowerCase());
  const isFic=subj.some(s=>/fiction|novel|fantasy|sci-fi|science fiction|stories|literary/.test(s)) &&
              !subj.some(s=>/non-?fiction|biography|history of/.test(s));
  let genre=subj.length?(isFic?"Fiction":"Nonfiction"):"";
  if(subj.some(s=>/biography|memoir/.test(s)))genre="Nonfiction";
  let genreSrc=subjSrc;
  if(!genre&&wd&&wd.fiction!=null){genre=wd.fiction?"Fiction":"Nonfiction";genreSrc=WDN;}
  document.getElementById("fGenreSel").value=genre;
  setRowValue(document.getElementById("fSub"),guessSub(subj,genre));
  if(genre)credit(genreSrc,"genre");
  // original language (the work's, else the author's only writing language)
  if(!document.getElementById("fLang").value){msg.innerHTML='<span class="spinner"></span> Looking up the original language…';
    try{const l=await wdLang((doc&&doc.title)||(gb&&gb.title)||(wd&&wd.title)||title,an);if(l){document.getElementById("fLang").value=l.lang;credit("Wikidata","original language");}}catch(e){}}
  // country: where the author was born
  msg.innerHTML='<span class="spinner"></span> Looking up where the author was born…';
  const country=await authorCountry(doc&&doc.author_key&&doc.author_key[0],an);
  if(country){document.getElementById("fCountry").value=country;credit("Wikidata","birthplace");
    const reg=COUNTRY_REGION[country];if(reg)document.getElementById("fRegionSel").value=reg;}
  const shown=(doc&&doc.title)||(gb&&gb.title)||(wd&&wd.title)||title;
  const bits=[`${pages||"?"} pages`, genre||"genre unknown", country?"born in "+country:"birthplace unknown"];
  msg.className="fillmsg ok";
  msg.innerHTML=`${escapeHtml(`Filled from “${shown}”${year?" ("+year+")":""}: ${bits.join(" · ")}. Check the details, then save.`)}`+
    `<div class="fillsrc">Sources: ${escapeHtml(Object.entries(src).map(([n,w])=>`${n} (${w.join(", ")})`).join(" · "))}</div>`;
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
// The present-day country of the author's birthplace, from Wikidata (citizenship if no birthplace is recorded).
// The Wikidata item comes from Open Library's author record, else a Wikidata search for the name.
const WD="https://www.wikidata.org/w/api.php?format=json&origin=*&";
async function wdClaims(qid,prop){const j=await getJson(WD+`action=wbgetclaims&entity=${qid}&property=${prop}`);return (j.claims&&j.claims[prop])||[];}
const wdBest=cl=>{const cur=cl.filter(c=>c.rank!=="deprecated"&&!(c.qualifiers&&c.qualifiers.P582));
  const c=cur.find(x=>x.rank==="preferred")||cur[0]||cl[0];return c&&c.mainsnak&&c.mainsnak.datavalue?c.mainsnak.datavalue.value.id:null;};
async function authorCountry(olKey,name){
  try{
    let qid=null;
    if(olKey){try{const a=await getJson(`https://openlibrary.org/authors/${olKey}.json`);qid=a.remote_ids&&a.remote_ids.wikidata;}catch(e){}}
    if(!qid&&name){const j=await getJson(WD+"action=wbsearchentities&type=item&language=en&limit=5&search="+encodeURIComponent(name));
      const hit=(j.search||[]).find(x=>/writer|author|novelist|historian|journalist|poet|philosopher|scientist|economist|anthropologist|scholar|essayist|professor/i.test(x.description||""));
      qid=hit&&hit.id;}
    if(!qid)return null;
    let cqid=null;
    const place=wdBest(await wdClaims(qid,"P19"));
    if(place)cqid=wdBest(await wdClaims(place,"P17"));
    if(!cqid)cqid=wdBest(await wdClaims(qid,"P27"));
    if(!cqid)return null;
    const lab=await getJson(WD+`action=wbgetentities&ids=${cqid}&props=labels&languages=en`);
    const name2=lab.entities[cqid].labels.en.value;
    return COUNTRY_ALIAS[name2]||name2;
  }catch(e){return null;}
}

// Original language from Wikidata: the work's "language of work" (P407), found by a title search whose author (P50)
// matches; else the author's writing language (P6886), or languages written (P1412), only when there is exactly one.
// Returns {lang, from} or null. Only the title and the author's name are sent.
async function wdLang(title,author){
  const fold=x=>String(x||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const last=fold(String(author||"").trim().split(/\s+/).pop());
  const ids=(e,p)=>((e.claims||{})[p]||[]).filter(c=>c.rank!=="deprecated"&&c.mainsnak.datavalue).map(c=>c.mainsnak.datavalue.value.id);
  const labels=async q=>{if(!q.length)return {};const j=await getJson(WD+`action=wbgetentities&ids=${q.join("|")}&props=labels&languages=en`);
    const o={};for(const k in j.entities)o[k]=((j.entities[k].labels||{}).en||{}).value||"";return o;};
  const t=String(title||"").replace(/\s*\([^)]*\)/g,"").trim();if(!t)return null;
  let cands=[];
  for(const q of [...new Set([t,t.split(":")[0].trim()])]){
    const j=await getJson(WD+"action=wbsearchentities&type=item&language=en&limit=8&search="+encodeURIComponent(q));cands.push(...(j.search||[]).map(x=>x.id));}
  cands=[...new Set(cands)].slice(0,12);
  let authorQ=null;
  if(cands.length&&last){const j=await getJson(WD+`action=wbgetentities&ids=${cands.join("|")}&props=claims`);
    const ents=cands.map(c=>j.entities[c]).filter(Boolean),al=await labels([...new Set(ents.flatMap(e=>ids(e,"P50")))].slice(0,50));
    for(const e of ents){const m=ids(e,"P50").find(q=>fold(al[q]).split(/\s+/).includes(last));if(!m)continue;
      authorQ=authorQ||m;const L=ids(e,"P407");
      if(L.length===1){const ll=await labels(L);if(ll[L[0]])return {lang:langName(ll[L[0]]),from:"the work"};}}}
  if(!authorQ){if(!author)return null;const j=await getJson(WD+"action=wbsearchentities&type=item&language=en&limit=5&search="+encodeURIComponent(author));
    const hit=(j.search||[]).find(x=>/writer|author|novelist|historian|journalist|poet|philosopher|scientist|economist|anthropologist|scholar|essayist|professor/i.test(x.description||""));
    authorQ=hit&&hit.id;}
  if(!authorQ)return null;
  const e=(await getJson(WD+`action=wbgetentities&ids=${authorQ}&props=claims`)).entities[authorQ];
  for(const p of ["P6886","P1412"]){const L=ids(e,p);if(L.length>1)return null;
    if(L.length===1){const ll=await labels(L);return ll[L[0]]?{lang:langName(ll[L[0]]),from:"the author"}:null;}}
  return null;
}
// Wikidata's names for varieties, as the plain language
const LANG_NORM={Putonghua:"Chinese",Mandarin:"Chinese","Standard Chinese":"Chinese","Modern Standard Mandarin":"Chinese","Written Chinese":"Chinese",
  "Homeric Greek":"Ancient Greek","Koine Greek":"Ancient Greek","Attic Greek":"Ancient Greek","Modern Greek":"Greek",
  Castilian:"Spanish","Brazilian Portuguese":"Portuguese","European Portuguese":"Portuguese","Bokmål":"Norwegian","Nynorsk":"Norwegian",
  "Standard German":"German","Modern Hebrew":"Hebrew","Modern Standard Arabic":"Arabic","Classical Latin":"Latin"};
const langName=l=>{l=String(l||"").trim();return LANG_NORM[l]||(/^[\w ]+ (English|French|Spanish|German|Portuguese)$/.test(l)?l.split(" ").pop():l);};
// Fill in a missing original language: from another reading of the same book, else Wikidata (in the background).
async function fillLang(rec){
  if(!rec||rec.lang)return;
  const k=bookKey(rec),other=[...BOOKS,...QUEUE].find(b=>b.lang&&bookKey(b)===k);
  let l=other?other.lang:null;
  if(!l){try{const r=await wdLang(rec.title,[rec.authorFirst,rec.authorLast].filter(Boolean).join(" "));l=r&&r.lang;}catch(e){return;}}
  if(!l||rec.lang||!(BOOKS.includes(rec)||QUEUE.includes(rec)))return;
  [...BOOKS,...QUEUE].filter(b=>bookKey(b)===k&&!b.lang).forEach(b=>b.lang=l);
  touchData();persist();render();
}
// Settings › Library: look up the original language of every title without one, one at a time (Wikidata limits fast requests)
let LANG_FILLING=false;
async function fillMissingLangs(){
  if(LANG_FILLING)return;if(navigator.onLine===false){toast("Looking up languages requires internet access.");return;}
  const all=[...BOOKS,...QUEUE],seen=new Set(),todo=[];
  all.forEach(b=>{const k=bookKey(b);if(!b.title||seen.has(k))return;seen.add(k);if(!all.some(x=>bookKey(x)===k&&x.lang))todo.push(b);});
  if(!todo.length){toast("Every title has an original language");return;}
  LANG_FILLING=true;const btn=document.getElementById("langFillBtn"),msg=document.getElementById("langFillMsg");if(btn)btn.disabled=true;
  let found=0,done=0,failed=0;
  for(const b of todo){if(msg)msg.textContent=`Looking up ${done+1} of ${todo.length}…`;
    const look=()=>wdLang(b.title,[b.authorFirst,b.authorLast].filter(Boolean).join(" "));
    let r=null;await new Promise(z=>setTimeout(z,300));   // gentle on Wikidata
    try{r=await look();}catch(e){   // busy (too many requests): wait, then try once more
      if(msg)msg.textContent=`Wikidata is busy. Waiting a minute… (${done} of ${todo.length} done)`;await new Promise(z=>setTimeout(z,60000));
      try{r=await look();}catch(e2){failed++;}}
    done++;if(r&&r.lang){const k=bookKey(b);all.filter(x=>bookKey(x)===k&&!x.lang).forEach(x=>x.lang=r.lang);found++;}
    if(failed>=5&&!found){break;}}
  LANG_FILLING=false;if(btn)btn.disabled=false;
  if(found){touchData();persist();render();refreshLangList();}
  const left=todo.length-found;
  const t=`Found ${found} of ${todo.length}`+(left?` · ${left} not found${failed?" (Wikidata didn't answer for "+failed+")":""}; set those in Edit details`:"");
  if(msg)msg.textContent=t;toast(t);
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
  fillLang(rec);   // and the original language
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
  if(navigator.onLine===false){toast("Looking up the year requires internet access.");return;}
  const btn=document.getElementById("pubLookup"),old=btn.textContent;btn.textContent="…";
  try{
    const y=await lookupPubYear(title,author);
    if(y){document.getElementById("fPublished").value=y;toast("Published "+y+" · from Open Library");}else toast("No year found in Open Library");
  }catch(e){toast("Looking up the year requires internet access.");}
  btn.textContent=old;
}

/* ============ datalists ============ */
// Original language choices: the library's own, then common ones
const LANGS=["English","French","German","Spanish","Italian","Portuguese","Russian","Japanese","Chinese","Korean","Arabic","Hebrew","Persian","Turkish",
  "Polish","Czech","Hungarian","Dutch","Swedish","Norwegian","Danish","Finnish","Icelandic","Greek","Ancient Greek","Latin","Hindi","Bengali","Urdu","Swahili","Yiddish"];
function refreshLangList(){const dl=document.getElementById("langList");if(!dl)return;
  const mine=[...new Set(BOOKS.map(b=>b.lang).filter(Boolean))].sort();
  dl.innerHTML=[...new Set([...mine,...LANGS])].map(l=>`<option value="${escapeHtml(l)}">`).join("");}
function initLists(){
  document.getElementById("countryList").innerHTML=Object.keys(COUNTRY_REGION).map(c=>`<option value="${c}">`).join("");
  refreshLangList();
  refreshCategoryPickers();
}
// The book form's genre, subgenre, gender and region choices follow the category lists,
// each ending with "+ Add new…", which asks for a name and adds it to that list (as Settings › Categories does).
function catOptions(k){return '<option value="">—</option>'+catList(k).map(v=>`<option>${escapeHtml(v)}</option>`).join("")+
  '<option value="__add">+ Add new…</option>';}
function refreshCategoryPickers(){
  document.querySelectorAll("select[data-cat]").forEach(s=>{const cur=s.value==="__add"?(s.dataset.prev||""):s.value;
    s.innerHTML=catOptions(s.dataset.cat);setRowValue(s,cur);});
  const dl=document.getElementById("subList");if(dl)dl.innerHTML=catList("subgenre").map(v=>`<option value="${escapeHtml(v)}">`).join("");   // profile's inline edit
}
const CAT_ADD_NAME={genre:"genre",subgenre:"subgenre",gender:"gender",region:"region"};
let CAT_ADD=null;   // {sel, k} while the New … dialog is open
document.addEventListener("focusin",e=>{const s=e.target.closest&&e.target.closest("select[data-cat]");if(s&&s.value!=="__add")s.dataset.prev=s.value;});
document.addEventListener("change",e=>{const s=e.target.closest&&e.target.closest("select[data-cat]");if(!s)return;
  if(s.value!=="__add"){s.dataset.prev=s.value;return;}
  e.stopImmediatePropagation();
  s.value=s.dataset.prev||"";   // back to what it was until a name is added
  CAT_ADD={sel:s,k:s.dataset.cat};
  document.getElementById("catAddTitle").textContent="New "+CAT_ADD_NAME[s.dataset.cat];
  const inp=document.getElementById("catAddName");inp.value="";inp.placeholder="Name";
  document.getElementById("catAddOverlay").classList.add("open");setTimeout(()=>inp.focus(),0);},true);
function closeCatAdd(){document.getElementById("catAddOverlay").classList.remove("open");
  const c=CAT_ADD;CAT_ADD=null;if(c)c.sel.focus();}
async function confirmCatAdd(){if(!CAT_ADD)return;
  const {sel,k}=CAT_ADD,v=document.getElementById("catAddName").value.replace(/\s+/g," ").trim().slice(0,40);
  if(!v){document.getElementById("catAddName").focus();return;}
  const have=catList(k).find(x=>x.toLowerCase()===v.toLowerCase());
  closeCatAdd();
  if(!have)await addCategory(k,v);   // saves the list and refreshes every picker
  setRowValue(sel,have||v);sel.dataset.prev=sel.value;sel.dispatchEvent(new Event("input",{bubbles:true}));
  if(have)toast(`“${have}” was already in the list`);}
document.getElementById("catAddOk").onclick=confirmCatAdd;
document.getElementById("catAddCancel").onclick=closeCatAdd;
document.getElementById("catAddClose").onclick=closeCatAdd;
document.getElementById("catAddName").addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();confirmCatAdd();}
  else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeCatAdd();}});

