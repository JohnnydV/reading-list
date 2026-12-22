/* ============ BOOK PROFILE ============
   One window per book (all readings of the same title + author together): dates, size, pace, author,
   highlights and notes. "Edit details" changes book-level fields on every reading at once;
   "Edit a reading…" opens the full editor for one reading (dates, abandoned, notes). */
const PROF={key:null,list:[],idx:0,hl:0,favOnly:false,editing:false,pushed:false,noteEdit:null,noteDel:null,tagFocus:false};   // noteEdit: a note's id, "new", or null

function readingsOfKey(key){return BOOKS.filter(b=>bookKey(b)===key);}
// The reading whose details represent the book: the most recent one.
function profileBook(rs){return rs.slice().sort((a,b)=>String(b.dateFinished||b.dateStarted||"").localeCompare(String(a.dateFinished||a.dateStarted||"")))[0];}
function fmtDate(d){if(!d)return"";const x=new Date(String(d).slice(0,10)+"T12:00:00");
  return isNaN(x)?String(d):x.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});}
function authorName(b){return authorLine(b,true);}
// Your usual pace: median pages per day over finished books with dates.
function typicalPace(){
  const v=BOOKS.filter(b=>b.dateFinished&&!b.abandoned&&b.pages).map(b=>{const d=daysOf(b);return d?b.pages/d:null;})
    .filter(x=>x!=null).sort((a,b)=>a-b);
  return v.length?v[Math.floor(v.length/2)]:null;
}

// list: the books you were looking at (for ‹ › stepping); several readings of one book count once.
function openProfile(book,list){
  if(!book)return;
  const seen=new Set();
  PROF.list=(list&&list.length?list:[book]).filter(b=>{const k=bookKey(b);if(seen.has(k))return false;seen.add(k);return true;});
  PROF.idx=Math.max(0,PROF.list.findIndex(b=>bookKey(b)===bookKey(book)));
  if(bookKey(PROF.list[PROF.idx]||{})!==bookKey(book)){PROF.list=[book];PROF.idx=0;}
  showProfileFor(book);
  const ov=document.getElementById("profileOverlay");
  if(!ov.classList.contains("open")){
    ov.classList.add("open");
    try{history.pushState({rlProfile:1},"");PROF.pushed=true;}catch(e){PROF.pushed=false;}   // Back closes it on phones and tablets
  }
}
function showProfileFor(book){
  commitNoteEdit();commitTagInput(false);PROF.noteDel=null;PROF.key=bookKey(book);PROF.hl=0;PROF.editing=false;
  renderProfile();
  const b=document.getElementById("profBody");if(b)b.scrollTop=0;
}
function closeProfile(fromHistory){
  commitNoteEdit();commitTagInput(false);
  const ov=document.getElementById("profileOverlay");
  if(!ov.classList.contains("open"))return;
  ov.classList.remove("open");PROF.editing=false;
  if(PROF.pushed&&!fromHistory){PROF.pushed=false;try{history.back();}catch(e){}}
  PROF.pushed=false;
}
function stepProfile(d){
  if(PROF.editing||PROF.list.length<2)return;
  PROF.idx=(PROF.idx+d+PROF.list.length)%PROF.list.length;
  showProfileFor(PROF.list[PROF.idx]);
}

