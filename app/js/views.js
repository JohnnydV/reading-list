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
  host.innerHTML=`<div class="shelf-head">${summary}<button class="btn" type="button" id="perenColsBtn" title="Show or hide columns">Edit Columns</button></div>`+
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
// A single-word highlight is a vocabulary word. Kindle hyphenates words across line breaks ("elo-\ncution"), so a hyphen
// followed by a line break or space between two letters joins the word back up; soft hyphens are dropped.
function vocabClean(t){return String(t||"").replace(/\u00AD/g,"").replace(/(\p{L})[-‐‑]\s+(?=\p{L})/gu,"$1").trim();}
function isVocabText(t){t=vocabClean(t);return !!t && !/\s/.test(t) && /\p{L}/u.test(t);}
// Punctuation and quotes around the word go ("elocution?'" → "elocution"); apostrophes and hyphens inside it stay (o'clock).
function vocabWord(t){return vocabClean(t).replace(/^[^\p{L}]+|[^\p{L}]+$/gu,"");}
// Other spellings worth trying when the dictionary doesn't know the first guess: the hyphen kept where Kindle broke
// a line ("well-⏎known" may really be well-known), and an apostrophe at either end kept ('tis, o').
const VOCAB_ALTS={};   // first guess (lower case) → other spellings, filled by vocabItems
function vocabAlts(t,word){const out=[],add=x=>{x=x.replace(/[’]/g,"'");if(x&&x.toLowerCase()!==word.toLowerCase()&&!out.includes(x))out.push(x);};
  const raw=String(t||"").replace(/\u00AD/g,"");
  const bases=[vocabClean(t)];if(/(\p{L})[-‐‑]\s+(?=\p{L})/u.test(raw))bases.push(raw.replace(/(\p{L})[-‐‑]\s+(?=\p{L})/gu,"$1-").trim());
  bases.forEach(s=>{const core=s.replace(/^[^\p{L}'’]+|[^\p{L}'’]+$/gu,""),bare=core.replace(/^[^\p{L}]+|[^\p{L}]+$/gu,"");
    add(bare);if(/^['’]\p{L}/u.test(core))add("'"+bare);if(/\p{L}['’]$/u.test(core))add(bare+"'");});
  return out;}
// the spelling the dictionary knew, when it wasn't the first guess
const shownWord=w=>{const e=DEFS[String(w).toLowerCase()];return (e&&e.spelled)||w;};
// One entry per (book, word); dedupes repeats of the same word within a title.
function vocabItems(){
  const seen=new Set(), out=[];
  HL.forEach(h=>{ if(!isVocabText(h.text))return; const w=vocabWord(h.text); if(w.length<2)return;
    const alts=vocabAlts(h.text,w);if(alts.length)VOCAB_ALTS[w.toLowerCase()]=alts;
    const key=h.key||normTitle(h.title); const id=key+"|"+w.toLowerCase();
    if(seen.has(id))return; seen.add(id);
    out.push({key,title:h.title||key,word:w,added:h.added||null,author:h.author||""}); });
  return out;
}
/* ----- Looking up words. Wiktionary first (every sense, plus etymology and root words); the Free Dictionary
   API as a fallback for definitions. Only the word itself is sent. Each entry in DEFS keeps the two kinds apart:
     looked up:  ok, def, pos (the sense shown), src, senses[{pos,def}], etym, roots[{lang,term,tr,gloss}], via, viaEtym, checked
     user:       note (never touched by look-ups)
----- */
const WIKT="https://en.wiktionary.org";
const DICT_SRC={wiktionary:"Wiktionary",freedict:"Free Dictionary API"};
const DICT_CREDIT={wiktionary:"Wiktionary (CC BY-SA)",freedict:"Free Dictionary API (from Wiktionary, CC BY-SA)"};
const NEEDS_NET="Looking up definitions requires internet access.";
let DEFS_OFFLINE=false;   // the last look-up couldn't reach the internet
const ROOT_LANGS={la:"Latin",grc:"Ancient Greek",el:"Greek",fro:"Old French",frm:"Middle French",fr:"French",xno:"Anglo-Norman",
  enm:"Middle English",ang:"Old English",non:"Old Norse",de:"German",nl:"Dutch",it:"Italian",es:"Spanish",ar:"Arabic",he:"Hebrew",sa:"Sanskrit"};
function htmlText(html){const d=new DOMParser().parseFromString("<div>"+html+"</div>","text/html");
  d.body.querySelectorAll("style,script,link,ol,ul,dl,sup.reference").forEach(n=>n.remove());   // styles, sub-senses, examples
  return (d.body.textContent||"").replace(/\s+/g," ").trim();}
async function wiktJson(url){const r=await fetch(url);if(r.status===404)return null;if(!r.ok)throw new Error(r.status);return r.json();}
// Every English sense: [{pos,def}]; [] when Wiktionary has no English entry. Throws when unreachable.
async function wiktSenses(word){
  const j=await wiktJson(`${WIKT}/api/rest_v1/page/definition/${encodeURIComponent(word)}`),out=[];
  ((j&&j.en)||[]).forEach(g=>(g.definitions||[]).forEach(d=>{const t=htmlText(d.definition||"");
    if(t&&out.length<12)out.push({pos:(g.partOfSpeech||"").toLowerCase(),def:t});}));
  return out;
}
// The English etymology: its text, the root words it names, and English parts it's built from (seigneur + -ial).
async function wiktEtymology(word){
  const api=`${WIKT}/w/api.php?action=parse&format=json&formatversion=2&origin=*&page=${encodeURIComponent(word)}`;
  const sj=await wiktJson(api+"&prop=sections");const secs=sj&&sj.parse&&sj.parse.sections;
  if(!secs)return {text:"",roots:[],bases:[]};
  let inEn=false,idx=null;
  for(const s of secs){if(+s.level===2){if(inEn)break;inEn=s.line==="English";continue;}
    if(inEn&&/^Etymology/.test(s.line)){idx=s.index;break;}}
  if(idx==null)return {text:"",roots:[],bases:[]};
  const tj=await wiktJson(api+`&prop=text&section=${idx}&disableeditsection=1&disabletoc=1`);
  const d=new DOMParser().parseFromString((tj&&tj.parse&&tj.parse.text)||"","text/html");
  const ps=[...d.querySelectorAll("p")];
  const full=ps.map(p=>p.textContent.replace(/\[\d+\]/g,"").replace(/\s+/g," ").trim()).filter(Boolean).join(" ");
  const text=full.length<=900?full:full.slice(0,900).replace(/[^.;]*$/,"").trim()+" …";
  const roots=[],bases=[],seen=new Set();
  ps.forEach(p=>p.querySelectorAll(".mention[lang]").forEach(m=>{const lang=m.getAttribute("lang"),term=m.textContent.trim();if(!term)return;
    if(lang==="en"){if(!/^-|-$/.test(term))bases.push(term);return;}
    if(seen.has(lang)||roots.length>=5)return;seen.add(lang);   // one per language (skips spelling variants)
    const prev=m.previousElementSibling,name=prev&&prev.classList.contains("etyl")?prev.textContent.trim():(ROOT_LANGS[lang]||lang);
    let tr="",gloss="",n=m.nextElementSibling;
    for(let k=0;n&&k<6&&!n.classList.contains("mention");k++,n=n.nextElementSibling){
      if(n.classList.contains("tr")&&!tr)tr=n.textContent.trim();
      if(n.classList.contains("mention-gloss")&&!gloss)gloss=n.textContent.trim();}
    roots.push({lang:name,term,tr,gloss});}));
  return {text,roots,bases};
}
const LOOK_V=2;   // look-ups older than this are redone when the word is opened
// "plural of peregrination" → "peregrination"
function formOf(def){const m=String(def||"").match(/^(.{0,60}?)\bof ([\p{L}'’-]+)\s*\.?$/u);
  return m&&/plural|past|participle|singular|comparative|superlative|form|spelling|inflection|gerund/i.test(m[1])?m[2]:null;}
// One look-up: {ok,def,pos,src,senses,etym,roots,via,viaEtym,checked} or {offline:true}
async function lookUpWord(word){
  const w=word.toLowerCase();
  if(navigator.onLine===false){DEFS_OFFLINE=true;return {offline:true};}
  let senses=null,ety=null,reached=false;
  try{senses=await wiktSenses(w);reached=true;}catch(e){}
  try{ety=await wiktEtymology(w);reached=true;}catch(e){}
  let out={ok:false};
  // An inflected or variant form ("plural of peregrination"): use the base word's senses and etymology
  const base=senses&&senses.length&&senses.every(x=>formOf(x.def))?formOf(senses[0].def):null;
  if(base&&base.toLowerCase()!==w){
    try{const bs=await wiktSenses(base.toLowerCase());
      if(bs.length){out={ok:true,def:bs[0].def,pos:bs[0].pos,src:"wiktionary",senses:bs,formOf:senses[0].def,lemma:base};
        if(!ety||!(ety.text||ety.roots.length))ety=await wiktEtymology(base.toLowerCase()).catch(()=>ety);}}catch(e){}}
  if(!out.ok&&senses&&senses.length)out={ok:true,def:senses[0].def,pos:senses[0].pos,src:"wiktionary",senses};
  if(!out.ok){   // fallback: the Free Dictionary API
    try{const r=await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/"+encodeURIComponent(w));reached=true;
      if(r.ok){const j=await r.json(),ss=[];
        (Array.isArray(j)?j:[]).forEach(e=>(e.meanings||[]).forEach(m=>(m.definitions||[]).forEach(d=>{if(d.definition&&ss.length<12)ss.push({pos:m.partOfSpeech||"",def:d.definition});})));
        if(ss.length)out={ok:true,def:ss[0].def,pos:ss[0].pos,src:"freedict",senses:ss};}}
    catch(e){}
  }
  if(!reached){DEFS_OFFLINE=true;return {offline:true};}
  DEFS_OFFLINE=false;
  if(ety){if(ety.text)out.etym=ety.text;if(ety.roots.length)out.roots=ety.roots;
    // Built from English parts (seigneur + -ial): follow the first part one step for its roots
    const b=ety.bases[0];
    if(!ety.roots.length&&b&&b.toLowerCase()!==w){
      try{const be=await wiktEtymology(b.toLowerCase());
        if(be.roots.length||be.text){out.via=b;if(be.text)out.viaEtym=be.text;if(be.roots.length)out.roots=be.roots;}}catch(e){}}}
  out.checked=Date.now();out.v=LOOK_V;
  return out;
}
const LOOK_FIELDS=["ok","def","pos","src","senses","etym","roots","via","viaEtym","formOf","lemma","spelled","spellings","spellOk","checked","v","picked"];
// Look up the first guess and the other spellings. Keep the first the dictionaries know (or, if none, the first guess).
// When more than one is known, they're listed (spellings) for the user to confirm in the word pane; a confirmed one (spellOk) is kept.
async function lookUpBest(word,old){const alts=VOCAB_ALTS[word.toLowerCase()]||[];
  const r=await lookUpWord(word);if(r.offline||!alts.length)return r;
  const found=r.ok?[{w:word,r}]:[];
  for(const alt of alts){const r2=await lookUpWord(alt);if(r2.offline)return r2;if(r2.ok)found.push({w:alt,r:r2});}
  if(!found.length)return r;
  const sure=old&&old.spellOk&&found.find(f=>f.w===(old.spelled||word)),best=sure||found[0];
  const out={...best.r};if(best.w!==word)out.spelled=best.w;
  if(found.length>1){out.spellings=found.map(f=>f.w);if(sure)out.spellOk=true;}
  return out;}
const spellToConfirm=e=>!!(e&&e.spellings&&e.spellings.length>1&&!e.spellOk);
// Put a look-up into an entry. User definitions and notes are never changed; a sense the user picked is kept.
function mergeLookup(old,found){old=old||{};
  if(!found||found.offline)return old;
  const e={};Object.keys(old).forEach(f=>{if(!LOOK_FIELDS.includes(f))e[f]=old[f];});
  LOOK_FIELDS.forEach(f=>{if(found[f]!==undefined)e[f]=found[f];});   // old looked-up fields are dropped
  if(old.picked&&e.ok&&(e.senses||[]).some(x=>x.def===old.def)){e.def=old.def;e.pos=old.pos;e.picked=true;}
  return e;
}
// a look-up with something still to find: none yet, nothing found last time, or one by an older version (no senses or origin)
const lookIncomplete=e=>!e||!e.ok||(e.v||0)<LOOK_V;
async function fetchDefinition(word,retry){
  const k=word.toLowerCase(),old=DEFS[k];
  if(old&&(old.checked||old.ok)&&!(retry&&lookIncomplete(old)))return old;   // without retry, older entries are completed when opened
  const r=await lookUpBest(word,old);
  if(!r.offline)DEFS[k]=mergeLookup(old,r);
  return DEFS[k];
}
// Fetch all missing definitions with light concurrency, then persist + re-render.
let vocabFetching=false;
// retry (the Look Up Missing Definitions button): also try again for words the dictionary didn't have last time,
// and redo look-ups made by an older version, so every word gets its senses and origin. Notes and a picked sense are kept.
async function fetchMissingDefs(words,retry){
  const need=[...new Set(words.map(w=>w.toLowerCase()))].filter(w=>{const e=DEFS[w];return !e||(e.ok===undefined&&!e.checked)||(retry&&lookIncomplete(e));});
  if(!need.length || vocabFetching)return;
  if(navigator.onLine===false){DEFS_OFFLINE=true;if(retry)toast(NEEDS_NET);return;}
  vocabFetching=true;DEFS_OFFLINE=false;
  const q=need.slice();
  const worker=async()=>{ while(q.length&&!DEFS_OFFLINE){const w=q.shift(); await fetchDefinition(w,retry);} };
  await Promise.all([worker(),worker(),worker()]);   // 3 at a time
  vocabFetching=false;
  if(DEFS_OFFLINE&&retry)toast(NEEDS_NET);
  else if(retry){const left=need.filter(w=>!DEFS[w]||!DEFS[w].ok).length;
    const both=need.filter(w=>spellToConfirm(DEFS[w])).length;
    toast([`Looked up ${need.length} word${need.length!==1?"s":""}`,left?`${left} not found in Wiktionary or the Free Dictionary API`:"",
      both?`${both} found under more than one spelling: open ${both>1?"them":"it"} to confirm`:""].filter(Boolean).join(" · "));}
  persist(); if(currentView==="vocab")renderVocab();
}
const posTag=p=>p?`<i class="vpos">${escapeHtml(p)}</i> `:"";
function defText(word){
  const e=DEFS[word.toLowerCase()];
  const note=e&&e.note?`<div class="vnote">${escapeHtml(e.note)}</div>`:"";
  const look=e&&e.ok?`<div class="vlook">${posTag(e.pos)}${escapeHtml(e.def)} <span class="vsrc">— ${escapeHtml(DICT_SRC[e.src]||"Free Dictionary API")}</span></div>`:"";
  const roots=e&&e.roots&&e.roots.length?`<div class="vroots">${e.roots.slice(0,3).map(r=>`${escapeHtml(r.lang)} <i>${escapeHtml(r.term)}</i>`).join(" · ")}</div>`:"";
  if(look)return look+roots+note;
  if(!e)return `<span class="muted">${DEFS_OFFLINE||navigator.onLine===false?"Not looked up yet · requires internet access":"Looking up…"}</span>`;
  return `<span class="muted">No definition yet</span>${roots}${note}`;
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
  if(q)items=items.filter(it=>it.word.toLowerCase().includes(q)||shownWord(it.word).toLowerCase().includes(q)||(it.title||"").toLowerCase().includes(q));
  const groups={}; items.forEach(it=>{(groups[it.key]=groups[it.key]||[]).push(it);});
  const keys=Object.keys(groups).sort((a,b)=>(groups[a][0].title||a).toLowerCase().localeCompare((groups[b][0].title||b).toLowerCase()));
  document.getElementById("vocabCount").textContent=
    `${items.length} word${items.length!==1?"s":""} · ${keys.length} title${keys.length!==1?"s":""}`;
  VOCAB_LIST=[];   // the words in the order shown, for ‹ › in the word pane
  document.getElementById("vocabGroups").innerHTML=keys.length?keys.map(k=>{
    const arr=groups[k].slice().sort((a,b)=>a.word.toLowerCase().localeCompare(b.word.toLowerCase()));
    return `<div class="card" style="margin-bottom:12px">
      <h3 style="text-transform:none;color:var(--ink)">${escapeHtml(arr[0].title||k)}<span class="cardsub">${arr.length} word${arr.length!==1?"s":""}</span></h3>
      <div class="vocab-list">${arr.map(it=>{VOCAB_LIST.push(it.word);return `<div class="vocab-item" role="button" tabindex="0" data-word="${escapeHtml(it.word)}" title="Select to see where it came from and edit its definition and notes"><span class="vword">${escapeHtml(shownWord(it.word))}${spellToConfirm(DEFS[it.word.toLowerCase()])?` <span class="muted vspell">· confirm spelling</span>`:""}</span><span class="vdef">${defText(it.word)}</span></div>`;}).join("")}</div></div>`;
  }).join(""):(all.length?`<div class="empty">No words match.</div>`
    :`<div class="empty">No vocabulary yet. Single-word Kindle highlights appear here.</div>`);
  // auto-fetch any missing definitions for what's shown
  fetchMissingDefs(items.map(it=>it.word));
}
/* ----- Word pane: where a word came from, the user definition, looked-up senses, origin and notes ----- */
let VOCAB_LIST=[],WORD=null;   // WORD: {word, look: looked-up fields shown (saved on Save), changed: look/pick not saved yet}
const $w=id=>document.getElementById(id);
function lookOf(e){const o={};LOOK_FIELDS.forEach(f=>{if(e&&e[f]!==undefined)o[f]=e[f];});return o;}
function openWord(word){
  const k=word.toLowerCase(),e=DEFS[k]||{};
  WORD={word,look:lookOf(e),changed:false};
  const uses=vocabItems().filter(it=>it.word.toLowerCase()===k);
  const hls=HL.filter(h=>isVocabText(h.text)&&vocabWord(h.text).toLowerCase()===k);
  $w("wordTitle").textContent=shownWord(word);
  $w("wordSub").textContent=e.pos||"";
  $w("wordNote").value=e.note||"";
  renderWordLook();
  $w("wordFromN").textContent=uses.length>1?`${uses.length} titles`:"";
  $w("wordFrom").innerHTML=uses.map(it=>{const bk=bookForHighlightKey(it.key);
    const h=hls.find(x=>(x.key||normTitle(x.title))===it.key),when=h&&h.added?fmtDate(h.added):"";
    return `<div class="wordsrc">${bk?`<button type="button" class="plink" data-wordbook="${encodeURIComponent(it.key)}" title="Open the book profile">${escapeHtml(it.title)}</button>`:`<b>${escapeHtml(it.title)}</b>`}`+
      `<span class="muted">${escapeHtml([it.author,when?"highlighted "+when:""].filter(Boolean).join(" · "))}</span></div>`;}).join("")||`<span class="muted">No title found.</span>`;
  const i=VOCAB_LIST.findIndex(w=>w.toLowerCase()===k),n=VOCAB_LIST.length;
  $w("wordNav").hidden=i<0||n<2;
  $w("wordPos").textContent=i>=0?`${i+1} of ${n}`:"";
  $w("wordPrev").disabled=i<=0;$w("wordNext").disabled=i<0||i>=n-1;
  $w("wordOverlay").classList.add("open");
  document.querySelector("#wordOverlay .body").scrollTop=0;
  if(!e.checked||(e.v||0)<LOOK_V)lookUpWordInPane(true);   // senses and origin weren't looked for yet (or by an older version)
}
// The Dictionary and Origin sections, from WORD.look. state: "busy" | "offline" | undefined
function renderWordLook(state){if(!WORD)return;const L=WORD.look,senses=L.senses||(L.ok?[{pos:L.pos,def:L.def}]:[]);
  const sp=state!=="busy"&&L.spellings&&L.spellings.length>1?L.spellings:null,cur=L.spelled||WORD.word;
  $w("wordSpell").hidden=!sp;
  $w("wordSpellHint").textContent=L.spellOk?"Spelling confirmed.":"Found under more than one spelling. Select the one meant.";
  $w("wordSpellPick").innerHTML=sp?sp.map(w=>`<button type="button" class="wspell${w===cur?" on":""}" data-spell="${escapeHtml(w)}">${escapeHtml(w)}</button>`).join(""):"";
  $w("wordTitle").textContent=cur;
  $w("wordDictSrc").textContent=L.ok?`· ${DICT_SRC[L.src]||"Free Dictionary API"}${WORD.changed?" (not saved yet)":""}`:"";
  $w("wordSenses").innerHTML=state==="busy"?`<span class="muted">Looking up…</span>`:
    state==="offline"&&!L.ok?`<span class="muted">${NEEDS_NET}</span>`:
    senses.length?senses.map((x,i)=>`<button type="button" class="wsense${x.def===L.def?" on":""}" data-sense="${i}"${senses.length>1?` title="Select to show this sense in the word list"`:""}>${posTag(x.pos)}${escapeHtml(x.def)}</button>`).join(""):
    `<span class="muted">${L.checked?"No entry in Wiktionary or the Free Dictionary API.":"Not looked up yet."}</span>`;
  $w("wordSensesHint").hidden=state==="busy"||senses.length<2;
  $w("wordFormOf").hidden=state==="busy"||!L.formOf;
  $w("wordFormOf").innerHTML=L.formOf?`<i>${escapeHtml(L.spelled||WORD.word)}</i>: ${escapeHtml(L.formOf.replace(/\.+$/,""))}. The senses and origin below are for <i>${escapeHtml(L.lemma||"")}</i>.`:"";
  const roots=L.roots||[],text=[L.etym,L.via&&L.viaEtym?`${L.via}: ${L.viaEtym}`:""].filter(Boolean).join(" ");
  $w("wordOrigin").hidden=state==="busy"||!(roots.length||text||L.checked);
  $w("wordOriginNone").hidden=!!(roots.length||text);
  $w("wordRoots").innerHTML=(L.via&&roots.length?`<span class="muted">Through <i>${escapeHtml(L.via)}</i>:</span> `:"")+
    roots.map(r=>`<span class="rootchip"><span class="muted">${escapeHtml(r.lang)}</span> <b>${escapeHtml(r.term)}</b>`+
      `${r.tr&&r.tr!==r.term?` <span class="muted">(${escapeHtml(r.tr)})</span>`:""}${r.gloss?` <span class="rgloss">“${escapeHtml(r.gloss)}”</span>`:""}</span>`).join("");
  $w("wordEtym").textContent=text;
  $w("wordCredit").textContent=L.ok||roots.length||text?"Source: "+(DICT_CREDIT[L.src]||DICT_CREDIT.wiktionary):"";
  if(state==="offline"&&L.ok)$w("wordCredit").textContent+=" · "+NEEDS_NET.replace("Looking up definitions","Looking up again");
}
// Choose among the spellings the dictionaries know: looks the chosen one up and keeps it as confirmed (saved on Save).
async function pickSpelling(w){if(!WORD)return;const L=WORD.look,word=WORD.word;if(!(L.spellings||[]).includes(w))return;
  if(w===(L.spelled||word)&&L.spellOk)return;
  renderWordLook("busy");const r=await lookUpWord(w);
  if(!WORD||WORD.word!==word)return;
  if(r.offline||!r.ok){renderWordLook(r.offline?"offline":undefined);toast(r.offline?NEEDS_NET:`No entry for “${w}”`);return;}
  const out={...r,spellings:L.spellings,spellOk:true};if(w!==word)out.spelled=w;
  WORD.look=lookOf(mergeLookup({},out));WORD.changed=true;
  $w("wordSub").textContent=WORD.look.pos||"";renderWordLook();}
function pickSense(i){if(!WORD)return;const x=(WORD.look.senses||[])[i];if(!x||x.def===WORD.look.def)return;
  WORD.look={...WORD.look,def:x.def,pos:x.pos,picked:true};WORD.changed=true;renderWordLook();}
function wordDirty(){if(!WORD)return false;const e=DEFS[WORD.word.toLowerCase()]||{};
  return WORD.changed||$w("wordNote").value.trim()!==(e.note||"");}
function saveWord(quiet){if(!WORD)return;
  const word=WORD.word,k=word.toLowerCase(),old=DEFS[k]||{};
  if(!wordDirty()){closeWord();return;}
  const note=$w("wordNote").value.trim();
  const e={...WORD.look};if(note)e.note=note;
  DEFS[k]=e;persist();closeWord();renderVocab();if(!quiet)toast(`Saved “${word}”`);
}
function closeWord(){WORD=null;$w("wordOverlay").classList.remove("open");}
function stepWord(d){if(!WORD)return;const i=VOCAB_LIST.findIndex(w=>w.toLowerCase()===WORD.word.toLowerCase());const w=VOCAB_LIST[i+d];if(!w)return;
  if(wordDirty())saveWord(true);openWord(w);}
// auto: opened a word whose senses and origin weren't looked for yet; the look-up is saved right away
// (it only fills looked-up fields). From the Look Up button it waits for Save.
async function lookUpWordInPane(auto){if(!WORD)return;const btn=$w("wordLookup"),word=WORD.word,k=word.toLowerCase();
  btn.disabled=true;renderWordLook("busy");
  const r=await lookUpBest(word,WORD.look);
  btn.disabled=false;
  if(!WORD||WORD.word!==word)return;
  if(r.offline){renderWordLook("offline");if(auto!==true)toast(NEEDS_NET);return;}
  const merged=mergeLookup({...WORD.look},r);
  WORD.look=lookOf(merged);
  if(auto===true&&!WORD.changed){DEFS[k]=mergeLookup(DEFS[k],r);persist();if(currentView==="vocab")renderVocab();}
  else{WORD.changed=true;if(!r.ok)toast(`No entry for “${word}” in Wiktionary or the Free Dictionary API`);}
  $w("wordSub").textContent=WORD.look.pos||"";
  renderWordLook();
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

