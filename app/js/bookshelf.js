/* ============ RENDER ============ */
const COLUMNS=[
  {k:"title",label:"Title",cls:"title",get:b=>b.title||"",
    render:b=>escapeHtml(b.title||"")},
  {k:"author",label:"Author",cls:"author",get:b=>authorLine(b),
    render:b=>{const s=escapeHtml(authorLine(b));return multiAuthor(b)?`<span title="${escapeHtml(authorLine(b,true))}">${s}</span>`:s;}},
  {k:"year",label:"Year",cls:"num hide-m",get:b=>yearOf(b)},
  {k:"genre",label:"Genre",render:b=>catTag(b.genre)},
  {k:"subgenre",label:"Subgenre",get:b=>b.subgenre||"",render:b=>catTag(b.subgenre)},
  {k:"gender",label:"Author gender",cls:"hide-m",get:b=>valsOf(b,"gender").join(", "),render:b=>escapeHtml(valsOf(b,"gender").map(personGender).join(" · "))},
  {k:"country",label:"Country of origin",cls:"hide-m",get:b=>valsOf(b,"country").join(", "),render:b=>escapeHtml(valsOf(b,"country").join(" · "))},
  {k:"region",label:"Region of origin",cls:"hide-m",get:b=>valsOf(b,"region").join(", "),render:b=>escapeHtml(valsOf(b,"region").join(" · "))},
  {k:"tags",label:"Tags",cls:"hide-m",get:b=>bookTags(b).join(", ").toLowerCase(),
    render:b=>bookTags(b).map(t=>`<span class="tag">${escapeHtml(t)}</span>`).join(" ")},
  {k:"lang",label:"Original language",cls:"hide-m",get:b=>b.lang||""},
  {k:"published",label:"Published",cls:"num hide-m",get:b=>b.published||0,render:b=>b.published?pubLabel(b.published):""},
  {k:"pages",label:"Pages",cls:"num"},
  {k:"words",label:"Word count",cls:"num",get:b=>wordsOf(b),
    render:b=>wordsOf(b)?fmt(wordsOf(b)):""},
  {k:"days",label:"Days",cls:"num",get:b=>daysOf(b)||0,
    render:b=>{const d=daysOf(b);return d!=null?d:'<span class="muted">—</span>';}},
  {k:"times",label:"Times read",cls:"num",get:b=>timesRead(b),
    render:b=>{const n=timesRead(b);return n>1?`<strong>${n}</strong>`:'<span class="muted">1</span>';}},
  {k:"highlights",label:"Highlights",cls:"num hide-m",get:b=>countHighlights(b),
    render:b=>{const n=countHighlights(b);return n?n:'<span class="muted">0</span>';}},
  {k:"status",label:"Status",get:b=>b.abandoned?0:(b.completed!==false&&b.dateFinished?2:1),
    render:b=>b.abandoned?`<span class="muted">Abandoned</span>`:(b.completed!==false&&b.dateFinished?`<span class="pill-done">✓ ${b.dateFinished}</span>`:`<span class="pill-read">Reading</span>`)}
];
// Columns for features that are off (highlights, tags) are left out.
// A genre or subgenre as a tag in its category color.
function catTag(name){if(!name)return "";const col=catColor(name);
  return `<span class="tag" style="background:${hexToRgba(col,0.2)};color:color-mix(in srgb, ${col} 62%, var(--ink))">${escapeHtml(name)}</span>`;}
function libColumns(){return COLUMNS.filter(c=>!(c.k==="highlights"&&!featureOn("highlights"))&&!(c.k==="tags"&&!featureOn("tags")));}
function val(b,c){return c.get?c.get(b):(b[c.k]??"");}