function renderProfile(){
  const draftEl=PROF.noteEdit!=null&&document.getElementById("profNoteText"),
    draft=draftEl&&draftEl.dataset.for===String(PROF.noteEdit)?draftEl.value:null;   // keep typed text across re-renders (same note only)
  const rs=readingsOfKey(PROF.key);
  if(!rs.length){closeProfile();return;}           // e.g. the book was deleted
  const b=profileBook(rs), el=document.getElementById("profileOverlay");
  const done=rs.filter(r=>r.dateFinished&&!r.abandoned).map(r=>String(r.dateFinished).slice(0,10)).sort();
  const now=rs.find(r=>r.dateStarted&&!r.dateFinished&&!r.abandoned);
  const abandoned=rs.filter(r=>r.abandoned).length, perennial=rs.some(r=>r.perennial);
  const hls=highlightsFor(b), favs=hls.filter(h=>h.fav).length;
  const words=wordsOf(b);
  // pace over finished readings
  const paced=rs.filter(r=>r.dateFinished&&!r.abandoned&&daysOf(r));
  const avgDays=paced.length?paced.reduce((s,r)=>s+daysOf(r),0)/paced.length:null;
  const pace=avgDays&&b.pages?b.pages/avgDays:null, usual=typicalPace();

  // header
  document.getElementById("profTitle").textContent=b.title||"Untitled";
  document.getElementById("profSub").textContent=b.subtitle||"";
  document.getElementById("profSub").hidden=!b.subtitle;
  document.getElementById("profAuthor").textContent=authorName(b)?"by "+authorName(b):"";
  const nav=PROF.list.length>1;
  document.getElementById("profNav").hidden=!nav;
  document.getElementById("profPos").textContent=nav?`${PROF.idx+1} of ${PROF.list.length}`:"";
  const tags=[];
  if(now)tags.push(`<span class="tag prof-now">Reading now · since ${escapeHtml(fmtDate(now.dateStarted))}</span>`);
  if(abandoned)tags.push(`<span class="tag">${abandoned>1?abandoned+"× ":""}Abandoned</span>`);
  if(b.genre)tags.push(`<span class="tag ${b.genre==="Fiction"?"fic":"non"}">${escapeHtml(b.genre)}${b.subgenre?" · "+escapeHtml(b.subgenre):""}</span>`);
  document.getElementById("profTags").innerHTML=tags.join("");
  const pb=document.getElementById("profPerennial");
  pb.classList.toggle("on",perennial);pb.textContent=perennial?"★ Perennial":"☆ Perennial";
  pb.title=perennial?"On the Perennial Shelf. Select to remove.":"Add to the Perennial Shelf";

  if(PROF.editing){renderProfileEdit(b,rs);return;}

  const S=(k,v,sub)=>`<div class="pstat"><div class="k">${k}</div><div class="v">${v}</div>${sub?`<div class="s">${sub}</div>`:""}</div>`;
  const glance=[
    S("Times read",done.length||"—",done.length?"":now?"Reading now":"Not finished"),
    S(done.length>1?"First read":"Read",done.length?escapeHtml(fmtDate(done[0])):"—"),
    done.length>1?S("Last read",escapeHtml(fmtDate(done[done.length-1]))):"",
    S("Pages",b.pages?fmt(b.pages):"—"),
    S("Words",words?fmtK(words):"—",words?"estimated from page count":""),
    S("Published",b.published||"—"),
    b.lang?S("Original language",escapeHtml(b.lang)):"",
    S("Days to read",avgDays?Math.round(avgDays)+(paced.length>1?" avg":""):"—"),
    S("Pages / day",pace?pace.toFixed(1):"—",pace&&usual?`usual ${usual.toFixed(1)}`:""),
    featureOn("highlights")?S("Highlights",hls.length,favs?`${favs} favorite${favs!==1?"s":""}`:""):"",
  ].join("");

  // author, with your other books by them
  const ak=normTitle(b.authorFirst)+"|"+normTitle(b.authorLast);
  const others=[],seen=new Set([PROF.key]);
  if(b.authorLast||b.authorFirst)BOOKS.forEach(o=>{const k=bookKey(o);
    if(!seen.has(k)&&normTitle(o.authorFirst)+"|"+normTitle(o.authorLast)===ak){seen.add(k);others.push(o);}});
  others.sort((x,y)=>String(x.title).localeCompare(String(y.title)));
  const as=authorsOf(b).filter(a=>a.first||a.last), eds=as.length&&as.every(a=>a.role==="editor");
  const who=a=>[personGender(a.gender),a.country?"born in "+a.country:"",a.region].filter(Boolean).map(escapeHtml).join(" · ");
  const author=`<div class="psec"><h4>${eds?(as.length>1?"Editors":"Editor"):(as.length>1?"Authors":"Author")}</h4>`+
    (as.length?as.map(a=>`<div class="pauthor"><b>${escapeHtml(personName(a))}</b>${who(a)?`<span>${who(a)}</span>`:""}</div>`).join(""):`<div class="pauthor"><b>Unknown</b></div>`)+
    (others.length?`<div class="pother">Also in the library: ${others.map((o,i)=>`<button class="plink" data-other="${i}">${escapeHtml(o.title||"Untitled")}</button>`).join("")}</div>`:"")+`</div>`;

  // highlights: one at a time
  const pool=PROF.favOnly?hls.filter(h=>h.fav):hls;
  if(PROF.hl>=pool.length)PROF.hl=0;
  const h=pool[PROF.hl];
  const hlSec=`<div class="psec"><h4>Highlights <span class="muted">${hls.length}</span>`+
    (favs?`<label class="chk pfav"><input type="checkbox" id="profFavOnly"${PROF.favOnly?" checked":""}> Favorites only</label>`:"")+`</h4>`+
    (h?`<div class="hl-item phl"><div class="hl-text">${escapeHtml(String(h.text).trim())}</div>`+
        `<div class="hl-meta">${hlMeta(h)}${favBtn(h)}</div></div>`+
        `<div class="phl-nav">${pool.length>1?`<button class="btn sm" id="profHlPrev" aria-label="Previous highlight">‹</button>`+
          `<span class="muted">${PROF.hl+1} of ${pool.length}</span><button class="btn sm" id="profHlNext" aria-label="Next highlight">›</button>`:""}`+
          `<button class="btn sm ghost" id="profHlAll">Show All</button></div>`
      :`<p class="muted">${hls.length?"No favorites yet.":"No highlights yet."}</p>`)+`</div>`;

  // vocabulary from this book
  const hk=new Set(hls.map(x=>x.key||normTitle(x.title)));
  const vocab=vocabItems().filter(v=>hk.has(v.key));
  const vocabSec=vocab.length?`<div class="psec"><h4>Vocabulary <span class="muted">${vocab.length}</span></h4><div class="pvocab">`+
    vocab.slice(0,12).map(v=>`<span class="tag" title="${escapeHtml(stripTags(defText(v.word)))}">${escapeHtml(v.word)}</span>`).join("")+
    (vocab.length>12?`<span class="muted">+${vocab.length-12} more</span>`:"")+`</div></div>`:"";

  // notes: separate entries, oldest first, each edited in place
  const notes=notesFor(b).slice().sort((x,y)=>String(x.added||"").localeCompare(String(y.added||"")));
  const editor=(id,txt)=>`<div class="pnote editing"><textarea id="profNoteText" data-for="${escapeHtml(String(id))}" rows="4" placeholder="Add note text or link.">${escapeHtml(draft??txt)}</textarea>`+
      `<div class="pnote-act"><span class="muted">⌘↩ to save</span><span style="flex:1"></span><button class="btn" data-notecancel>Cancel</button><button class="btn primary" data-notesave>Save</button></div></div>`;
  const noteRow=n=>PROF.noteEdit===n.id?editor(n.id,n.text):
    `<div class="pnote clickable" data-note="${escapeHtml(n.id)}" title="Select to edit"><div class="pnote-text">${queueNotes(n.text)}</div>`+
    `<div class="pnote-meta">${n.added?escapeHtml(fmtDate(n.added)):""}<button class="pnote-del${PROF.noteDel===n.id?" sure":""}" data-notedel="${escapeHtml(n.id)}"`+
      ` title="Delete this note" aria-label="Delete this note">${PROF.noteDel===n.id?"Delete?":"×"}</button></div></div>`;
  const notesSec=`<div class="psec"><h4>Notes${notes.length?` <span class="muted">${notes.length}</span>`:""}</h4>${notes.map(noteRow).join("")}`+
    (PROF.noteEdit==="new"?editor("new",""):`<button class="pnote-add" data-note="new">Add a Note</button>`)+`</div>`;

  const tagsSec=`<div class="psec"><h4>Tags</h4><div class="ptags">`+
    bookTags(b).map(t=>`<span class="ptag"><button class="ptag-go" data-tagsearch="${escapeHtml(t)}" title="Show books tagged ${escapeHtml(t)}">${escapeHtml(t)}</button>`+
      `<button class="ptag-x" data-tagdel="${escapeHtml(t)}" aria-label="Remove tag ${escapeHtml(t)}" title="Remove">×</button></span>`).join("")+
    `<span class="ptag-in"><span class="ptag-ghost" id="profTagGhost" aria-hidden="true"></span>`+
      `<input id="profTagInput" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="profTagHint"`+
      ` placeholder="${bookTags(b).length?"Add a tag":"Add tags, separated by commas"}"></span></div>`+
    `<div class="ptag-hint muted" id="profTagHint" aria-live="polite"></div></div>`;
  document.getElementById("profBody").innerHTML=`<div class="pglance">${glance}</div>`+(featureOn("tags")?tagsSec:"")+author+
    (featureOn("highlights")?hlSec:"")+(featureOn("vocab")?vocabSec:"")+(featureOn("notes")?notesSec:"");
  document.getElementById("profFoot").innerHTML=
    `<button class="btn" id="profEditReading">${rs.length>1?"Edit a Reading…":"Edit Reading"}</button>`+
    `<span style="flex:1"></span><button class="btn" id="profEdit">Edit Details</button><button class="btn primary" id="profDone">Done</button>`;

  // wire up
  const q=id=>document.getElementById(id);
  document.querySelectorAll("#profBody [data-other]").forEach(x=>x.onclick=()=>{
    const o=others[+x.dataset.other];PROF.list=[o];PROF.idx=0;showProfileFor(o);});
  if(q("profFavOnly"))q("profFavOnly").onchange=e=>{PROF.favOnly=e.target.checked;PROF.hl=0;renderProfile();};
  if(q("profHlPrev"))q("profHlPrev").onclick=()=>{PROF.hl=(PROF.hl-1+pool.length)%pool.length;renderProfile();};
  if(q("profHlNext"))q("profHlNext").onclick=()=>{PROF.hl=(PROF.hl+1)%pool.length;renderProfile();};
  if(q("profHlAll"))q("profHlAll").onclick=()=>showHlItems(b.title||"Highlights",pool);
  q("profEdit").onclick=()=>{commitNoteEdit();PROF.editing=true;renderProfile();};
  q("profDone").onclick=()=>closeProfile();
  q("profEditReading").onclick=e=>{let at=e.currentTarget;if(PROF.noteEdit!=null){commitNoteEdit();keepScroll(renderProfile);at=q("profEditReading");}editReadingFromProfile(rs,at);};
  document.querySelectorAll("#profBody [data-note]").forEach(x=>x.onclick=e=>{
    if(e.target.closest("a,[data-notedel]"))return;   // a link opens; × deletes
    commitNoteEdit();PROF.noteEdit=x.dataset.note;PROF.noteDel=null;keepScroll(renderProfile);});
  document.querySelectorAll("#profBody [data-notedel]").forEach(x=>x.onclick=e=>{e.stopPropagation();
    const id=x.dataset.notedel;
    if(PROF.noteDel!==id){PROF.noteDel=id;keepScroll(renderProfile);return;}   // first click asks, second deletes
    PROF.noteDel=null;NOTES=NOTES.filter(n=>n.id!==id);touchData();persist();render();keepScroll(renderProfile);toast("Note deleted");});
  wireTagInput(b);
  const ta=q("profNoteText");
  if(ta){ta.focus({preventScroll:true});ta.setSelectionRange(ta.value.length,ta.value.length);
    const save=()=>keepScroll(()=>{commitNoteEdit();renderProfile();});
    ta.onkeydown=e=>{if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();save();}};
    document.querySelector("#profBody [data-notesave]").onclick=save;
    document.querySelector("#profBody [data-notecancel]").onclick=()=>{PROF.noteEdit=null;keepScroll(renderProfile);};}
}
function keepScroll(fn){const body=document.getElementById("profBody"),y=body.scrollTop;fn();body.scrollTop=y;}
// Save the note being edited (if any). Also runs when the profile closes or moves to another book,
// so typed text is never dropped.
function commitNoteEdit(){
  if(PROF.noteEdit==null)return;
  const id=PROF.noteEdit,ta=document.getElementById("profNoteText"); PROF.noteEdit=null;
  if(!ta)return;
  const v=ta.value.trim();
  if(id==="new"){const rs=readingsOfKey(PROF.key);if(!v||!rs.length)return;addNote(profileBook(rs),v);}
  else{const n=NOTES.find(x=>x.id===id);if(!n||n.text===v)return;
    if(v)n.text=v;else NOTES=NOTES.filter(x=>x!==n);}   // emptying a note deletes it
  touchData();persist();render();
}
// The book a highlight belongs to (same matching as highlightsFor).
function bookForHighlightKey(k){
  const bare=bareTitle(k);
  return BOOKS.find(b=>hlKey(b)===k)||BOOKS.find(b=>b.subtitle&&normTitle(b.title+": "+b.subtitle)===k)||BOOKS.find(b=>bareTitle(b.title)===bare)||null;
}
// Book titles on highlights (Highlights tab headings, Random highlight tile) open the profile.
document.addEventListener("click",e=>{
  const t=e.target.closest(".hl-booklink[data-hlkey]");if(!t)return;
  if(typeof DASH_EDIT!=="undefined"&&DASH_EDIT&&t.closest("#dashCharts"))return;   // editing the layout: a click selects the tile
  const b=bookForHighlightKey(decodeURIComponent(t.dataset.hlkey));
  if(b){e.stopPropagation();openProfile(b);}else toast("This title isn't in the library");
});
function stripTags(s){const d=document.createElement("div");d.innerHTML=s||"";return d.textContent||"";}

