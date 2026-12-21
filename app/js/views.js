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
    const finishedDates=readings.map(r=>r.dateFinished).filter(Boolean).sort();
    // the row shows the latest reading (its year, status and so on)
    const b0=readings.slice().sort((x,y)=>(x.dateFinished||"9999")<(y.dateFinished||"9999")?-1:1).slice(-1)[0];
    return {b:b0, title:b0.title||"Untitled",
      author:authorLine(b0),
      times:timesRead(b0), last:finishedDates.slice(-1)[0]||""};
  }).sort((a,b)=> b.times-a.times || (a.last<b.last?1:a.last>b.last?-1:0) || a.title.localeCompare(b.title));
  document.getElementById("count").textContent=rows.length?`${rows.length} perennial${rows.length!==1?"s":""}`:"";
  if(!rows.length){
    host.innerHTML=`<div class="empty">No perennial titles yet.</div>`;
    return;
  }
  const totalReads=rows.reduce((s,r)=>s+r.times,0);
  const top=rows[0];
  const summary=`<div class="shelf-summary"><b>${rows.length}</b> perennial title${rows.length!==1?"s":""} · `+
    `<b>${totalReads}</b> total reading${totalReads!==1?"s":""}`+
    (top&&top.times>1?` · most read: <b>${escapeHtml(top.title)}</b> (${top.times}×)`:"")+`</div>`;
  // The Bookshelf's columns, one row per title
  const cols=libColumns();
  const body=rows.map(r=>`<tr data-id="${r.b.id}">`+cols.map(c=>`<td${c.cls?` class="${c.cls}"`:""}>${c.render?c.render(r.b):escapeHtml(String(val(r.b,c)??""))}</td>`).join("")+`</tr>`).join("");
  host.innerHTML=`<div class="shelf-head">${summary}<button class="btn" type="button" id="perenColsBtn" title="Show or hide columns">Columns</button></div>`+
    `<div class="tablewrap booktable"><table>
      <thead><tr>${cols.map(c=>`<th${(c.cls||"").replace("title","").trim()?` class="${(c.cls||"").replace("title","").trim()}"`:""}>${c.label}</th>`).join("")}</tr></thead>
      <tbody id="shelfRows">${body}</tbody></table></div>`;
  const table=host.querySelector("table");
  colToggle(table,"perennial");
  document.getElementById("perenColsBtn").onclick=e=>{const b=e.currentTarget;e.stopPropagation();
    if(COL_MENU&&COL_MENU.btn===b){closeColMenu();return;}
    openColMenu(table,"perennial",b);};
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
    out.push({key,title:h.title||key,word:w,added:h.added||null,author:h.author||""}); });
  return out;
}
// Fetch a definition from the free Dictionary API; cache in DEFS (persisted). Returns after resolving.
// A definition or note added in the word pane is marked edited, so look-ups never replace it.
async function lookUpWord(word){
  try{
    const r=await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/"+encodeURIComponent(word.toLowerCase()));
    if(!r.ok)return {ok:false};
    const j=await r.json(); const e=Array.isArray(j)?j[0]:null;
    const m=e&&e.meanings&&e.meanings[0]; const d=m&&m.definitions&&m.definitions[0];
    return d?{ok:true,def:d.definition,pos:m.partOfSpeech||""}:{ok:false};
  }catch(e){return {ok:false,offline:true};}
}
async function fetchDefinition(word,retry){
  const k=word.toLowerCase();
  if(DEFS[k]&&!(retry&&!DEFS[k].ok&&!DEFS[k].edited))return DEFS[k];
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
// retry: also try again for words the dictionary didn't have last time (the Look Up Missing Definitions button).
async function fetchMissingDefs(words,retry){
  const need=[...new Set(words.map(w=>w.toLowerCase()))].filter(w=>!DEFS[w]||(retry&&!DEFS[w].ok&&!DEFS[w].edited));
  if(!need.length || vocabFetching)return;
  vocabFetching=true;
  const q=need.slice();
  const worker=async()=>{ while(q.length){const w=q.shift(); await fetchDefinition(w,retry);} };
  await Promise.all([worker(),worker(),worker()]);   // 3 at a time
  vocabFetching=false;
  persist(); if(currentView==="vocab")renderVocab();
}
function defText(word){
  const e=DEFS[word.toLowerCase()];
  if(!e)return `<span class="muted">Looking up…</span>`;
  const note=e.note?`<div class="vnote">${escapeHtml(e.note)}</div>`:"";
  if(!e.ok)return `<span class="muted">No definition yet</span>${note}`;
  return `${e.pos?`<i class="vpos">${escapeHtml(e.pos)}</i> `:""}${escapeHtml(e.def)}${note}`;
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
    `${items.length} word${items.length!==1?"s":""} · ${keys.length} title${keys.length!==1?"s":""}`;
  VOCAB_LIST=[];   // the words in the order shown, for ‹ › in the word pane
  document.getElementById("vocabGroups").innerHTML=keys.length?keys.map(k=>{
    const arr=groups[k].slice().sort((a,b)=>a.word.toLowerCase().localeCompare(b.word.toLowerCase()));
    return `<div class="card" style="margin-bottom:12px">
      <h3 style="text-transform:none;color:var(--ink)">${escapeHtml(arr[0].title||k)}<span class="cardsub">${arr.length} word${arr.length!==1?"s":""}</span></h3>
      <div class="vocab-list">${arr.map(it=>{VOCAB_LIST.push(it.word);return `<div class="vocab-item" role="button" tabindex="0" data-word="${escapeHtml(it.word)}" title="Select to see where it came from and edit its definition and notes"><span class="vword">${escapeHtml(it.word)}</span><span class="vdef">${defText(it.word)}</span></div>`;}).join("")}</div></div>`;
  }).join(""):(all.length?`<div class="empty">No words match.</div>`
    :`<div class="empty">No vocabulary yet. Single-word Kindle highlights appear here.</div>`);
  // auto-fetch any missing definitions for what's shown
  fetchMissingDefs(items.map(it=>it.word));
}
/* ----- Word pane: where a word came from, its definition and notes ----- */
let VOCAB_LIST=[],WORD=null;   // WORD: the word open in the pane
function openWord(word){
  WORD={word,lookup:null};
  const k=word.toLowerCase(),e=DEFS[k]||{};
  const uses=vocabItems().filter(it=>it.word.toLowerCase()===k);
  const hls=HL.filter(h=>isVocabText(h.text)&&vocabWord(h.text).toLowerCase()===k);
  document.getElementById("wordTitle").textContent=word;
  document.getElementById("wordSub").textContent=e.pos||"";
  document.getElementById("wordPos2").value=e.ok?(e.pos||""):"";
  document.getElementById("wordDef").value=e.ok?(e.def||""):"";
  document.getElementById("wordNote").value=e.note||"";
  wordDefSrc(e);
  document.getElementById("wordFromN").textContent=uses.length>1?`${uses.length} titles`:"";
  document.getElementById("wordFrom").innerHTML=uses.map(it=>{const bk=bookForHighlightKey(it.key);
    const h=hls.find(x=>(x.key||normTitle(x.title))===it.key),when=h&&h.added?fmtDate(h.added):"";
    return `<div class="wordsrc">${bk?`<button type="button" class="plink" data-wordbook="${encodeURIComponent(it.key)}" title="Open the book profile">${escapeHtml(it.title)}</button>`:`<b>${escapeHtml(it.title)}</b>`}`+
      `<span class="muted">${escapeHtml([it.author,when?"highlighted "+when:""].filter(Boolean).join(" · "))}</span></div>`;}).join("")||`<span class="muted">No title found.</span>`;
  const i=VOCAB_LIST.findIndex(w=>w.toLowerCase()===k),n=VOCAB_LIST.length;
  document.getElementById("wordNav").hidden=i<0||n<2;
  document.getElementById("wordPos").textContent=i>=0?`${i+1} of ${n}`:"";
  document.getElementById("wordPrev").disabled=i<=0;document.getElementById("wordNext").disabled=i<0||i>=n-1;
  document.getElementById("wordOverlay").classList.add("open");
  document.getElementById("wordDef").scrollTop=0;
}
function wordDefSrc(e){document.getElementById("wordDefSrc").textContent=e.edited?"· edited":e.ok?"· from the dictionary":"";}
function wordDirty(){if(!WORD)return false;const e=DEFS[WORD.word.toLowerCase()]||{};
  return document.getElementById("wordDef").value.trim()!==(e.ok?(e.def||""):"")||document.getElementById("wordPos2").value.trim()!==(e.ok?(e.pos||""):"")||
    document.getElementById("wordNote").value.trim()!==(e.note||"");}
// Saving marks the definition edited when it was changed by hand (or cleared), so look-ups never replace it;
// keeping exactly what Look Up found leaves it as a dictionary definition.
function saveWord(quiet){if(!WORD)return;
  const word=WORD.word,k=word.toLowerCase(),old=DEFS[k]||{};
  if(!wordDirty()){closeWord();return;}
  const def=document.getElementById("wordDef").value.trim(),pos=document.getElementById("wordPos2").value.trim().slice(0,30),note=document.getElementById("wordNote").value.trim();
  const lk=WORD.lookup,fromLookup=!!(lk&&lk.ok&&def===lk.def&&pos===(lk.pos||""));
  let edited=!!old.edited;
  if(def!==(old.ok?(old.def||""):"")||pos!==(old.ok?(old.pos||""):""))edited=!fromLookup;
  const e={ok:!!def};if(def){e.def=def;e.pos=pos;}if(note)e.note=note;if(edited)e.edited=true;
  DEFS[k]=e;persist();closeWord();renderVocab();if(!quiet)toast(`Saved “${word}”`);
}
function closeWord(){WORD=null;document.getElementById("wordOverlay").classList.remove("open");}
function stepWord(d){if(!WORD)return;const i=VOCAB_LIST.findIndex(w=>w.toLowerCase()===WORD.word.toLowerCase());const w=VOCAB_LIST[i+d];if(!w)return;
  if(wordDirty())saveWord(true);openWord(w);}
async function lookUpWordInPane(){if(!WORD)return;const btn=document.getElementById("wordLookup"),word=WORD.word;
  btn.disabled=true;btn.textContent="Looking Up…";
  const r=await lookUpWord(word);
  btn.disabled=false;btn.textContent="📖 Look Up";
  if(!WORD||WORD.word!==word)return;
  if(!r.ok){toast(r.offline?"Couldn't reach the dictionary. Check the internet connection.":`The dictionary has no entry for “${word}”`);return;}
  WORD.lookup=r;document.getElementById("wordDef").value=r.def;document.getElementById("wordPos2").value=r.pos||"";
  document.getElementById("wordDefSrc").textContent="· from the dictionary (not saved yet)";}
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
    `${items.length} highlight${items.length!==1?"s":""} · ${keys.length} title${keys.length!==1?"s":""}`;
  let upd="";
  if(HL_UPDATED){const d=new Date(HL_UPDATED);
    upd=isNaN(d)?"":"Highlights last updated "+d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});}
  document.getElementById("hlUpdated").textContent=upd;
  const meta=hlMeta;
  document.getElementById("hlGroups").innerHTML=keys.length?keys.map(k=>{
    const arr=groups[k],g0=arr[0];
    return `<div class="card" style="margin-bottom:12px">
      <h3 style="text-transform:none;color:var(--ink)">${bookForHighlightKey(k)?`<span class="hl-booklink" data-hlkey="${encodeURIComponent(k)}" title="Open the book profile">${escapeHtml(g0.title||k)}</span>`:escapeHtml(g0.title||k)}
        <span class="cardsub">${escapeHtml(g0.author||"")}${g0.author?" · ":""}${arr.length}</span></h3>
      <div class="hl-list" style="max-height:none">${arr.map(h=>`<div class="hl-item">
        <div class="hl-text">${escapeHtml(h.text)}</div><div class="hl-meta">${meta(h)}${favBtn(h)}</div></div>`).join("")}</div></div>`;
  }).join(""):(HL.length?`<div class="empty">No highlights match.</div>`
    :`<div class="empty">No highlights yet. Import them from a Kindle, or add them in the book editor.</div>`);
}