function render(){
  updateBrand();
  document.getElementById("yearsub").textContent =
    BOOKS.length?`${BOOKS.length} book${BOOKS.length===1?"":"s"}`:"";
  // count occurrences of each title (needed by several views for "Times read")
  TITLE_COUNTS={};
  BOOKS.forEach(b=>{const t=normTitle(b.title);if(t)TITLE_COUNTS[t]=(TITLE_COUNTS[t]||0)+1;});
  // view toggle
  if(!pageOn(currentView))applyFeatures();   // its tab was turned off: back to the Library
  const v=currentView, isList=(v==="library"||v==="reading");
  document.getElementById("dashboard").style.display=v==="dashboard"?"block":"none";
  document.getElementById("model").style.display=v==="model"?"block":"none";
  document.getElementById("highlights").style.display=v==="highlights"?"block":"none";
  document.getElementById("vocab").style.display=v==="vocab"?"block":"none";
  document.getElementById("perennialShelf").style.display=v==="perennial"?"block":"none";
  document.getElementById("queue").style.display=v==="queue"?"block":"none";
  document.querySelector("main > .toolbar").style.display=isList?"flex":"none";
  document.getElementById("tablewrap").style.display=isList?"block":"none";
  document.getElementById("stats").style.display=(v==="library"&&featureOn("stats"))?"block":"none";   // ribbons only on Library
  if(v==="dashboard"||v==="model"){useBoard(v);renderDashboard();return;}
  if(v==="highlights"){renderHighlightsView();return;}
  if(v==="vocab"){renderVocab();return;}
  if(v==="perennial"){renderPerennialShelf();return;}
  if(v==="queue"){renderQueue();return;}
  // filters population
  const yrs=[...new Set(BOOKS.map(yearOf).filter(Boolean))].sort((a,b)=>b-a);
  fillSelect("fYear",yrs,"All years");
  fillSelect("fRegion",catList("region").filter(r=>BOOKS.some(b=>hasVal(b,"region",r))),"All regions");
  fillSelect("fGenre",catList("genre").filter(g=>BOOKS.some(b=>b.genre===g)),"All genres");
  // header
  const hr=document.getElementById("headrow");hr.innerHTML="";
  libColumns().forEach(c=>{const th=document.createElement("th");th.className=(c.cls||"").replace("title","").trim();
    th.innerHTML=c.label+(sortKey===c.k?` <span class="ar">${sortDir>0?"▲":"▼"}</span>`:"");
    th.onclick=()=>{if(sortKey===c.k)sortDir*=-1;else{sortKey=c.k;sortDir=1;}render();};hr.appendChild(th);});

  HL_IDX=buildHlIndex();
  try{renderRows(v);}finally{HL_IDX=null;}
}
function renderRows(v){
  let list=applyFilters(BOOKS);
  if(sortKey==="id")list.sort((a,b)=>((a.id||0)-(b.id||0))*sortDir);
  else{   // work out each book's sort value once, not on every comparison
    const c=COLUMNS.find(x=>x.k===sortKey)||COLUMNS[0],key=new Map();
    list.forEach(b=>{let x=val(b,c);if(typeof x==="string")x=x.toLowerCase();key.set(b,x);});
    list.sort((a,b)=>{const x=key.get(a),y=key.get(b);return (x>y?1:x<y?-1:0)*sortDir;});}

  // summary: Current year + All years rows (always full library, not filtered)
  if(v==="library")document.getElementById("stats").innerHTML=ribbonsHtml();  // ribbons on Library only

  const tb=document.getElementById("rows");tb.innerHTML="";
  list.forEach(b=>{const tr=document.createElement("tr");tr.onclick=()=>openProfile(b,list);
    if(b.perennial)tr.classList.add("perennial-row");
    libColumns().forEach(c=>{const td=document.createElement("td");
      if(c.cls)td.className=c.cls;
      td.innerHTML=c.render?c.render(b):escapeHtml(String(val(b,c)??""));tr.appendChild(td);});
    tb.appendChild(tr);});
  document.getElementById("empty").style.display=list.length?"none":"block";
  document.getElementById("count").textContent=`${list.length} of ${BOOKS.length} Titles`;
  colToggle(document.querySelector("#tablewrap table"),v);
}
// Gender is stored as the chart's group name ("Women"); a single book's author reads better as "Woman".
function personGender(g){return {Men:"Man",Women:"Woman"}[g]||g||"";}
/* ---- Authors ----
   A title's authors are in b.authors ([{first,last,gender,country,region,role}]) when it has more than one
   author or an editor. The flat fields (authorFirst, authorLast, gender, country, region) always hold the
   first author, so single-author titles are stored exactly as before and older tools still read them.
   Gender, country of origin and region describe a person, so each author has their own. */
const AUTHOR_FLAT={first:"authorFirst",last:"authorLast",gender:"gender",country:"country",region:"region"};
function authorsOf(b){
  if(b&&Array.isArray(b.authors)&&b.authors.length)return b.authors;
  const a={};Object.entries(AUTHOR_FLAT).forEach(([k,f])=>{a[k]=(b&&b[f])||"";});return [a];}