// One reading → the full editor. Several → pick which one first.
function editReadingFromProfile(rs,btn){
  const open=r=>{closeProfile();openModal(r);};
  if(rs.length===1){open(rs[0]);return;}
  const old=document.getElementById("profReadingMenu");if(old){old.remove();return;}
  const sorted=rs.slice().sort((a,b)=>String(b.dateStarted||"").localeCompare(String(a.dateStarted||"")));
  const m=document.createElement("div");m.id="profReadingMenu";m.className="pmenu";
  m.innerHTML=sorted.map((r,i)=>`<button data-r="${i}">${escapeHtml(
    r.abandoned?`Abandoned · started ${fmtDate(r.dateStarted)}`:r.dateFinished?`Finished ${fmtDate(r.dateFinished)}`:r.dateStarted?`Reading now · started ${fmtDate(r.dateStarted)}`:"Reading has no date.")}</button>`).join("");
  btn.parentElement.appendChild(m);
  m.onclick=e=>{const x=e.target.closest("[data-r]");if(x)open(sorted[+x.dataset.r]);};
}

/* --- Edit details: book-level fields, applied to every reading of this book --- */
const PROF_FIELDS=[
  ["title","Title","text"],["subtitle","Subtitle","text"],["authorFirst","Author first name","text"],["authorLast","Author last name","text"],
  ["genre","Genre","genre"],["subgenre","Subgenre","sub"],["gender","Author gender","gender"],["country","Author country of birth","country"],
  ["region","Author region","region"],["pages","Pages","num"],["published","Published (year)","num"],["lang","Original language","lang"]];
