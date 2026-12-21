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
  return `<button class="hl-fav${on?" on":""}" data-fav="${escapeHtml(String(h.id))}" aria-pressed="${on}" title="${on?"Favorite · select to remove":"Add to favorites"}" aria-label="${on?"Remove from favorites":"Add to favorites"}">${on?"★":"☆"}</button>`;}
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
    dedupeStatus(`Found ${dedupePlan.length} duplicate highlight${dedupePlan.length!==1?"s":""} in ${books} title${books!==1?"s":""}. Select the button again to remove them. A backup is saved first.`);
    clearTimeout(dedupeTimer); dedupeTimer=setTimeout(()=>{dedupeArmed=false;dedupePlan=null;btn.textContent="Remove duplicates";dedupeStatus("",false);},10000);
    return;
  }
  clearTimeout(dedupeTimer); dedupeArmed=false;
  const remove=dedupePlan||[]; dedupePlan=null;
  if(!remove.length){btn.textContent="Remove duplicates";return;}
  btn.disabled=true; btn.textContent="Cleaning up…"; dedupeStatus("Saving a backup, then removing duplicates…");
  setTimeout(async()=>{                               // yield so the "Cleaning up…" state paints first
    await archiveCurrent();                            // back up the pre-cleanup library BEFORE changing it
    const removeSet=new Set(remove);
    HL=HL.filter(h=>!removeSet.has(h));
    const keptSigs=new Set(HL.map(hlSig)); const supp=new Set(SUPPRESSED);
    remove.forEach(h=>{const s=hlSig(h); if(!keptSigs.has(s)&&!supp.has(s)){SUPPRESSED.push(s);supp.add(s);}});  // don't suppress a sig still in use
    HL_UPDATED=new Date().toISOString(); touchData(); persist();
    btn.disabled=false; btn.textContent="Remove duplicates";
    renderHighlightsView();
    dedupeStatus(`Removed ${remove.length} duplicate${remove.length!==1?"s":""}. A backup is in the archive folder.`);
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
// Stricter than hlSamePassage, because nothing reviews an import: one text contains the other, or the
// Kindle locations truly overlap (not just sit nearby) and the two share a long run of words.
function hlRepeatOnImport(a,b){
  if(a.type!=="highlight"||b.type!=="highlight")return false;
  const A=normHlText(a.text), B=normHlText(b.text); if(!A||!B)return false;
  if(A.includes(B)||B.includes(A))return true;
  const la=parseLocRange(a.location), lb=parseLocRange(b.location);
  if(!(la&&lb&&la[0]<=lb[1]&&lb[0]<=la[1]))return false;
  const aw=A.split(" "), bw=B.split(" "); let best=0;
  for(let i=0;i<aw.length;i++)for(let j=0;j<bw.length;j++){let k=0;
    while(i+k<aw.length&&j+k<bw.length&&aw[i+k]===bw[j+k])k++; if(k>best)best=k;}
  return best>=Math.max(6, Math.floor(Math.min(aw.length,bw.length)*0.6));
}
// dedupe: with Smart de-duplication on, a repeated passage is skipped when it's no longer than the one
// already saved, and replaces it (same highlight, same ★) when it's longer. The caller backs up first.
function mergeKindleHighlights(parsed,dedupe){
  const titles={}; BOOKS.forEach(b=>{titles[normTitle(b.title)]=b.title;});
  const sigs=new Set(HL.map(hlSig)); const supp=new Set(SUPPRESSED); let added=0,matched=0,skipped=0,lengthened=0;
  parsed.forEach(p=>{
    const t0=ALIASES[normTitle(p.title)]||p.title, key=normTitle(t0);   // Kindle's title → the library's
    const h={id:genId(),key,title:titles[key]||t0,author:p.author||"",
      type:p.type,text:p.text,page:p.page,location:p.location,added:p.added,source:"kindle"};
    const s=hlSig(h); if(sigs.has(s)||supp.has(s))return;   // skip existing and previously-removed duplicates
    if(dedupe){
      const m=HL.find(x=>x.key===key&&hlRepeatOnImport(x,h));
      if(m){
        if((h.text||"").length<=(m.text||"").length){skipped++;return;}
        const old=hlSig(m);                                       // the longer version takes the shorter one's place
        m.text=h.text; m.location=h.location; m.page=h.page;
        if(!SUPPRESSED.includes(old)&&!HL.some(x=>x!==m&&hlSig(x)===old)){SUPPRESSED.push(old);supp.add(old);}
        sigs.add(hlSig(m)); lengthened++; return;
      }
    }
    if(titles[key])matched++;
    sigs.add(s); HL.push(h); added++;
  });
  // re-apply ★ to any (re)imported highlight that matches an archived favorite
  const favSigs=new Set(FAV.map(f=>f.sig)); HL.forEach(h=>{if(favSigs.has(hlSig(h)))h.fav=true;});
  if(added||lengthened){HL_UPDATED=new Date().toISOString();touchData();persist();}
  return {added,matched,skipped,lengthened,total:parsed.length};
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
async function ingestClippings(text){
  if(!featureOn("highlights"))return;      // Kindle import is part of Highlights
  const parsed=parseClippings(text);
  if(!parsed.length){toast("No Kindle highlights found in that file");return;}
  archiveClippings(text);                 // stash a raw copy first, as a safety net
  const dedupe=featureOn("dedupe");
  if(dedupe)await archiveCurrent();       // de-duplication may replace saved highlights: back up first
  const r=mergeKindleHighlights(parsed,dedupe); render();
  const pl=n=>n!==1?"s":"";
  const extra=[r.skipped?`${r.skipped} repeated passage${pl(r.skipped)} skipped`:"",
               r.lengthened?`${r.lengthened} replaced by a longer version`:""].filter(Boolean).join(", ");
  const msg=(r.added?`Imported ${r.added} new highlight${pl(r.added)}`:"No new highlights")+(extra?` (${extra})`:"");
  if((r.added||r.lengthened) && !isNative && !fileHandle)toast(msg+". Use Export to save them to the library file.");
  else toast(msg);
}
// Pick My Clippings.txt via a normal file input — works in every browser (incl. Firefox/Safari).
function importKindle(){if(featureOn("highlights"))document.getElementById("kindleInput").click();}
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

