/* ============ READING LIST (queue of books to read next) ============
   Books you plan to read. They're kept in library.json (`queue`) but are not part of the library:
   no stats, charts or counts include them. "Start reading" moves one into the library as a new
   reading started today, so it shows in Currently Reading. Items are added and edited with the same
   form as books, minus the reading fields (dates, status). */
let QUEUE_FORM=null;   // null, or {item} while the book form is adding/editing a reading-list item
const QUEUE_KEYS=["title","subtitle","authorFirst","authorLast","genre","subgenre","gender","country","region","pages","published","notes"];
function todayStr(){const d=new Date(),p=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
function queueId(){return "q"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);}

function openQueueForm(item){
  openModal(null);
  QUEUE_FORM={item:item||null};
  document.getElementById("editModal").classList.add("queue-form");
  document.getElementById("modalTitle").textContent=item?"Edit reading list book":"Add to reading list";
  document.getElementById("saveBtn").textContent=item?"Save":"Add to list";
  document.getElementById("deleteBtn").style.display=item?"inline-flex":"none";
  document.getElementById("deleteBtn").textContent="Remove";
  document.getElementById("hlSection").style.display="none";
  if(item){writeForm(item,false);document.getElementById("afAuthor").value=[item.authorFirst,item.authorLast].filter(Boolean).join(" ");updateEst();}
  document.getElementById("fStart").value="";
}
function closeQueueForm(){
  if(!QUEUE_FORM)return;
  QUEUE_FORM=null;
  document.getElementById("editModal").classList.remove("queue-form");
  document.getElementById("saveBtn").textContent="Save book";
  document.getElementById("deleteBtn").textContent="Delete";
}
function saveQueueItem(){
  const rec=readForm();
  if(!rec.title){toast("Please enter a title");return;}
  const it=QUEUE_FORM.item||{id:queueId(),added:todayStr()};
  QUEUE_KEYS.forEach(k=>{it[k]=rec[k]??null;});
  const isNew=!QUEUE_FORM.item; if(isNew)QUEUE.push(it);
  touchData();persist();closeModal();render();
  fillPublished(it);
  toast(isNew?"Added to your reading list":"Saved");
}
function removeQueueItem(){
  const it=QUEUE_FORM&&QUEUE_FORM.item; if(!it)return;
  const btn=document.getElementById("deleteBtn");
  if(!delArmed){delArmed=true;btn.textContent="Click again to remove";
    clearTimeout(delTimer);delTimer=setTimeout(()=>{resetDelete();btn.textContent="Remove";},4000);return;}
  resetDelete();
  QUEUE=QUEUE.filter(x=>x!==it);touchData();persist();closeModal();render();toast("Removed from your reading list");
}
// Move a queued book into the library as a reading started today.
function startFromQueue(id){
  const it=QUEUE.find(x=>x.id===id); if(!it)return;
  const rec={id:nextId(),year:new Date().getFullYear(),dateStarted:todayStr(),dateFinished:null,completed:false,
    abandoned:false,days:null,wordsActual:null};
  QUEUE_KEYS.forEach(k=>{if(k!=="notes")rec[k]=it[k]??null;});
  if(it.notes)addNote(rec,it.notes);   // its reading-list note becomes the book's first note
  rec.perennial=BOOKS.some(b=>bookKey(b)===bookKey(rec)&&b.perennial);   // perennial belongs to the book
  BOOKS.push(rec); QUEUE=QUEUE.filter(x=>x!==it);
  touchData();persist();render();
  toast(`Started “${rec.title}”. It’s in Currently Reading`);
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
  document.getElementById("queueCount").textContent=n?`${n} book${n!==1?"s":""}`:"";
  if(!n){host.innerHTML=`<div class="queue-empty">Nothing here yet. Add the books you want to read next. When you start one, it moves to Currently Reading.</div>`;return;}
  const author=b=>escapeHtml([b.authorFirst,b.authorLast].filter(Boolean).join(" "));
  host.innerHTML=`<div class="tablewrap"><table class="queue-table"><thead><tr><th class="qnum">#</th><th data-lock data-colanchor>Title</th><th>Author</th><th class="qhide">Genre</th>`+
    `<th class="qhide">Gender</th><th class="qhide">Country</th><th class="qhide">Region</th>`+
    `<th class="num qhide">Pages</th><th class="num qhide">Published</th><th class="qnotes">Notes</th><th class="qwide">Added</th><th></th></tr></thead><tbody>`+
    QUEUE.map((b,i)=>{const before=BOOKS.filter(x=>bookKey(x)===bookKey(b)).length;
      return `<tr data-qrow="${b.id}" class="clickable" title="Click to edit">`+
      `<td class="qnum">${i+1}</td>`+
      `<td class="title">${escapeHtml(b.title)}${b.subtitle?`<div class="muted qsub">${escapeHtml(b.subtitle)}</div>`:""}`+
        `${before?`<span class="tag qreread" title="You've read this before">Read ${before}×</span>`:""}</td>`+
      `<td class="qauth">${author(b)}</td><td class="qhide">${b.subgenre||b.genre?`<span class="tag">${escapeHtml(b.subgenre||b.genre)}</span>`:""}</td>`+
      `<td class="qhide">${escapeHtml(personGender(b.gender))}</td><td class="qhide">${escapeHtml(b.country||"")}</td><td class="qhide">${escapeHtml(b.region||"")}</td>`+
      `<td class="num qhide">${b.pages?fmt(b.pages):""}</td><td class="num qhide">${b.published?pubLabel(b.published):""}</td>`+
      `<td class="qnotes">${queueNotes(b.notes)}</td><td class="qwide qdate muted">${b.added?fmtDate(b.added):""}</td>`+
      `<td class="qact"><button class="btn" data-qmove="-1" title="Move up" aria-label="Move up"${i?"":" disabled"}>↑</button>`+
        `<button class="btn" data-qmove="1" title="Move down" aria-label="Move down"${i<n-1?"":" disabled"}>↓</button>`+
        `<button class="btn primary" data-qstart title="Start reading: moves it to Currently Reading">▶ Start</button></td></tr>`;}).join("")+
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
  const url=a.getAttribute("href"),done=()=>toast("Link copied. Paste it in your browser");
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(url).then(done,()=>toast(url));else toast(url);
});