// A field's value across every reading: the shared value, or null when the readings disagree.
function sharedValue(rs,k){const vs=new Set(rs.map(r=>r[k]==null||r[k]===""?"":String(r[k])));return vs.size===1?[...vs][0]:null;}
function renderProfileEdit(b,rs){
  const opt=(vals,cur,varies)=>`<option value="">${varies?"Differs between readings":"—"}</option>`+vals.map(v=>`<option${v===cur?" selected":""}>${escapeHtml(v)}</option>`).join("");
  const field=([k,label,type])=>{const sv=sharedValue(rs,k),varies=sv===null,v=varies?"":sv,vd=varies?" data-varies":"";let input;
    if(type==="genre")input=`<select data-k="${k}"${vd}>${opt(catList("genre"),v,varies)}</select>`;
    else if(type==="gender")input=`<select data-k="${k}"${vd}>${opt(catList("gender"),v,varies)}</select>`;
    else if(type==="region")input=`<select data-k="${k}"${vd}>${opt(catList("region"),v,varies)}</select>`;
    else input=`<input data-k="${k}"${vd} value="${escapeHtml(v)}"${varies?` placeholder="Differs between readings"`:""}${type==="num"?` type="number" inputmode="numeric" min="1"`:""}`+
      `${type==="sub"?` list="subList"`:type==="country"?` list="countryList"`:type==="lang"?` list="langList"`:""}>`;
    return `<div class="field${k==="title"||k==="subtitle"?" full":""}"><label>${label}</label>${input}</div>`;};
  document.getElementById("profBody").innerHTML=
    `<p class="hint" style="margin:0 0 12px">${rs.length>1?`Changes apply to all ${rs.length} readings of this book.`:"Changes apply everywhere this book appears."} Word count is estimated from pages.</p>`+
    `<div class="grid pedit">${PROF_FIELDS.map(field).join("")}</div>`;
  document.getElementById("profFoot").innerHTML=`<span style="flex:1"></span><button class="btn" id="profCancel">Cancel</button><button class="btn primary" id="profSave">Save</button>`;
  const body=document.getElementById("profBody");
  const country=body.querySelector('[data-k="country"]');
  country.addEventListener("change",()=>{const r=COUNTRY_REGION[country.value.trim()];if(r)body.querySelector('[data-k="region"]').value=r;});
  document.getElementById("profCancel").onclick=()=>{PROF.editing=false;renderProfile();};
  document.getElementById("profSave").onclick=()=>saveProfileEdit(rs);
  body.querySelector('[data-k="title"]').focus();
}
// Saves only the fields you changed, on every reading. Untouched fields (and ones that differ between
// readings and were left blank) keep each reading's own value.
function saveProfileEdit(rs){
  const body=document.getElementById("profBody"),rec={};
  for(const [k,,type] of PROF_FIELDS){const el=body.querySelector(`[data-k="${k}"]`),raw=el.value.trim();
    const sv=sharedValue(rs,k);
    if(sv===null&&raw==="")continue;                    // differs between readings, left blank: keep each one's value
    if(sv!==null&&raw===sv)continue;                     // unchanged
    if(type==="num"&&raw!==""&&!(+raw>0)){toast("Pages and year must be positive numbers");return;}
    rec[k]=type==="num"?(raw?Math.round(+raw):null):(raw||null);}
  if("title" in rec&&!rec.title){toast("Please enter a title");return;}
  if(!Object.keys(rec).length){PROF.editing=false;renderProfile();return;}
  if("title" in rec)moveHighlightsToTitle(hlKey(rs[0]),rec.title);   // highlights follow a new title
  rs.forEach(r=>{Object.assign(r,rec);syncFirstAuthor(r);});   // these fields are the first author's
  touchData();persist();render();
  PROF.key=bookKey(rs[0]);PROF.editing=false;
  if(PROF.list[PROF.idx])PROF.list[PROF.idx]=rs[0];
  renderProfile();
  toast(rs.length>1?`Saved · updated all ${rs.length} readings`:"Saved");
}
function toggleProfilePerennial(){
  const rs=readingsOfKey(PROF.key);if(!rs.length)return;
  const on=!rs.some(r=>r.perennial);rs.forEach(r=>{if(on)r.perennial=true;else delete r.perennial;});   // absent = not perennial
  touchData();persist();render();renderProfile();
  toast(on?"Added to the Perennial Shelf":"Removed from the Perennial Shelf");
}