// distinct values of one author detail across a title's authors (a title counts once in each)
function valsOf(b,k){return [...new Set(authorsOf(b).map(a=>a&&a[k]).filter(Boolean))];}
function hasVal(b,k,v){return valsOf(b,k).includes(v);}
function personName(a){return [a&&a.first,a&&a.last].filter(Boolean).join(" ");}
// Store a list of authors on a record: the first one in the flat fields, the list only when needed.
function setAuthors(b,list){
  list=(list||[]).map(a=>{const o={};["first","last","gender","country","region"].forEach(k=>{const v=String(a&&a[k]||"").trim();if(v)o[k]=v;});
    if(a&&a.role==="editor")o.role="editor";return o;}).filter((a,i)=>i===0||a.first||a.last);
  if(!list.length)list=[{}];
  Object.entries(AUTHOR_FLAT).forEach(([k,f])=>{b[f]=list[0][k]||null;});
  if(list.length>1||list.some(a=>a.role))b.authors=list;else delete b.authors;}
// After the flat fields change on their own (profile edit), carry them into the first author.
function syncFirstAuthor(b){if(!Array.isArray(b.authors)||!b.authors.length)return;
  Object.entries(AUTHOR_FLAT).forEach(([k,f])=>{if(b[f])b.authors[0][k]=b[f];else delete b.authors[0][k];});}
// "Sam Harris & Maajid Nawaz", "Keith Bradley et al." (full: every name), with (ed.)/(eds.) for editors.
function authorLine(b,full){
  const as=authorsOf(b).filter(a=>a.first||a.last);if(!as.length)return "";
  const n=as.map(personName);
  let s=n.length===1?n[0]:n.length===2?n.join(" & "):full?n.slice(0,-1).join(", ")+" & "+n[n.length-1]:n[0]+" et al.";
  if(as.every(a=>a.role==="editor"))s+=as.length>1?" (eds.)":" (ed.)";
  return s;}
function multiAuthor(b){return authorsOf(b).filter(a=>a.first||a.last).length>1;}
const ORIGIN_NOTE={region:"Titles with authors from more than one region count once in each.",
  gender:"Titles with authors of more than one gender count once in each."};
function stat(k,v,sub){return `<div class="stat"><div class="k">${k}</div><div class="v">${v}${sub?` <small>${sub}</small>`:""}</div></div>`;}
function statRow(label,scope,st){
  return `<div class="statrow">
    <div class="statrow-head">${label}<span>${scope}</span></div>
    <div class="stats">
      ${stat("Books finished",fmt(st.books))}
      ${stat("Words read",fmtK(st.words))}
      ${stat("Pages",fmt(st.pages))}
      ${stat("Pages / day",st.pagesPerDay!=null?st.pagesPerDay.toFixed(1):"—")}
      ${stat("Fiction / Nonfiction",st.fiction+" / "+st.nonfiction)}
    </div></div>`;
}
function fillSelect(id,vals,all){const s=document.getElementById(id);const cur=s.value;
  s.innerHTML=`<option value="">${all}</option>`+vals.map(v=>`<option>${escapeHtml(String(v))}</option>`).join("");s.value=cur;}
function applyFilters(arr){
  const q=document.getElementById("search").value.trim().toLowerCase();
  const y=document.getElementById("fYear").value,g=document.getElementById("fGenre").value,r=document.getElementById("fRegion").value;
  const tagOnly=q.startsWith("#")?q.slice(1).trim():null, words=tagOnly==null?q.split(/\s+/).filter(Boolean):[];
  const tagsOf=new Map();   // book → its tags (shared by all readings), worked out once per search
  const useTags=featureOn("tags"),useNotes=featureOn("notes");
  const tags=b=>{if(!useTags)return [];const k=bookKey(b);if(!tagsOf.has(k))tagsOf.set(k,bookTags(b).map(t=>t.toLowerCase()));return tagsOf.get(k);};
  return arr.filter(b=>{
    if(currentView==="reading" && ((b.completed!==false && b.dateFinished) || b.abandoned))return false;
    if(tagOnly!=null){if(tagOnly&&!tags(b).includes(tagOnly))return false;}
    else if(words.length){const hay=[b.title,b.subtitle,...authorsOf(b).flatMap(a=>[a.first,a.last,a.country,a.region]),b.genre,b.subgenre,b.lang,b.published,yearOf(b),...(useNotes?notesFor(b).map(n=>n.text):[]),...tags(b)]
        .filter(x=>x!=null&&x!=="").join(" ").normalize("NFC").toLowerCase();
      if(!words.every(w=>hay.includes(w.normalize("NFC"))))return false;}
    if(y&&String(yearOf(b))!==y)return false;
    if(g&&b.genre!==g)return false;
    if(r&&!hasVal(b,"region",r))return false;
    return true;});
}
function escapeHtml(s){return s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}

