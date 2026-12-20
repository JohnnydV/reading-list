/* ============ BOOK PROFILE ============
   One window per book (all readings of the same title + author together): dates, size, pace, author,
   highlights and notes. "Edit details" changes book-level fields on every reading at once;
   "Edit a reading…" opens the full editor for one reading (dates, abandoned, notes). */
const PROF={key:null,list:[],idx:0,hl:0,favOnly:false,editing:false,pushed:false,noteEdit:null};

function readingsOfKey(key){return BOOKS.filter(b=>bookKey(b)===key);}
// The reading whose details represent the book: the most recent one.
function profileBook(rs){return rs.slice().sort((a,b)=>String(b.dateFinished||b.dateStarted||"").localeCompare(String(a.dateFinished||a.dateStarted||"")))[0];}
function fmtDate(d){if(!d)return"";const x=new Date(String(d).slice(0,10)+"T12:00:00");
  return isNaN(x)?String(d):x.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});}
function authorName(b){return [b.authorFirst,b.authorLast].filter(Boolean).join(" ");}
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
  commitNoteEdit();PROF.key=bookKey(book);PROF.hl=0;PROF.editing=false;
  renderProfile();
  const b=document.getElementById("profBody");if(b)b.scrollTop=0;
}
function closeProfile(fromHistory){
  commitNoteEdit();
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
  const draftEl=PROF.noteEdit!=null&&document.getElementById("profNoteText"), draft=draftEl?draftEl.value:null;   // keep typed text across re-renders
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
  pb.title=perennial?"On your Perennial Shelf. Click to remove it.":"Add to your Perennial Shelf";

  if(PROF.editing){renderProfileEdit(b,rs);return;}

  const S=(k,v,sub)=>`<div class="pstat"><div class="k">${k}</div><div class="v">${v}</div>${sub?`<div class="s">${sub}</div>`:""}</div>`;
  const glance=[
    S("Times read",done.length||"—",done.length?"":now?"Reading now":"Not finished"),
    S(done.length>1?"First read":"Read",done.length?escapeHtml(fmtDate(done[0])):"—"),
    done.length>1?S("Last read",escapeHtml(fmtDate(done[done.length-1]))):"",
    S("Pages",b.pages?fmt(b.pages):"—"),
    S("Words",words?fmtK(words):"—",words?"estimated from pages":""),
    S("Published",b.published||"—"),
    S("Days to read",avgDays?Math.round(avgDays)+(paced.length>1?" avg":""):"—"),
    S("Pages / day",pace?pace.toFixed(1):"—",pace&&usual?`your usual ${usual.toFixed(1)}`:""),
    S("Highlights",hls.length,favs?`${favs} favorite${favs!==1?"s":""}`:""),
  ].join("");

  // author, with your other books by them
  const ak=normTitle(b.authorFirst)+"|"+normTitle(b.authorLast);
  const others=[],seen=new Set([PROF.key]);
  if(b.authorLast||b.authorFirst)BOOKS.forEach(o=>{const k=bookKey(o);
    if(!seen.has(k)&&normTitle(o.authorFirst)+"|"+normTitle(o.authorLast)===ak){seen.add(k);others.push(o);}});
  others.sort((x,y)=>String(x.title).localeCompare(String(y.title)));
  const who=[b.gender==="Men"?"Man":b.gender==="Women"?"Woman":b.gender,b.country,b.region].filter(Boolean).map(escapeHtml).join(" · ");
  const author=`<div class="psec"><h4>Author</h4><div class="pauthor"><b>${escapeHtml(authorName(b)||"Unknown")}</b>${who?`<span>${who}</span>`:""}</div>`+
    (others.length?`<div class="pother">Also in your library: ${others.map((o,i)=>`<button class="plink" data-other="${i}">${escapeHtml(o.title||"Untitled")}</button>`).join("")}</div>`:"")+`</div>`;

  // highlights: one at a time
  const pool=PROF.favOnly?hls.filter(h=>h.fav):hls;
  if(PROF.hl>=pool.length)PROF.hl=0;
  const h=pool[PROF.hl];
  const hlSec=`<div class="psec"><h4>Highlights <span class="muted">${hls.length}</span>`+
    (favs?`<label class="chk pfav"><input type="checkbox" id="profFavOnly"${PROF.favOnly?" checked":""}> Favorites only</label>`:"")+`</h4>`+
    (h?`<div class="hl-item phl"><div class="hl-text">${escapeHtml(String(h.text).trim())}</div>`+
        `<div class="hl-meta">${hlMeta(h)}${h.fav?' · <span title="Favorite">★</span>':""}</div></div>`+
        `<div class="phl-nav">${pool.length>1?`<button class="btn sm" id="profHlPrev" aria-label="Previous highlight">‹</button>`+
          `<span class="muted">${PROF.hl+1} of ${pool.length}</span><button class="btn sm" id="profHlNext" aria-label="Next highlight">›</button>`:""}`+
          `<button class="btn sm ghost" id="profHlAll">Show all</button></div>`
      :`<p class="muted">${hls.length?"No favorites yet.":"No highlights for this book yet."}</p>`)+`</div>`;

  // vocabulary from this book
  const hk=new Set(hls.map(x=>x.key||normTitle(x.title)));
  const vocab=vocabItems().filter(v=>hk.has(v.key));
  const vocabSec=vocab.length?`<div class="psec"><h4>Vocabulary <span class="muted">${vocab.length}</span></h4><div class="pvocab">`+
    vocab.slice(0,12).map(v=>`<span class="tag" title="${escapeHtml(stripTags(defText(v.word)))}">${escapeHtml(v.word)}</span>`).join("")+
    (vocab.length>12?`<span class="muted">+${vocab.length-12} more</span>`:"")+`</div></div>`:"";

  // notes, one per reading, edited in place
  const when=r=>r.dateFinished?fmtDate(r.dateFinished):r.dateStarted?"Started "+fmtDate(r.dateStarted):"Undated reading";
  const multi=rs.length>1, byDate=rs.slice().sort((a,b)=>String(a.dateFinished||a.dateStarted||"").localeCompare(String(b.dateFinished||b.dateStarted||"")));
  const noteRow=r=>{const txt=String(r.notes||"").trim(), lab=multi?`<div class="muted">${escapeHtml(when(r))}</div>`:"";
    if(PROF.noteEdit===r.id)return `<div class="pnote editing">${lab}<textarea id="profNoteText" rows="4" placeholder="Your thoughts on this book…">${escapeHtml(draft??txt)}</textarea>`+
      `<div class="pnote-act"><span class="muted">⌘↩ to save</span><span style="flex:1"></span><button class="btn" data-notecancel>Cancel</button><button class="btn primary" data-notesave>Save</button></div></div>`;
    if(txt)return `<div class="pnote clickable" data-note="${r.id}" title="Click to edit">${lab}${escapeHtml(txt)}</div>`;
    return `<button class="pnote-add" data-note="${r.id}">＋ Add a note${multi?` for ${escapeHtml(when(r))}`:""}</button>`;};
  const notesSec=`<div class="psec"><h4>Notes</h4>${byDate.map(noteRow).join("")}</div>`;

  document.getElementById("profBody").innerHTML=`<div class="pglance">${glance}</div>`+author+hlSec+vocabSec+notesSec;
  document.getElementById("profFoot").innerHTML=
    `<button class="btn" id="profEditReading">${rs.length>1?"Edit a reading…":"Edit reading"}</button>`+
    `<span style="flex:1"></span><button class="btn" id="profEdit">Edit details</button><button class="btn primary" id="profDone">Done</button>`;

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
  document.querySelectorAll("#profBody [data-note]").forEach(x=>x.onclick=()=>{commitNoteEdit();PROF.noteEdit=+x.dataset.note;keepScroll(renderProfile);});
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
  const r=BOOKS.find(b=>b.id===id); if(!r||!ta)return;
  const v=ta.value.trim()||null;
  if((r.notes||null)===v)return;
  r.notes=v; touchData();persist();render();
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
  if(b){e.stopPropagation();openProfile(b);}else toast("This book isn't in your library");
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
    r.abandoned?`Abandoned · started ${fmtDate(r.dateStarted)}`:r.dateFinished?`Finished ${fmtDate(r.dateFinished)}`:r.dateStarted?`Reading now · started ${fmtDate(r.dateStarted)}`:"Undated reading")}</button>`).join("");
  btn.parentElement.appendChild(m);
  m.onclick=e=>{const x=e.target.closest("[data-r]");if(x)open(sorted[+x.dataset.r]);};
}

/* --- Edit details: book-level fields, applied to every reading of this book --- */
const PROF_FIELDS=[
  ["title","Title","text"],["subtitle","Subtitle","text"],["authorFirst","Author first name","text"],["authorLast","Author last name","text"],
  ["genre","Genre","genre"],["subgenre","Subgenre","sub"],["gender","Author gender","gender"],["country","Country","country"],
  ["region","Region","region"],["pages","Pages","num"],["published","Published (year)","num"]];
// A field's value across every reading: the shared value, or null when the readings disagree.
function sharedValue(rs,k){const vs=new Set(rs.map(r=>r[k]==null||r[k]===""?"":String(r[k])));return vs.size===1?[...vs][0]:null;}
function renderProfileEdit(b,rs){
  const opt=(vals,cur,varies)=>`<option value="">${varies?"Differs between readings":"—"}</option>`+vals.map(v=>`<option${v===cur?" selected":""}>${escapeHtml(v)}</option>`).join("");
  const field=([k,label,type])=>{const sv=sharedValue(rs,k),varies=sv===null,v=varies?"":sv,vd=varies?" data-varies":"";let input;
    if(type==="genre")input=`<select data-k="${k}"${vd}>${opt(["Fiction","Nonfiction"],v,varies)}</select>`;
    else if(type==="gender")input=`<select data-k="${k}"${vd}>${opt(["Men","Women","Non-binary"],v,varies)}</select>`;
    else if(type==="region")input=`<select data-k="${k}"${vd}>${opt(REGIONS,v,varies)}</select>`;
    else input=`<input data-k="${k}"${vd} value="${escapeHtml(v)}"${varies?` placeholder="Differs between readings"`:""}${type==="num"?` type="number" inputmode="numeric" min="1"`:""}`+
      `${type==="sub"?` list="subList"`:type==="country"?` list="countryList"`:""}>`;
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
  rs.forEach(r=>Object.assign(r,rec));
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
  toast(on?"Added to your Perennial Shelf":"Removed from your Perennial Shelf");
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
      if(PROF.editing){PROF.editing=false;renderProfile();}else closeProfile();return;}
    if(PROF.editing||(e.target.closest&&e.target.closest("input,textarea,select")))return;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopImmediatePropagation();stepProfile(e.key==="ArrowLeft"?-1:1);}
  },true);
  window.addEventListener("popstate",()=>{if(ov.classList.contains("open"))closeProfile(true);});
})();