(function wireProfile(){
  const ov=document.getElementById("profileOverlay");
  ov.addEventListener("click",e=>{if(e.target===ov&&!PROF.editing)closeProfile();});
  document.getElementById("profClose").onclick=()=>closeProfile();
  document.getElementById("profPrev").onclick=()=>stepProfile(-1);
  document.getElementById("profNext").onclick=()=>stepProfile(1);
  document.getElementById("profPerennial").onclick=toggleProfilePerennial;
  document.addEventListener("keydown",e=>{
    if(!ov.classList.contains("open"))return;
    if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();
      if(PROF.noteEdit!=null){PROF.noteEdit=null;keepScroll(renderProfile);return;}
      if(PROF.noteDel!=null){PROF.noteDel=null;keepScroll(renderProfile);return;}
      if(e.target.id==="profTagInput"&&e.target.value){e.target.value="";updateTagHint(e.target);return;}
      if(PROF.editing){PROF.editing=false;renderProfile();}else closeProfile();return;}
    if(PROF.editing||(e.target.closest&&e.target.closest("input,textarea,select")))return;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopImmediatePropagation();stepProfile(e.key==="ArrowLeft"?-1:1);}
  },true);
  window.addEventListener("popstate",()=>{if(ov.classList.contains("open"))closeProfile(true);});
})();

/* --- Tags: book-level labels, kept on every reading of the book --- */
function cleanTag(t){return String(t||"").replace(/\s+/g," ").trim().slice(0,40);}
// A book's tags: every tag on any of its readings (a new reading of a tagged book still shows them).
function bookTags(b){const out=[],seen=new Set();
  readingsOfKey(bookKey(b)).concat([b]).forEach(r=>(Array.isArray(r.tags)?r.tags:[]).forEach(t=>{const k=t.toLowerCase();if(!seen.has(k)){seen.add(k);out.push(t);}}));
  return out;}
// Every tag in the library, with how many books use it (lowercase → {tag, n}).
function allTags(){const m=new Map(),done=new Set();
  BOOKS.forEach(b=>{const k=bookKey(b);if(done.has(k))return;done.add(k);
    bookTags(b).forEach(t=>{const x=m.get(t.toLowerCase());if(x)x.n++;else m.set(t.toLowerCase(),{tag:t,n:1});});});
  return m;}
function editDistance(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);
  for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  return d[a.length][b.length];}
// The existing tag that best matches what's being typed: one that starts with it, then one with a word
// starting with it or containing it, then a near-miss spelling. Tags the book already has are skipped.
function suggestTag(typed,have){
  const t=cleanTag(typed).toLowerCase();if(!t)return null;
  const skip=new Set(have.map(x=>x.toLowerCase()));
  const all=[...allTags().values()].filter(x=>!skip.has(x.tag.toLowerCase()));
  const best=list=>list.sort((x,y)=>y.n-x.n||x.tag.localeCompare(y.tag))[0];
  const exact=all.find(x=>x.tag.toLowerCase()===t);
  if(exact)return exact.tag===cleanTag(typed)?null:{tag:exact.tag,prefix:true};   // same tag, different capitals
  let m=best(all.filter(x=>x.tag.toLowerCase().startsWith(t)));if(m)return {tag:m.tag,prefix:true};
  m=best(all.filter(x=>x.tag.toLowerCase().split(/[\s-]+/).some(w=>w.startsWith(t))||(t.length>=3&&x.tag.toLowerCase().includes(t))));
  if(m)return {tag:m.tag,prefix:false};
  if(t.length<3)return null;
  const lim=t.length>=6?2:1;
  m=best(all.filter(x=>editDistance(t,x.tag.toLowerCase())<=lim));
  return m?{tag:m.tag,prefix:false}:null;
}
function splitTags(s){return String(s).split(/[,;]/).map(cleanTag).filter(Boolean);}
// Add tags to every reading of the open book; an existing tag's spelling wins over a new capitalization.
function addTags(list){
  const rs=readingsOfKey(PROF.key);if(!rs.length||!list.length)return false;
  const known=allTags(),cur=bookTags(rs[0]),have=new Set(cur.map(x=>x.toLowerCase()));let added=0;
  list.forEach(t=>{const k=t.toLowerCase();if(have.has(k))return;have.add(k);cur.push(known.has(k)?known.get(k).tag:t);added++;});
  if(!added)return false;
  rs.forEach(r=>{r.tags=cur.slice();});
  touchData();persist();render();return true;
}
function removeTag(tag){
  const rs=readingsOfKey(PROF.key),k=tag.toLowerCase();
  rs.forEach(r=>{if(!Array.isArray(r.tags))return;r.tags=r.tags.filter(x=>x.toLowerCase()!==k);if(!r.tags.length)delete r.tags;});
  touchData();persist();render();
}
// Save whatever is typed in the tag box (on Enter, a comma, switching books or closing).
function commitTagInput(rerender){
  const inp=document.getElementById("profTagInput");if(!inp||!inp.value.trim()||!PROF.key)return;
  const list=splitTags(inp.value);inp.value="";
  if(addTags(list)&&rerender){PROF.tagFocus=true;keepScroll(renderProfile);}
}
function tagTyped(inp){const v=inp.value,i=Math.max(v.lastIndexOf(","),v.lastIndexOf(";"));return {head:v.slice(0,i+1),tok:v.slice(i+1)};}
function updateTagHint(inp){
  const ghost=document.getElementById("profTagGhost"),hint=document.getElementById("profTagHint");if(!ghost||!hint)return null;
  const {tok}=tagTyped(inp),s=suggestTag(tok,bookTags(readingsOfKey(PROF.key)[0]||{}));
  const lead=tok.replace(/^\s+/,"");
  // inline prediction: the rest of the tag, drawn after what you've typed
  ghost.innerHTML=s&&s.prefix&&lead&&s.tag.toLowerCase().startsWith(lead.toLowerCase())
    ?`<span class="ptag-typed">${escapeHtml(inp.value)}</span>${escapeHtml(s.tag.slice(lead.length))}`:"";
  hint.innerHTML=s?`Press <kbd>Tab</kbd> for <b>${escapeHtml(s.tag)}</b>`:"";
  inp._sugg=s;return s;
}
function wireTagInput(b){
  const inp=document.getElementById("profTagInput");if(!inp)return;
  const ghost=document.getElementById("profTagGhost");
  inp.addEventListener("scroll",()=>{ghost.scrollLeft=inp.scrollLeft;});
  inp.oninput=()=>{
    // a comma or semicolon finishes the tags before it
    const {head,tok}=tagTyped(inp);
    if(head&&splitTags(head).length){const list=splitTags(head);inp.value=tok.replace(/^\s+/,"");
      if(addTags(list)){PROF.tagFocus=true;keepScroll(renderProfile);const n=document.getElementById("profTagInput");n.value=inp.value;updateTagHint(n);return;}}
    updateTagHint(inp);};
  inp.onkeydown=e=>{
    if(e.key==="Tab"&&!e.shiftKey&&inp._sugg){e.preventDefault();
      const {head}=tagTyped(inp);inp.value=head+(head?" ":"")+inp._sugg.tag;updateTagHint(inp);return;}
    if(e.key==="Enter"){e.preventDefault();commitTagInput(true);}};
  inp.onblur=()=>{setTimeout(()=>{const n=document.getElementById("profTagInput");
    if(n===inp&&document.activeElement!==inp&&inp.value.trim())commitTagInput(true);
    const h=document.getElementById("profTagHint");if(h&&!inp.value)h.innerHTML="";if(ghost)ghost.innerHTML="";},0);};
  document.querySelectorAll("#profBody [data-tagdel]").forEach(x=>x.onclick=()=>{removeTag(x.dataset.tagdel);PROF.tagFocus=true;keepScroll(renderProfile);});
  document.querySelectorAll("#profBody [data-tagsearch]").forEach(x=>x.onclick=()=>showTagInLibrary(x.dataset.tagsearch));
  if(PROF.tagFocus){PROF.tagFocus=false;inp.focus({preventScroll:true});}
}
// A tag's chip opens the Library, searched for that tag.
function showTagInLibrary(tag){
  closeProfile();
  const s=document.getElementById("search");s.value="#"+tag;
  ["fYear","fGenre","fRegion"].forEach(id=>{document.getElementById(id).value="";});
  const t=document.querySelector('.page[data-view="library"]');if(t)t.click();else render();
}

/* ============ READING LIST (queue of books to read next) ============
   Books you plan to read. They're kept in library.json (`queue`) but are not part of the library:
   no stats, charts or counts include them. "Start reading" moves one into the library as a new
   reading started today, so it shows in Currently Reading. Items are added and edited with the same
   form as books, minus the reading fields (dates, status). */
let QUEUE_FORM=null;   // null, or {item} while the book form is adding/editing a reading-list item
const QUEUE_KEYS=["title","subtitle","authorFirst","authorLast","authors","genre","subgenre","gender","country","region","pages","published","lang","notes"];
function todayStr(){const d=new Date(),p=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
function queueId(){return "q"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);}

function openQueueForm(item){
  openModal(null);
  QUEUE_FORM={item:item||null};
  document.getElementById("editModal").classList.add("queue-form");
  document.getElementById("modalTitle").textContent=item?"Edit queued title":"Add Title to Queue";
  document.getElementById("saveBtn").textContent=item?"Save":"Add to list";
  document.getElementById("deleteBtn").style.display=item?"inline-flex":"none";
  document.getElementById("deleteBtn").textContent="Remove";
  document.getElementById("hlSection").style.display="none";
  if(item){writeForm(item,false);document.getElementById("afAuthor").value=[item.authorFirst,item.authorLast].filter(Boolean).join(" ");}
  document.getElementById("fStart").value="";
}
function closeQueueForm(){
  if(!QUEUE_FORM)return;
  QUEUE_FORM=null;
  document.getElementById("editModal").classList.remove("queue-form");
  document.getElementById("saveBtn").textContent="Save";
  document.getElementById("deleteBtn").textContent="Delete";
}
function saveQueueItem(){
  const rec=readForm();
  if(!rec.title){toast("Please enter a title");return;}
  const it=QUEUE_FORM.item||{id:queueId(),added:todayStr()};
  QUEUE_KEYS.forEach(k=>{it[k]=rec[k]??null;});if(!it.authors)delete it.authors;
  const isNew=!QUEUE_FORM.item; if(isNew)QUEUE.push(it);
  touchData();persist();closeModal();render();
  fillPublished(it);
  toast(isNew?"Added to Queue":"Saved");
}
function removeQueueItem(){
  const it=QUEUE_FORM&&QUEUE_FORM.item; if(!it)return;
  const btn=document.getElementById("deleteBtn");
  if(!delArmed){delArmed=true;btn.textContent="Select Again to Remove";
    clearTimeout(delTimer);delTimer=setTimeout(()=>{resetDelete();btn.textContent="Remove";},4000);return;}
  resetDelete();
  QUEUE=QUEUE.filter(x=>x!==it);touchData();persist();closeModal();render();toast("Removed from Queue");
}
// Move a queued book into the library as a reading started today.
function startFromQueue(id){
  const it=QUEUE.find(x=>x.id===id); if(!it)return;
  const rec={id:nextId(),year:new Date().getFullYear(),dateStarted:todayStr(),dateFinished:null,completed:false,
    abandoned:false,days:null,wordsActual:null};
  QUEUE_KEYS.forEach(k=>{if(k!=="notes")rec[k]=it[k]??null;});if(!rec.authors)delete rec.authors;
  if(it.notes)addNote(rec,it.notes);   // its reading-list note becomes the book's first note
  rec.perennial=BOOKS.some(b=>bookKey(b)===bookKey(rec)&&b.perennial);   // perennial belongs to the book
  BOOKS.push(rec); QUEUE=QUEUE.filter(x=>x!==it);
  touchData();persist();render();
  toast(`Started “${rec.title}”. Moved to Currently Reading.`);
  fillPublished(rec);
}
function moveQueueItem(id,d){
  const i=QUEUE.findIndex(x=>x.id===id),j=i+d; if(i<0||j<0||j>=QUEUE.length)return;
  [QUEUE[i],QUEUE[j]]=[QUEUE[j],QUEUE[i]]; touchData();persist();renderQueue();
  const b=document.querySelector(`#queueBody [data-qrow="${id}"] [data-qmove="${d}"]`); if(b)b.focus();
}
// Notes as text, with web links shortened to their site name (they open in the browser).
function queueNotes(s){
  if(!s)return "";
  return String(s).split(/(https?:\/\/[^\s]+)/).map((part,i)=>{
    if(i%2===0)return escapeHtml(part);
    let host=part;try{host=new URL(part).hostname.replace(/^www\./,"");}catch(e){}
    return `<a href="${escapeHtml(part)}" target="_blank" rel="noopener" title="${escapeHtml(part)}">${escapeHtml(host)} ↗</a>`;}).join("");
}
function renderQueue(){
  const host=document.getElementById("queueBody"),n=QUEUE.length;
  document.getElementById("queueCount").textContent=n?`${n} title${n!==1?"s":""}`:"";
  if(!n){host.innerHTML=`<div class="queue-empty">No titles to read yet.</div>`;return;}
  const author=b=>escapeHtml(authorLine(b));
  host.innerHTML=`<div class="tablewrap"><table class="queue-table"><thead><tr><th class="qact"></th><th class="qnum">#</th><th data-lock data-colanchor>Title</th><th>Author</th><th class="qhide">Genre</th>`+
    `<th class="qhide">Author gender</th><th class="qhide">Country of origin</th><th class="qhide">Region of origin</th>`+
    `<th class="num qhide">Pages</th><th class="num qhide">Published</th><th class="qnotes">Notes</th><th class="qwide">Added</th></tr></thead><tbody>`+
    QUEUE.map((b,i)=>{const before=BOOKS.filter(x=>bookKey(x)===bookKey(b)).length;
      return `<tr data-qrow="${b.id}" class="clickable" title="Select to edit">`+
      `<td class="qact"><button class="btn" data-qmove="-1" title="Move up" aria-label="Move up"${i?"":" disabled"}>↑</button>`+
        `<button class="btn" data-qmove="1" title="Move down" aria-label="Move down"${i<n-1?"":" disabled"}>↓</button>`+
        `<button class="btn primary" data-qstart title="Moves to Currently Reading">▶ Start</button></td>`+
      `<td class="qnum">${i+1}</td>`+
      `<td class="title">${escapeHtml(b.title)}${b.subtitle?`<div class="muted qsub">${escapeHtml(b.subtitle)}</div>`:""}`+
        `${before?`<span class="tag qreread" title="Read at least once before">Read ${before}×</span>`:""}</td>`+
      `<td class="qauth">${author(b)}</td><td class="qhide">${b.subgenre||b.genre?`<span class="tag">${escapeHtml(b.subgenre||b.genre)}</span>`:""}</td>`+
      `<td class="qhide">${escapeHtml(valsOf(b,"gender").map(personGender).join(" · "))}</td><td class="qhide">${escapeHtml(valsOf(b,"country").join(" · "))}</td><td class="qhide">${escapeHtml(valsOf(b,"region").join(" · "))}</td>`+
      `<td class="num qhide">${b.pages?fmt(b.pages):""}</td><td class="num qhide">${b.published?pubLabel(b.published):""}</td>`+
      `<td class="qnotes">${queueNotes(b.notes)}</td><td class="qwide qdate muted">${b.added?fmtDate(b.added):""}</td>`+
      `</tr>`;}).join("")+
    `</tbody></table></div>`;
  colToggle(host.querySelector("table"),"queue");
  host.querySelectorAll("tr[data-qrow]").forEach(tr=>{const id=tr.dataset.qrow;
    tr.onclick=e=>{if(e.target.closest("a"))return;   // a link in the notes opens on its own
      const b=e.target.closest("button");
      if(b&&b.dataset.qmove){moveQueueItem(id,+b.dataset.qmove);return;}
      if(b&&b.hasAttribute("data-qstart")){startFromQueue(id);return;}
      if(!b)openQueueForm(QUEUE.find(x=>x.id===id));};});
}
document.getElementById("queueAddBtn").onclick=()=>openQueueForm(null);
// The Mac app's window can't open web pages, so there a note's link is copied instead.
document.addEventListener("click",e=>{
  const a=e.target.closest(".qnotes a,.pnote-text a");if(!a||!window.__TAURI__)return;
  e.preventDefault();
  const url=a.getAttribute("href"),done=()=>toast("Link copied. Paste it in a browser.");
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(url).then(done,()=>toast(url));else toast(url);
});

