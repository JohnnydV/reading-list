/* ============ DASHBOARD TILES ============ */
// The dashboard is a grid of tiles: {id,w,h,type,opts}. w = columns (1–4), h = rows of TILE_ROW px (2–8).
// A tile's size and place are independent of what it shows: `type` picks the content (null = empty tile)
// and can be swapped without moving the tile. Saved in library.json (`dashboard`, v2) so the layout syncs
// between devices and is backed up with your data.
let DASH=null, DASH_EDIT=false, DASH_SEL=null;
// Two tile boards share this code and the same on-screen grid: the Dashboard and the Model tab.
// DASH is the root of the board on screen; the other board's root waits in BOARD_STORE.
let BOARD="dashboard";
const BOARD_INFO={dashboard:{name:"Dashboard",pageKey:"rlDashPage",where:"the Dashboard",group:"reading"},
  model:{name:"Model",pageKey:"rlModelPage",where:"the Model tab",group:"model"}};
const BOARD_STORE={dashboard:null,model:null};
function boardRoot(n){return n===BOARD?DASH:BOARD_STORE[n];}
function setBoardRoot(n,v){if(n===BOARD){DASH=v;DASH_CHECKED=null;}else BOARD_STORE[n]=v;}
function useBoard(n){if(n===BOARD||!BOARD_INFO[n])return;
  BOARD_STORE[BOARD]=DASH;DASH=BOARD_STORE[n];BOARD_STORE[n]=null;BOARD=n;DASH_CHECKED=null;DASH_EDIT=false;DASH_SEL=null;}
function isBoardView(){return currentView==="dashboard"||currentView==="model";}
let DASH_ZOOM=localStorage.getItem("rlDashZoom")||"overview";   // while editing: "overview" (zoomed-out map) or "full"
function dashOverview(){return DASH_EDIT&&DASH_ZOOM==="overview";}
const TILE_ROW=120, TILE_GAP=14, TILE_MIN_H=1, TILE_MAX_H=8;
const TILE_PRESETS=[["ribbon","Ribbon",4,1],["s","Small",1,2],["wide","Wide",2,2],["m","Medium",2,3],["l","Large",2,4],["full","Full width",4,3],["fullTall","Full width, tall",4,4]];
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const METRIC_OPT={k:"metric",label:"Measure",choices:[["books","Books"],["pages","Pages"],["words","Words (est.)"]]};
const METRIC_NAME={books:"Books",pages:"Pages",words:"Words"};
function metricVal(o){return b=>o.metric==="pages"?(b.pages||0):o.metric==="words"?wordsOf(b):1;}
function fillCanvas(el){el.innerHTML=`<div class="cfill"><canvas></canvas></div>`;return el.querySelector("canvas");}
const COLOR_OPT={k:"color",label:"Color",color:true};
function tileColor(o){return o&&o.color?resolveCatValue(o.color):"";}
// colorKey: single-color charts get a Color option that replaces that theme color; the rest are colored by category
// Per-year charts and the year table can also group books by when they were published.
const YEAR_BY_OPT={k:"by",label:"Group by",choices:[["read","Year read"],["pubDecade","Decade published"],["pubYear","Year published"]]};
const BY_TITLE={pubDecade:"by decade published",pubYear:"by year published"};
function chartWidget(key,desc,size,colorKey,byYear){
  const w={name:CARD_DEFS[key].name,desc,size,scoped:true,
    title:o=>byYear&&BY_TITLE[o&&o.by]?CARD_DEFS[key].pubTitle+" "+BY_TITLE[o.by]+pubNote(o):CARD_DEFS[key].title,
    render:(el,inst,ctx)=>{const col=colorKey&&tileColor(inst.opts);
      const c=byYear?{...ctx,by:inst.opts.by||"read"}:ctx;
      return CARD_DEFS[key].build(fillCanvas(el),col?{...c,C:{...c.C,[colorKey]:col}}:c);}};
  if(colorKey){w.opts=[...(byYear?[YEAR_BY_OPT]:[]),COLOR_OPT];w.defOpts={...(byYear?{by:"read"}:{}),color:""};}else w.catColors=true;
  return w;
}
// "· N without a year" note for publication-year groupings
function pubNote(o){const n=BOOKS.filter(b=>!b.published).length;
  return n?` <span class="cardsub">· ${n} book${n!==1?"s":""} without a year</span>`:"";}
// Chart labels wrap instead of being cut off. Fonts never go below LABEL_MIN px; a label that still
// doesn't fit in three lines ends with "…" (the full text is in the tooltip).
const LABEL_MIN=11, LABEL_FONT="-apple-system,Segoe UI,Roboto,sans-serif";
function wrapText(text,maxW,font,maxLines){
  const c=wrapText.c||(wrapText.c=document.createElement("canvas").getContext("2d"));c.font=font;
  const s=String(text==null?"":text).trim(),fits=t=>c.measureText(t).width<=maxW;
  if(fits(s))return [s];
  const lines=[];let cur="";
  s.split(/\s+/).forEach(w=>{const t=cur?cur+" "+w:w;if(!cur||fits(t))cur=t;else{lines.push(cur);cur=w;}});
  if(cur)lines.push(cur);
  const n=maxLines||3,out=lines.slice(0,n);if(lines.length>n)out[n-1]+="…";
  return out.map(l=>{if(fits(l))return l;let x=l.replace(/…$/,"");while(x.length>1&&!fits(x+"…"))x=x.slice(0,-1);return x+"…";});
}
function wrapYAxis(ctx,frac){   // category axis of a horizontal bar chart
  const size=w=>w<320?LABEL_MIN:12;   // a touch smaller in narrow tiles, never below LABEL_MIN
  return {...ctx.axis,ticks:{...(ctx.axis.ticks||{}),autoSkip:false,font:c=>({size:size(c.chart.width)}),
    callback:function(v){const w=this.chart.width,sz=size(w),fam=(Chart.defaults.font&&Chart.defaults.font.family)||LABEL_FONT;
      const ls=wrapText(this.getLabelForValue(v),Math.max(60,w*(frac||0.4)-10),`${sz}px ${fam}`);return ls.length===1?ls[0]:ls;}}};
}
// Rounded "pill" label drawn on a chart (doughnut wedges); wraps to two lines if it is wider than maxW.
function drawPill(g,label,x,y,maxW,ink,pill,weight){
  const fs=LABEL_MIN,font=`${weight||500} ${fs}px ${LABEL_FONT}`,lines=wrapText(label,Math.max(60,maxW),font,2);
  g.save();g.font=font;g.textAlign="center";g.textBaseline="middle";
  const lh=fs+3,tw=Math.max(...lines.map(l=>g.measureText(l).width)),padX=8,h=lines.length*lh+5,w=tw+padX*2,rx=x-w/2,ry=y-h/2;
  g.beginPath();if(g.roundRect)g.roundRect(rx,ry,w,h,Math.min(h/2,10));else g.rect(rx,ry,w,h);
  g.fillStyle=pill;g.fill();g.fillStyle=ink;
  lines.forEach((l,i)=>g.fillText(l,x,ry+3+lh/2+i*lh+0.5));g.restore();
}
// Model tab tile options (used by the catalog below)
const MODEL_SRC={k:"source",label:"Data",choices:[["mine","My library (estimates)"],["training","Training data (true counts)"]]};
const MODEL_COLOR={k:"colorBy",label:"Color by",choices:o=>o.source==="training"?[["topic","Topic"],["fiction","Fiction / Nonfiction"]]:[["subgenre","Subgenre"],["genre","Genre"]]};
const cap1=s=>s?s[0].toUpperCase()+s.slice(1):s, known=v=>v&&v!=="unknown"?v:null;   // books with no known value sit out that grouping
const ERR_GROUPS=[{k:"topic",label:"Topic",f:t=>cap1(t.g)},{k:"fiction",label:"Fiction or nonfiction",f:t=>t.f?"Fiction":"Nonfiction"},
  {k:"region",label:"Author's region",f:t=>known(t.r)},{k:"gender",label:"Author gender",f:t=>known(t.gn)}];
const LEGEND_OPT={k:"legend",label:"Legend",choices:[["show","Show"],["hide","Hide"]]};
const SHARE_KEYS={genre:()=>["Fiction","Nonfiction"],gender:()=>["Men","Women","Non-binary"],region:()=>REGIONS};
const SHARE_NAME={genre:"Genre mix",gender:"Author gender",region:"Region mix"};
// Stat ribbon: which numbers it can show. f(st) → [value, small note]
const STAT_DEFS=[
  {k:"books",label:"Books finished",f:st=>[fmt(st.books)]},
  {k:"words",label:"Words read",f:st=>[fmtK(st.words),"≈ "+fmt(st.words)]},
  {k:"pages",label:"Pages",f:st=>[fmt(st.pages)]},
  {k:"ppd",label:"Pages / day",f:st=>[st.pagesPerDay!=null?st.pagesPerDay.toFixed(1):"—"]},
  {k:"fic",label:"Fiction / Nonfiction",f:st=>[st.fiction+" / "+st.nonfiction]},
  {k:"avgpp",label:"Avg. pages per book",f:st=>[st.books?fmt(Math.round(st.pages/st.books)):"—"]},
  {k:"days",label:"Avg. days per book",f:st=>[st.avgDays!=null?st.avgDays.toFixed(1):"—"]},
  {k:"hl",label:"Highlights saved",f:st=>[fmt(st.hl)]},
  {k:"authors",label:"Different authors",f:st=>[fmt(st.authors)]},
];
const PERIODS={year:"This year",last:"Last year","12m":"Last 12 months",all:"All years"};
// Year-by-year table columns
const YT_COLS=[
  {k:"books",label:"Books",f:bs=>fmt(bs.length)},
  {k:"words",label:"Words",f:bs=>fmt(bs.reduce((s,b)=>s+wordsOf(b),0))},
  {k:"pages",label:"Pages",f:bs=>fmt(bs.reduce((s,b)=>s+(b.pages||0),0))},
  {k:"wpp",label:"Words/pg",f:bs=>{const w=bs.reduce((s,b)=>s+wordsOf(b),0),p=bs.reduce((s,b)=>s+(b.pages||0),0);return p?Math.round(w/p):"—";}},
  {k:"fic",label:"Fiction",f:bs=>bs.filter(b=>b.genre==="Fiction").length},
  {k:"nonfic",label:"Nonfic",f:bs=>bs.filter(b=>b.genre==="Nonfiction").length},
  {k:"men",label:"Men",f:bs=>bs.filter(b=>b.gender==="Men").length},
  {k:"women",label:"Women",f:bs=>bs.filter(b=>b.gender==="Women").length},
  {k:"median",label:"Median pp",f:bs=>bs.length?fmt(median(bs.map(b=>b.pages||0))):"—"},
  {k:"hl",label:"Highlights",f:bs=>{const ks=new Set(bs.map(b=>normTitle(b.title||"")));return HL.filter(h=>ks.has(h.key||normTitle(h.title||""))).length;}},
];
const WIDGETS={
  stats:{name:"Stat ribbon",desc:"A row of headline numbers for the period you choose",
    size:[4,1],defOpts:{period:"year",show:"books,words,pages,ppd,fic"},html:true,
    opts:[{k:"period",label:"Period",choices:Object.entries(PERIODS)},{k:"show",label:"Show these stats",multi:STAT_DEFS.map(d=>[d.k,d.label])}],
    title:o=>`${PERIODS[o.period]||"This year"} <span class="cardsub">${periodRange(o.period)}</span>`,
    render:renderStats},
  genre:chartWidget("genre","Fiction and nonfiction, split into subgenres",[2,3]),
  gender:chartWidget("gender","Share of books by author gender",[2,3]),
  region:chartWidget("region","Books by the author's region",[2,3]),
  sub:chartWidget("sub","Your eight most-read subgenres",[2,3]),
  booksYear:chartWidget("booksYear","Books finished each year, or grouped by when they were published",[4,3],"blue",true),
  wordsYear:chartWidget("wordsYear","Estimated words read each year, or grouped by when the books were published",[4,3],"mauve",true),
  waffle:{name:"Monthly activity grid",desc:"One row per year, one tile per month, shaded by how much you read",
    size:[4,4],defOpts:{basis:"finished",metric:"books",color:""},html:true,
    opts:[{k:"basis",label:"Count by",choices:[["finished","Date finished"],["started","Date started"]]},METRIC_OPT,COLOR_OPT],
    title:o=>`${METRIC_NAME[o.metric]} ${o.basis==="started"?"started":"finished"} by month`,
    render:renderWaffle},
  yearVsAvg:{name:"This year vs. your average",desc:"Running total this year next to your typical year and last year",
    size:[4,3],defOpts:{metric:"books",color:""},opts:[METRIC_OPT,COLOR_OPT],
    title:o=>`This year versus average <span class="cardsub">· ${METRIC_NAME[o.metric].toLowerCase()}, running total</span>`,
    render:renderYearVsAvg},
  hlBooks:{name:"Highlights per book",desc:"Books ranked by how many passages you highlighted",
    size:[2,3],defOpts:{top:"10",count:"all",color:""},
    opts:[{k:"top",label:"Show",choices:[["10","Top 10"],["20","Top 20"],["all","All books"]]},
          {k:"count",label:"Count",choices:[["all","All highlights"],["fav","Favorites only"]]},COLOR_OPT],
    title:o=>`${o.count==="fav"?"Favorites":"Highlights"} per book <span class="cardsub">· click a bar to read them</span>`,
    render:renderHlBooks},
  randomHl:{name:"Random highlight",desc:"A passage you highlighted, new each day",
    size:[2,2],defOpts:{from:"all"},html:true,
    opts:[{k:"from",label:"From",choices:[["all","All highlights"],["fav","Favorites only"]]}],
    title:o=>o.from==="fav"?"A favorite passage":"Random highlight",
    render:renderRandomHl},
  yearTable:{name:"Year-by-year table",desc:"Books, words, pages and more for every year",
    size:[4,4],defOpts:{by:"read",order:"new",cols:"books,words,pages,wpp,fic,nonfic,men,women,median"},html:true,scoped:true,
    opts:[{...YEAR_BY_OPT,label:"Rows"},{k:"order",label:"Order",choices:[["new","Newest first"],["old","Oldest first"]]},
          {k:"cols",label:"Columns",multi:YT_COLS.map(c=>[c.k,c.label])}],
    title:o=>BY_TITLE[o&&o.by]?"Summary "+BY_TITLE[o.by]+pubNote(o):"Year-by-year summary",
    render:renderYearTableTile},
  modelSummary:{group:"model",name:"Model summary",desc:"The word-count formula and how accurate it is",
    size:[4,2],defOpts:{source:"mine"},html:true,opts:[MODEL_SRC],
    title:o=>o.source==="training"?"Word-count model":"Model vs your library",render:renderModelSummary},
  modelStats:{group:"model",name:"Regression statistics",desc:"Coefficients, R², error and the other factors tested",
    size:[4,3],defOpts:{},html:true,title:()=>`Regression statistics <span class="cardsub">· training books</span>`,render:renderModelStats},
  modelFit:{group:"model",name:"Words vs pages",desc:"Each book's word count against its pages, with the model's curve",
    size:[2,3],defOpts:{source:"mine",colorBy:"subgenre",legend:"show"},opts:[MODEL_SRC,MODEL_COLOR,LEGEND_OPT],catColors:true,
    title:o=>o.source==="training"?`Word count by page count <span class="cardsub">· training books: points = actual words, line = the model's estimate</span>`
      :`Predicted words vs pages <span class="cardsub">· the model's estimate for each of your books</span>`,render:renderModelFit},
  // (key kept from the old "Estimate accuracy" scatter, so saved layouts pick up this chart)
  modelCalib:{group:"model",name:"Estimate error",desc:"How far off word-count estimates are, as box plots by group",
    size:[4,3],defOpts:{groupBy:"topic"},opts:[{k:"groupBy",label:"Group by",choices:ERR_GROUPS.map(g=>[g.k,g.label])}],html:true,
    title:o=>`Estimate error <span class="cardsub">· by ${(ERR_GROUPS.find(g=>g.k===(o&&o.groupBy))||ERR_GROUPS[0]).label.toLowerCase()}, training books; right: share within ±20%</span>`,render:renderModelErr},
  modelShare:{name:"Your reading vs training sample",desc:"Genre, gender or region mix compared with the model's training books",
    size:[2,2],defOpts:{compare:"genre",legend:"show"},opts:[{k:"compare",label:"Compare",choices:[["genre","Genre"],["gender","Author gender"],["region","Region"]]},LEGEND_OPT],catColors:true,
    title:o=>`${SHARE_NAME[o.compare]||"Genre mix"} <span class="cardsub">· your reading vs training sample</span>`,render:renderModelShare},
};
const WIDGET_GROUPS={reading:"Reading",model:"Word-count model"};
const NEW_WIDGETS=["waffle","yearVsAvg","hlBooks"];   // appended once when the old per-device layout is migrated
function wid(){return "w"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
function defOpts(type){return type&&WIDGETS[type]?{...(WIDGETS[type].defOpts||{})}:{};}
function newTile(type,over){const sz=type?WIDGETS[type].size:[2,2];
  return {id:wid(),type:type||null,w:sz[0],h:sz[1],opts:defOpts(type),...(over||{})};}
function defaultDash(){
  return {v:2,widgets:[newTile("stats"),newTile("stats",{opts:{...defOpts("stats"),period:"all"}}),newTile("waffle"),newTile("genre"),newTile("gender"),newTile("region"),newTile("sub"),
    newTile("hlBooks"),newTile("yearVsAvg",{w:2}),newTile("booksYear"),newTile("wordsYear"),newTile("yearTable")]};
}
// Older layouts: the per-device list from before widgets, and the first widget version (h = s|m|l or content-sized).
const OLD_H={s:2,m:3,l:4};
function migrateDash(d){
  if(d&&Array.isArray(d.widgets))return {v:2,widgets:d.widgets.map(x=>({...x,h:typeof x.h==="number"?x.h:
    (x.type&&WIDGETS[x.type]&&(WIDGETS[x.type].html||x.type==="hlBooks")?WIDGETS[x.type].size[1]:OLD_H[x.h]||3)}))};
  let old=null;try{old=JSON.parse(localStorage.getItem(LAYOUT_KEY));}catch(e){}
  if(!Array.isArray(old)||!old.length)return defaultDash();
  const ws=[];
  old.forEach(it=>{if(it&&WIDGETS[it.key]&&it.visible!==false)ws.push(newTile(it.key,{w:it.width==="full"?4:2}));});
  NEW_WIDGETS.forEach(t=>ws.push(newTile(t)));
  return {v:2,widgets:ws};
}
let DASH_CHECKED=null;   // normalize once per loaded layout, so callers can hold on to the same arrays and objects
// library.json `dashboard` = {v:3, pages:[{id,name,widgets}]}; older v2 = one page of {widgets}.
function pid(){return "p"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);}
function normTiles(ws){return (Array.isArray(ws)?ws:[]).filter(x=>x&&(x.type==null||WIDGETS[x.type])).map(x=>({id:x.id||wid(),type:x.type||null,
    w:Math.max(1,Math.min(4,Math.round(+x.w)||2)),h:Math.max(TILE_MIN_H,Math.min(TILE_MAX_H,Math.round(+x.h)||3)),
    opts:{...defOpts(x.type),...(x.opts||{})}}));}
function dashRoot(){
  if(DASH&&DASH===DASH_CHECKED)return DASH;
  if(!DASH&&BOARD==="model")DASH=defaultModelBoard();
  if(!DASH||(DASH.v!==3&&!Array.isArray(DASH.pages))){
    const v2=(DASH&&DASH.v===2)?DASH:migrateDash(DASH);
    // the stat ribbons and year table used to be fixed parts of the dashboard: they become tiles you can move or remove
    const had=new Set((v2.widgets||[]).map(x=>x&&x.type));
    const head=had.has("stats")?[]:[newTile("stats"),newTile("stats",{opts:{...defOpts("stats"),period:"all"}})];
    const tail=had.has("yearTable")?[]:[newTile("yearTable")];
    DASH={v:3,pages:[{id:pid(),name:"Dashboard",widgets:[...head,...(v2.widgets||[]),...tail]}]};
  }
  DASH.v=3;
  DASH.pages=(DASH.pages||[]).filter(p=>p&&typeof p==="object").map(p=>({id:p.id||pid(),name:String(p.name||"Page").slice(0,40),widgets:normTiles(p.widgets)}));
  if(!DASH.pages.length)DASH.pages=[{id:pid(),name:BOARD_INFO[BOARD].name,widgets:[]}];
  DASH_CHECKED=DASH;return DASH;
}
// which page is showing: per device, not saved in the library
function curPageIdx(){const r=dashRoot();let id=null;try{id=localStorage.getItem(BOARD_INFO[BOARD].pageKey);}catch(e){}
  const i=r.pages.findIndex(p=>p.id===id);return i<0?0:i;}
function setPage(id){try{localStorage.setItem(BOARD_INFO[BOARD].pageKey,id);}catch(e){}DASH_SEL=null;}
function getDash(){const r=dashRoot();return r.pages[curPageIdx()];}   // the current page: {id,name,widgets}
// Layout changes (moving, resizing, editing tiles) come in bursts, and every save writes all of library.json,
// so they're saved together 0.8 s after the last one. Any other save writes them too (persist clears the
// timer), and hiding or leaving the window saves straight away. Layout isn't reading data: no "last updated" bump.
var DASH_SAVE_T=null;   // var, not let: persist() (earlier in the file) may check it before this line runs
function saveDash(){clearTimeout(DASH_SAVE_T);DASH_SAVE_T=setTimeout(()=>{DASH_SAVE_T=null;persist();},800);}
function flushDashSave(){if(DASH_SAVE_T){clearTimeout(DASH_SAVE_T);DASH_SAVE_T=null;persist();}}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")flushDashSave();});
window.addEventListener("pagehide",flushDashSave);
function findWidget(id){return getDash().widgets.find(x=>x.id===id);}
function presetOf(w,h){const p=TILE_PRESETS.find(p=>p[2]===w&&p[3]===h);return p?p[0]:"custom";}

function tileHtml(inst){
  const def=inst.type&&WIDGETS[inst.type];
  const tools=`<div class="wtools"><button data-wact="edit" title="Change content and size" aria-label="Change content and size">⚙</button>`+
    `<button data-wact="dup" title="Duplicate" aria-label="Duplicate">⧉</button>`+
    `<button data-wact="remove" title="Remove tile" aria-label="Remove tile">✕</button></div>`;
  const ov=dashOverview(), sel=DASH_EDIT&&DASH_SEL===inst.id;
  return `<div class="card wcard${def?"":" wtile-empty"}${def&&!tileFeatureOn(inst.type)?" feat-hidden":""}${inst.w===1?" w1":""}${sel?" wsel":""}" data-wid="${inst.id}" data-type="${inst.type||""}"${DASH_EDIT?' tabindex="0"':""} style="grid-column:span ${inst.w};grid-row:span ${inst.h}">
    <div class="whead"><h3>${ov?escapeHtml(tileLabel(inst))+(inst.h===1?` <span class="wov-size">· ${inst.w} × 1</span>`:""):def?def.title(inst.opts):"Empty tile"}</h3>${tools}</div>
    <div class="wbody">${ov?(inst.h===1?"":`<span class="wov-size">${inst.w} × ${inst.h}</span>`):def?"":`<button class="btn" data-wact="edit">Choose what to show</button>`}</div>
    ${DASH_EDIT?'<div class="wgrip" title="Drag to resize"></div>':""}</div>`;
}
// Draws one tile's content into `el`; returns a Chart (to destroy later) or null.
function drawWidget(el,inst,ctx){
  const def=inst.type&&WIDGETS[inst.type]; if(!def)return null;
  if(!def.html&&typeof Chart==="undefined"){el.innerHTML=`<div class="wempty">Charts need an internet connection.</div>`;return null;}
  try{const r=def.render(el,inst,ctx)||null;
    // tables get a column picker, except the year table, which picks its columns under ⚙
    if(inst.type!=="yearTable")el.querySelectorAll("table").forEach((t,n)=>colToggle(t,`tile:${inst.id}:${n}`));
    return r;}
  catch(e){console.error(e);el.innerHTML=`<div class="wempty">Couldn’t draw this tile.</div>`;return null;}
}
function renderDashboard(){
  const bh=document.getElementById("boardHost"),sec=document.getElementById(BOARD);
  if(bh&&sec&&bh.parentElement!==sec)sec.appendChild(bh);
  renderDashPages();
  const ctx=dashCtx(), host=document.getElementById("dashCharts");
  destroyCharts(); Object.keys(charts).forEach(k=>delete charts[k]);
  if(typeof Chart!=="undefined"){
    Chart.defaults.color=cssVar("--muted"); Chart.defaults.animation=false;  // snappier on mobile
    Chart.defaults.font.family="-apple-system,Segoe UI,Roboto,sans-serif";
  }
  const ws=getDash().widgets;
  if(DASH_SEL&&!ws.some(x=>x.id===DASH_SEL))DASH_SEL=null;
  host.classList.add("tilegrid"); host.classList.toggle("dash-editing",DASH_EDIT); host.classList.toggle("overview",dashOverview());
  document.getElementById("dashEditBtn").textContent=DASH_EDIT?"Done":"Edit layout";
  const zb=document.getElementById("dashZoomBtn");zb.hidden=!DASH_EDIT;zb.textContent=DASH_ZOOM==="overview"?"Show charts":"Zoom out";
  document.getElementById("dashEditHint").hidden=!DASH_EDIT;
  host.innerHTML=ws.map(tileHtml).join("")+
    (!ws.length?`<div class="card wcard wempty-card" style="grid-column:1/-1">This page is empty. Use <b>＋ Add or remove tiles</b> to add one.</div>`:"");
  if(!dashOverview())ws.forEach(inst=>{if(!tileFeatureOn(inst.type))return;const el=host.querySelector(`[data-wid="${inst.id}"] .wbody`);const c=drawWidget(el,inst,ctx);if(c)charts[inst.id]=c;});
  if(!dashOverview()&&matchMedia("(max-width:760px)").matches)fitPhoneTiles(host);
  const scoped=ws.some(x=>x.type&&WIDGETS[x.type].scoped);
  document.getElementById("dashScope").hidden=!scoped;const sl=document.querySelector('label[for="dashScope"]');if(sl)sl.hidden=!scoped;
  document.getElementById("dashNote").textContent=(typeof Chart==="undefined"?"Charts need an internet connection; tables and the activity grid still work offline. ":"")+
    (scoped?`“Show” filters the genre, gender, region and yearly charts and the year table (${ctx.all.length} books).`:"");
}
let dashResizeT=null;   // tiles that lay themselves out (waffle) re-fit when the window size changes
// Phones show one column, so a stat ribbon wraps onto several lines: grow its tile to fit (the saved size is unchanged).
function fitPhoneTiles(host){
  const cs=getComputedStyle(host),row=parseFloat(cs.gridAutoRows)||TILE_ROW,gap=parseFloat(cs.rowGap)||TILE_GAP;
  host.querySelectorAll('.wcard[data-type="stats"]').forEach(card=>{
    const body=card.querySelector(".wbody"),inner=body&&body.firstElementChild;if(!inner)return;
    const need=card.offsetHeight-body.clientHeight+inner.scrollHeight+2;
    card.style.gridRow=`span ${Math.max(1,Math.ceil((need+gap)/(row+gap)))}`;});
}
function flashTile(id){const c=document.querySelector(`#dashCharts [data-wid="${id}"]`);if(!c)return;
  c.scrollIntoView({behavior:"smooth",block:"center"});c.classList.remove("wflash");void c.offsetWidth;c.classList.add("wflash");}
window.addEventListener("resize",()=>{clearTimeout(dashResizeT);dashResizeT=setTimeout(()=>{if(isBoardView())renderDashboard();},250);});

/* --- dashboard pages: a tab per page; in Edit layout the current one can be renamed, removed or moved --- */
function renderDashPages(){
  const r=dashRoot(),cur=curPageIdx(),host=document.getElementById("dashPages");
  if(r.pages.length<2&&!DASH_EDIT){host.hidden=true;host.innerHTML="";return;}
  host.hidden=false;
  host.innerHTML=r.pages.map((p,i)=>`<button class="dpage${i===cur?" on":""}" data-page="${p.id}"${i===cur?' aria-current="page"':""}>${escapeHtml(p.name)}</button>`).join("")+
    (DASH_EDIT?`<span class="dpage-tools">`+
      `<button class="dpage-act" data-pact="rename" title="Rename this page">✎ Rename</button>`+
      (r.pages.length>1?`<button class="dpage-act" data-pact="left" title="Move this page left"${cur===0?" disabled":""}>‹</button>`+
        `<button class="dpage-act" data-pact="right" title="Move this page right"${cur===r.pages.length-1?" disabled":""}>›</button>`+
        `<button class="dpage-act" data-pact="remove" title="Remove this page">✕ Remove page</button>`:"")+
      `</span>`:"")+
    `<button class="dpage dpage-add" data-pact="add" title="Add a page">＋ Page</button>`;
}
function renamePage(){
  const p=getDash(),btn=document.querySelector(`#dashPages [data-page="${p.id}"]`);if(!btn)return;
  const inp=document.createElement("input");inp.className="dpage-input";inp.value=p.name;inp.maxLength=40;
  btn.replaceWith(inp);inp.focus();inp.select();let done=false;
  const commit=ok=>{if(done)return;done=true;const v=inp.value.trim();if(ok&&v&&v!==p.name){p.name=v;saveDash();}renderDashPages();};
  inp.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();commit(true);}else if(e.key==="Escape"){e.preventDefault();commit(false);}e.stopPropagation();};
  inp.onblur=()=>commit(true);
}
(function wirePages(){
  document.getElementById("dashPages").addEventListener("click",e=>{
    const r=dashRoot(),pg=e.target.closest("[data-page]");
    if(pg){if(pg.dataset.page!==getDash().id){setPage(pg.dataset.page);renderDashboard();}return;}
    const a=e.target.closest("[data-pact]");if(!a)return;const i=curPageIdx();
    if(a.dataset.pact==="add"){const p={id:pid(),name:`Page ${r.pages.length+1}`,widgets:[]};r.pages.push(p);setPage(p.id);
      DASH_EDIT=true;saveDash();renderDashboard();renamePage();}
    else if(a.dataset.pact==="rename")renamePage();
    else if(a.dataset.pact==="left"||a.dataset.pact==="right"){const j=i+(a.dataset.pact==="left"?-1:1);
      if(j<0||j>=r.pages.length)return;const [p]=r.pages.splice(i,1);r.pages.splice(j,0,p);saveDash();renderDashboard();}
    else if(a.dataset.pact==="remove"&&r.pages.length>1){const [gone]=r.pages.splice(i,1);
      setPage(r.pages[Math.max(0,i-1)].id);saveDash();renderDashboard();
      toastUndo(`Removed page “${gone.name}” (${gone.widgets.length} tile${gone.widgets.length===1?"":"s"})`,()=>{
        const rr=dashRoot();if(rr.pages.some(p=>p.id===gone.id))return;rr.pages.splice(Math.min(i,rr.pages.length),0,gone);
        setPage(gone.id);saveDash();renderDashboard();toast("Page restored");});}
  });
})();

/* --- tile: stat ribbon --- */
function periodRange(period){
  const now=new Date(),cy=now.getFullYear();
  if(period==="last")return String(cy-1);
  if(period==="12m"){const a=new Date(now);a.setFullYear(cy-1);return `${MON[a.getMonth()]} ${a.getFullYear()} – ${MON[now.getMonth()]} ${cy}`;}
  if(period==="all"){const ys=BOOKS.map(b=>b.year).filter(Boolean);const m=ys.length?Math.min(...ys):cy;return m===cy?String(cy):`${m}–${cy}`;}
  return String(cy);
}
function periodStats(period){
  const now=new Date(),cy=now.getFullYear(),DAY=864e5;
  let list,days,from=null,to=null;
  if(period==="last"){list=BOOKS.filter(b=>b.year===cy-1);days=Math.round((new Date(cy,0,1)-new Date(cy-1,0,1))/DAY);from=`${cy-1}-01-01`;to=`${cy-1}-12-31`;}
  else if(period==="12m"){const a=new Date(now.getTime()-365*DAY),iso=a.toISOString().slice(0,10);
    list=BOOKS.filter(b=>String(b.dateFinished||"")>=iso);days=365;from=iso;}
  else if(period==="all"){const ys=BOOKS.map(b=>b.year).filter(Boolean),m=ys.length?Math.min(...ys):cy;
    list=BOOKS;days=Math.floor((now-new Date(m,0,1))/DAY)+1;}
  else{list=BOOKS.filter(b=>b.year===cy);days=Math.max(1,Math.floor((now-new Date(cy,0,0))/DAY));from=`${cy}-01-01`;}
  const st=computeStats(list,days);
  const done=list.filter(b=>b.completed!==false&&b.dateFinished&&!b.abandoned);
  const ds=done.map(daysOf).filter(d=>d>0);st.avgDays=ds.length?ds.reduce((a,b)=>a+b,0)/ds.length:null;
  st.authors=new Set(done.map(b=>`${b.authorFirst||""} ${b.authorLast||""}`.trim().toLowerCase()).filter(Boolean)).size;
  st.hl=HL.filter(h=>{const d=String(h.added||"");return (!from||d>=from)&&(!to||d<=to);}).length;
  return st;
}
function renderStats(el,inst){
  const keys=String(inst.opts.show||"").split(",").filter(k=>STAT_DEFS.some(d=>d.k===k));
  if(!keys.length){el.innerHTML=`<div class="wempty">No stats chosen. Use ⚙ to pick some.</div>`;return null;}
  const st=periodStats(inst.opts.period);
  el.innerHTML=`<div class="wstats">${keys.map(k=>{const d=STAT_DEFS.find(x=>x.k===k),[v,sub]=d.f(st);return stat(d.label,v,sub);}).join("")}</div>`;
  return null;
}

/* --- tile: year-by-year table --- */
function renderYearTableTile(el,inst,ctx){
  const cols=String(inst.opts.cols||"").split(",").map(k=>YT_COLS.find(c=>c.k===k)).filter(Boolean);
  const by=inst.opts.by||"read", g=yearGroups({...ctx,by}), all=ctx.all;
  const idx=g.labels.map((_,i)=>i); if(inst.opts.order!=="old")idx.reverse();   // groups come oldest-first
  if(!idx.length){el.innerHTML=`<div class="wempty">No books with a ${by==="read"?"":"publication "}year yet.</div>`;return null;}
  const row=(label,bs,cls)=>`<tr${cls?` class="${cls}"`:""}><td>${label}</td>${cols.map(c=>`<td>${c.f(bs)}</td>`).join("")}</tr>`;
  el.innerHTML=`<div class="wscroll wtablescroll"><table class="ytable"><thead><tr><th>${by==="pubDecade"?"Decade":"Year"}</th>${cols.map(c=>`<th>${c.label}</th>`).join("")}</tr></thead><tbody>`+
    idx.map(i=>row(g.labels[i],g.groups[i])).join("")+row("All",by==="read"?all:all.filter(b=>b.published),"total")+`</tbody></table></div>`;
  return null;
}

/* --- tile: random highlight --- */
const HL_PICK={};   // tile id → highlight id shown this session (today's pick is also kept in localStorage)
function hlPool(o){return HL.filter(h=>String(h.text||"").trim()&&(o.from!=="fav"||h.fav===true));}
function dayStamp(){const d=new Date(),p=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
function dailyHl(){try{return JSON.parse(localStorage.getItem("rlDailyHl"))||{};}catch(e){return {};}}
function setDailyHl(id,hid){try{const m=dailyHl();m[id]={d:dayStamp(),id:hid};localStorage.setItem("rlDailyHl",JSON.stringify(m));}catch(e){}}
function renderRandomHl(el,inst){
  const o=inst.opts,pool=hlPool(o);
  if(!pool.length){el.innerHTML=`<div class="wempty">No ${o.from==="fav"?"favorite ":""}highlights yet.</div>`;return null;}
  // A new passage on the first launch each day (local date); it stays for the rest of the day.
  const today=dayStamp(), saved=dailyHl()[inst.id];
  let h=pool.find(x=>x.id===HL_PICK[inst.id])||(saved&&saved.d===today&&pool.find(x=>x.id===saved.id));
  if(!h){h=pool[Math.floor(Math.random()*pool.length)];setDailyHl(inst.id,h.id);}
  HL_PICK[inst.id]=h.id;
  const key=h.key||normTitle(h.title||""), n=HL.filter(x=>(x.key||normTitle(x.title||""))===key).length;
  el.innerHTML=`<div class="wquote"><blockquote>${escapeHtml(String(h.text).trim())}</blockquote>`+
    `<div class="wq-src">— <b${bookForHighlightKey(key)?` class="hl-booklink" data-hlkey="${encodeURIComponent(key)}" title="Open the book's profile"`:""}>${escapeHtml(h.title||"")}</b>${h.author?`, ${escapeHtml(h.author)}`:""}${h.page?` · p. ${escapeHtml(String(h.page))}`:""}</div>`+
    `<div class="wq-acts">${favBtn(h)}<button class="btn sm" data-hlnext>↻ Another</button>`+
    (n>1?`<button class="btn sm ghost" data-hlbook>All ${n} from this book</button>`:"")+`</div></div>`;
  el.querySelector("[data-hlnext]").onclick=e=>{e.stopPropagation();
    let nx=h;if(pool.length>1)while(nx===h)nx=pool[Math.floor(Math.random()*pool.length)];
    HL_PICK[inst.id]=nx.id;setDailyHl(inst.id,nx.id);renderRandomHl(el,inst);};
  const bb=el.querySelector("[data-hlbook]");
  if(bb)bb.onclick=e=>{e.stopPropagation();showHlItems(h.title||key,HL.filter(x=>(x.key||normTitle(x.title||""))===key));};
  return null;
}

/* --- Model tab tiles: the word-count model's charts, each with its own data source and coloring --- */
function modelPts(o){
  const ok=MODEL_COLOR.choices(o).map(c=>c[0]),cb=ok.includes(o.colorBy)?o.colorBy:ok[0];
  const pts=o.source==="training"
    ?TRAIN_DATA.map(t=>({p:t.p,w:t.w,t:t.t,cat:cb==="fiction"?(t.f?"Fiction":"Nonfiction"):(t.g||"general")}))
    :BOOKS.filter(b=>b.pages).map(b=>({p:b.pages,w:null,t:b.title,cat:cb==="genre"?(b.genre||"—"):(b.subgenre||"—")}));
  return {pts,cb,withW:pts.filter(x=>x.w),cats:[...new Set(pts.map(x=>x.cat))].sort()};
}
function modelSets(m,src,xf,yf){
  const pal=themeColors().palette;   // topics use the generic palette; genre/subgenre/fiction use your category colors
  return m.cats.map((c,i)=>{const col=m.cb==="topic"?pal[i%pal.length]:catColor(c);
    return {label:c,data:src.filter(x=>x.cat===c).map(x=>({x:xf(x),y:yf(x),t:x.t})),backgroundColor:col,borderColor:col,pointRadius:3,pointHoverRadius:6};}).filter(d=>d.data.length);
}
function mAxis(title,k){const mut=cssVar("--muted");
  return {grid:{display:false},ticks:{color:mut,font:{size:LABEL_MIN},callback:k?(v=>fmtK(v)):(v=>v)},title:{display:true,text:title,color:mut,font:{size:LABEL_MIN+1}}};}
const mTip=fn=>({callbacks:{label:c=>`${c.raw.t?String(c.raw.t).slice(0,40):c.dataset.label}: ${fn(c.raw)}`}});
const mLegend=o=>o.legend==="hide"?{display:false}:{position:"bottom",labels:{boxWidth:10,font:{size:LABEL_MIN},filter:i=>i.text!=="perfect"}};
function renderModelSummary(el,inst){
  const wm=WORD_MODEL,o=inst.opts;
  if(o.source==="training"){
    el.innerHTML=`<div class="wmodel"><p>Estimates word count from <b>page count</b>: <code>words = e<sup>${wm.c.toFixed(2)}</sup> · pages<sup>${wm.a.toFixed(2)}</sup></code></p>`+
      `<div class="wstats">${stat("Median error","±"+wm.medape+"%")}${stat("Mean error","±"+wm.mape+"%","MAPE")}${stat("R²",wm.r2.toFixed(2))}${stat("Trained on",wm.n+" books")}</div></div>`;
  }else{
    const m=modelPts(o);
    el.innerHTML=`<div class="wmodel"><p>Every word count in your library is estimated from its page count with this formula, trained on ${wm.n} Project Gutenberg books.</p>`+
      `<div class="wstats">${stat("Books estimated",fmt(m.pts.length))}${stat("Words in total",fmt(m.pts.reduce((s,x)=>s+(wm.est(x.p)||0),0)))}`+
      `${stat("R²",modelStats().r2.toFixed(2))}${stat("Typical error","±"+wm.medape+"%")}</div></div>`;
  }
  return null;
}
// Ordinary least squares on ln(words) ~ ln(pages) over the training books (reproduces WORD_MODEL's a and c).
let MODEL_STATS=null;
function modelStats(){
  if(MODEL_STATS)return MODEL_STATS;
  const pts=TRAIN_DATA.filter(t=>t.p>0&&t.w>0),n=pts.length,x=pts.map(t=>Math.log(t.p)),y=pts.map(t=>Math.log(t.w));
  const mx=x.reduce((s,v)=>s+v,0)/n,my=y.reduce((s,v)=>s+v,0)/n;
  let sxx=0,sxy=0,syy=0;for(let i=0;i<n;i++){sxx+=(x[i]-mx)**2;sxy+=(x[i]-mx)*(y[i]-my);syy+=(y[i]-my)**2;}
  const a=sxy/sxx,c=my-a*mx,sse=syy-a*sxy,df=n-2,s2=sse/df,r2=1-sse/syy;
  const seA=Math.sqrt(s2/sxx),seC=Math.sqrt(s2*(1/n+mx*mx/sxx)),tc=1.96+2.4/df;   // t critical ≈ for 95%
  return MODEL_STATS={n,df,a,c,seA,seC,tc,r2,adj:1-(1-r2)*(n-1)/df,F:r2/((1-r2)/df),sigma:Math.sqrt(s2)};
}
function pText(t){const z=Math.abs(t);if(z>3.3)return"< 0.001";   // normal approximation; df is large
  const e=u=>{const k=1/(1+0.3275911*u);return k*(0.254829592+k*(-0.284496736+k*(1.421413741+k*(-1.453152027+k*1.061405429))))*Math.exp(-u*u);};
  return e(z/Math.SQRT2).toFixed(3);}
function renderModelStats(el){
  const s=modelStats(),wm=WORD_MODEL,f=(v,d)=>v.toFixed(d);
  const row=(name,b,se)=>`<tr><td>${name}</td><td>${f(b,3)}</td><td>${f(se,3)}</td><td>${f(b-s.tc*se,2)} to ${f(b+s.tc*se,2)}</td><td>${f(b/se,1)}</td><td>${pText(b/se)}</td></tr>`;
  el.innerHTML=`<div class="wscroll wmodel wregress">`+
    `<p><code>ln(words) = ${f(s.c,3)} + ${f(s.a,3)} × ln(pages)</code>, so words ≈ ${Math.round(Math.exp(s.c))} × pages<sup>${f(s.a,3)}</sup>. `+
    `The slope’s 95% interval includes 1, so word count grows roughly in proportion to page count (about ${Math.round(Math.exp(s.c)*300**s.a/300)} words a page for a 300-page book).</p>`+
    `<table class="ytable"><thead><tr><th>Term</th><th>Estimate</th><th>Std. error</th><th>95% interval</th><th>t</th><th>p</th></tr></thead><tbody>`+
    row("Intercept",s.c,s.seC)+row("ln(pages)",s.a,s.seA)+`</tbody></table>`+
    `<div class="wstats">${stat("R²",f(s.r2,3))}${stat("Adjusted R²",f(s.adj,3))}${stat("F",Math.round(s.F),`1 and ${s.df} df`)}`+
      `${stat("Residual std. error",f(s.sigma,3),`×/÷ ${f(Math.exp(s.sigma),2)}`)}${stat("Books",s.n)}</div>`+
    `<p>On books it wasn't trained on, the typical estimate is off by ±${wm.medape}% (average ±${wm.mape}%).</p>`+
    `<table class="ytable"><thead><tr><th>Also tried</th><th>Typical error</th></tr></thead><tbody>`+
      wm.tested.map(([k,d])=>`<tr><td>${k}</td><td>${d>0?"+":""}${f(d,1)} pts (worse)</td></tr>`).join("")+`</tbody></table></div>`;
  return null;
}
function renderModelFit(el,inst){
  const wm=WORD_MODEL,o=inst.opts,m=modelPts(o),train=o.source==="training";
  if(!m.pts.length){el.innerHTML=`<div class="wempty">No books with a page count yet.</div>`;return null;}
  const maxP=Math.max(...m.pts.map(x=>x.p))*1.02,step=Math.max(10,Math.round(maxP/45)),xs=[];for(let p=20;p<=maxP;p+=step)xs.push(p);
  const line={label:"model",type:"line",data:xs.map(p=>({x:p,y:wm.est(p)})),borderColor:cssVar("--ink"),borderWidth:2.5,pointRadius:0,fill:false,order:99};
  // fit statistics for the model (log-log regression on the training books), shown under the chart
  const s=modelStats();
  el.innerHTML=`<div class="mfit"><div class="mfit-chart"><canvas></canvas></div><div class="mfit-stats">`+
    `<span>R²<b>${s.r2.toFixed(3)}</b></span><span>Adjusted R²<b>${s.adj.toFixed(3)}</b></span>`+
    `<span title="Standard deviation of the residuals, in ln(words): a typical book is within ×/÷ ${Math.exp(s.sigma).toFixed(2)} of its estimate">Std. dev.<b>${s.sigma.toFixed(3)}</b> (×/÷ ${Math.exp(s.sigma).toFixed(2)})</span>`+
    `</div></div>`;
  return new Chart(el.querySelector("canvas"),{type:"scatter",
    data:{datasets:train?[...modelSets(m,m.withW,x=>x.p,x=>x.w),line]:modelSets(m,m.pts,x=>x.p,x=>wm.est(x.p))},
    options:{maintainAspectRatio:false,scales:{x:mAxis("Pages",false),y:mAxis(train?"Words (true)":"Predicted words",true)},
      plugins:{legend:mLegend(o),tooltip:mTip(r=>train?`${fmt(Math.round(r.y))} w @ ${Math.round(r.x)} pp`:`${fmtK(Math.round(r.y))} w @ ${Math.round(r.x)} pp`)}}});
}
// Estimate error = estimate ÷ true word count − 1, for each training book; box plots per group.
function quantile(s,p){const k=(s.length-1)*p,f=Math.floor(k);return s[f]+((s[Math.min(f+1,s.length-1)]-s[f])*(k-f));}
function boxStats(v){const s=v.slice().sort((a,b)=>a-b),q1=quantile(s,.25),med=quantile(s,.5),q3=quantile(s,.75),iqr=q3-q1;
  const lo=s.find(x=>x>=q1-1.5*iqr),hi=[...s].reverse().find(x=>x<=q3+1.5*iqr);
  return {n:s.length,q1,med,q3,lo,hi,out:s.filter(x=>x<lo||x>hi),w20:Math.round(s.filter(x=>Math.abs(x)<=20).length/s.length*100)};}
function renderModelErr(el,inst){
  const g=ERR_GROUPS.find(x=>x.k===inst.opts.groupBy)||ERR_GROUPS[0];
  const pts=TRAIN_DATA.filter(t=>t.p&&t.w).map(t=>({e:(WORD_MODEL.est(t.p)/t.w-1)*100,grp:g.f(t)}));
  if(!pts.length){el.innerHTML=`<div class="wempty">No training data.</div>`;return null;}
  const by=new Map();pts.forEach(p=>{if(p.grp){if(!by.has(p.grp))by.set(p.grp,[]);by.get(p.grp).push(p.e);}});
  const small=[...by].filter(([,v])=>v.length<5).map(([k])=>k);   // too few books for a box
  const rows=[["All books",boxStats(pts.map(p=>p.e)),true],
    ...[...by].filter(([,v])=>v.length>=5).sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0])).map(([k,v])=>[k,boxStats(v),false])];
  const W=Math.max(260,el.clientWidth),H=Math.max(160,el.clientHeight);
  const all=pts.map(p=>p.e),lo=Math.max(-100,Math.floor(Math.min(-50,...all)/25)*25),hi=Math.min(200,Math.ceil(Math.max(100,...all)/25)*25);
  const L=Math.min(170,Math.max(84,Math.max(...rows.map(r=>r[0].length+String(r[1].n).length+1))*6.6+14)),R=44,top=22,bot=small.length?46:34;
  const rh=Math.max(16,Math.min(34,(H-top-bot)/(rows.length+0.5))),sep=rh*0.5,x=v=>L+(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)*(W-L-R);
  const yOf=i=>top+i*rh+(i?sep:0)+rh/2,yEnd=yOf(rows.length-1)+rh/2;
  const step=hi-lo>150?50:25,ticks=[];for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step)ticks.push(v);
  const pct=v=>(v>0?"+":v<0?"−":"")+Math.abs(Math.round(v))+"%";
  let s=`<svg class="errbox" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Box plots of estimate error by ${escapeHtml(g.label.toLowerCase())}">`+
    `<rect x="${x(-20)}" y="${top-6}" width="${x(20)-x(-20)}" height="${yEnd-top+6}" class="eb-band"/>`+
    `<text x="${(x(-20)+x(20))/2}" y="${top-10}" class="eb-sm" text-anchor="middle">within ±20%</text>`+
    ticks.map(v=>`<line x1="${x(v)}" x2="${x(v)}" y1="${top-6}" y2="${yEnd}" class="eb-grid"/><text x="${x(v)}" y="${yEnd+14}" class="eb-sm" text-anchor="middle">${pct(v)}</text>`).join("")+
    `<line x1="${x(0)}" x2="${x(0)}" y1="${top-6}" y2="${yEnd}" class="eb-zero"/>`+
    `<text x="${(L+W-R)/2}" y="${yEnd+29}" class="eb-sm" text-anchor="middle">← estimate too low · estimate too high →</text>`+
    (small.length?`<text x="${(L+W-R)/2}" y="${yEnd+43}" class="eb-sm" text-anchor="middle">Not shown (under 5 books): ${escapeHtml(small.join(", "))}</text>`:"")+
    `<line x1="8" x2="${W-6}" y1="${yOf(0)+rh/2+sep/2}" y2="${yOf(0)+rh/2+sep/2}" class="eb-grid"/>`;
  rows.forEach(([name,b,em],i)=>{const y=yOf(i),h=Math.min(em?16:13,rh-5);
    const tip=`${name}: ${b.n} books · median ${pct(b.med)} · middle half ${pct(b.q1)} to ${pct(b.q3)} · ${b.w20}% within ±20%`;
    s+=`<g class="eb-row${em?" eb-all":""}"><title>${escapeHtml(tip)}</title><rect x="0" y="${y-rh/2}" width="${W}" height="${rh}" class="eb-hit"/>`+
      `<text x="${L-10}" y="${y+4}" text-anchor="end" class="eb-lab">${escapeHtml(name)} <tspan class="eb-sm">${b.n}</tspan></text>`+
      `<line x1="${x(b.lo)}" x2="${x(b.q1)}" y1="${y}" y2="${y}" class="eb-wh"/><line x1="${x(b.q3)}" x2="${x(b.hi)}" y1="${y}" y2="${y}" class="eb-wh"/>`+
      `<line x1="${x(b.lo)}" x2="${x(b.lo)}" y1="${y-4}" y2="${y+4}" class="eb-wh"/><line x1="${x(b.hi)}" x2="${x(b.hi)}" y1="${y-4}" y2="${y+4}" class="eb-wh"/>`+
      `<rect x="${x(b.q1)}" y="${y-h/2}" width="${Math.max(1,x(b.q3)-x(b.q1))}" height="${h}" rx="3" class="eb-box"/>`+
      `<line x1="${x(b.med)}" x2="${x(b.med)}" y1="${y-h/2}" y2="${y+h/2}" class="eb-med"/>`+
      b.out.map(o=>`<circle cx="${x(o)}" cy="${y}" r="2.6" class="eb-out"/>`).join("")+
      `<text x="${W-R+8}" y="${y+4}" class="eb-lab">${b.w20}%</text></g>`;});
  el.innerHTML=s+`</svg>`;
  return null;
}
function renderModelShare(el,inst){
  const o=inst.opts,what=SHARE_KEYS[o.compare]?o.compare:"genre",mut=cssVar("--muted");
  const pct=c=>{const tot=Object.values(c).reduce((a,b)=>a+b,0)||1,r={};for(const k in c)r[k]=c[k]/tot*100;return r;};
  const count=(arr,f,keys)=>{const c={};keys.forEach(k=>c[k]=0);arr.forEach(x=>{const k=f(x);if(k in c)c[k]++;});return c;};
  let keys=SHARE_KEYS[what](),mine,train;
  if(what==="genre"){mine=pct(count(BOOKS.filter(b=>b.genre),b=>b.genre,keys));train=pct({Fiction:TRAIN_DATA.filter(t=>t.f).length,Nonfiction:TRAIN_DATA.filter(t=>!t.f).length});}
  else if(what==="gender"){mine=pct(count(BOOKS.filter(b=>keys.includes(b.gender)),b=>b.gender,keys));train=pct(count(TRAIN_DATA.filter(t=>keys.includes(t.gn)),t=>t.gn,keys));
    keys=keys.filter(k=>(mine[k]||0)+(train[k]||0)>0);}
  else{mine=pct(count(BOOKS.filter(b=>REGIONS.includes(b.region)),b=>b.region,keys));train=pct(count(TRAIN_DATA.filter(t=>REGIONS.includes(t.r)),t=>t.r,keys));}
  const ds=keys.map(k=>({label:k,backgroundColor:catColor(k),data:[mine[k]||0,train[k]||0],stack:"s",borderWidth:0.5,borderColor:cssVar("--ink"),borderRadius:3,maxBarThickness:34}));
  return new Chart(fillCanvas(el),{type:"bar",data:{labels:["Your reading","Training sample"],datasets:ds},
    options:{indexAxis:"y",maintainAspectRatio:false,
      scales:{x:{stacked:true,max:100,grid:{display:false},ticks:{color:mut,font:{size:LABEL_MIN},callback:v=>v+"%"}},
              y:{...wrapYAxis({axis:{grid:{display:false},ticks:{color:cssVar("--ink")}}},0.3),stacked:true}},
      plugins:{legend:mLegend(o),tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${Math.round(c.parsed.x)}%`}}}}});
}
function defaultModelBoard(){
  const t=(type,w,h,opts)=>newTile(type,{w,h,opts:{...defOpts(type),...(opts||{})}});
  return {v:3,pages:[{id:pid(),name:"Word Count Model",widgets:[t("modelFit",4,4,{source:"training"}),t("modelCalib",4,3),
    t("modelShare",2,2,{compare:"genre"}),t("modelShare",2,2,{compare:"gender"}),t("modelShare",4,2,{compare:"region"})]}]};
}

/* --- tile: monthly activity grid (waffle) — fits its tile: drops the oldest years, then shrinks tiles --- */
function renderWaffle(el,inst){
  const o=inst.opts, val=metricVal(o), started=o.basis==="started";
  const src=started?BOOKS.filter(b=>String(b.dateStarted||"").length>=7):finishedBooks();
  const cells={};
  src.forEach(b=>{const k=String(started?b.dateStarted:b.dateFinished).slice(0,7);
    (cells[k]=cells[k]||{v:0,books:[]}); cells[k].v+=val(b); cells[k].books.push(b);});
  const now=new Date(), CY=now.getFullYear(), CM=now.getMonth();
  const yrs=Object.keys(cells).map(k=>+k.slice(0,4)).filter(y=>y>1900&&y<=CY);
  if(!yrs.length){el.innerHTML=`<div class="wempty">No ${started?"start":"finish"} dates yet.</div>`;return null;}
  const vals=Object.values(cells).map(c=>c.v).filter(v=>v>0).sort((a,b)=>a-b);
  const q=p=>vals[Math.min(vals.length-1,Math.floor(p*vals.length))];
  const cuts=o.metric==="books"?[1,2,4,6]:[q(.2),q(.4),q(.6),q(.8)];   // books: fixed buckets; pages/words: quintiles
  const lvl=v=>v<=0?0:v<=cuts[0]?1:v<=cuts[1]?2:v<=cuts[2]?3:v<=cuts[3]?4:5;
  const unit={books:"book",pages:"page",words:"word"}[o.metric];
  // fit: fill the tile's width, then drop the oldest years (and finally shrink tiles) until it fits its height
  const W=(el.clientWidth||600)-8, H=(el.clientHeight||400)-10, compact=W<420, mini=W<300;   // mini: narrow tiles drop the totals column
  const gap=mini?2:compact?3:6, labW=mini?28:compact?58:84, totW=mini?0:compact?(o.metric==="books"?28:42):48, fixed=labW+totW+(mini?12:13)*gap;
  const pastAll=CY-Math.min(...yrs), showLegend=H>=200;
  const row=(y,cur)=>{let t=0;
    const tiles=MON.map((m,i)=>{const k=`${y}-${String(i+1).padStart(2,"0")}`,v=cells[k]?cells[k].v:0;
      const future=cur&&i>CM, live=cur&&i===CM; t+=v;
      const tip=future?`${m} ${y}: not yet`:`${m} ${y}: ${fmt(v)} ${unit}${v===1?"":"s"}${live?" so far (month in progress)":""}`;
      return `<span class="wf ${future?"future":"wf-l"+lvl(v)}${live?" live":""}" data-k="${k}" title="${tip}"></span>`;}).join("");
    const tot=o.metric==="words"?fmtK(t):fmt(t);
    if(mini)return `<span class="ylab" title="${cur?"Current year":y}: ${tot}">${cur?"Now":"’"+String(y).slice(2)}</span>${tiles}`;
    return `<span class="ylab">${cur?(compact?"This year":"Current year"):y}</span>${tiles}<span class="tot">${tot}</span>`;};
  // Current year on top (with the month header), then past years newest → oldest in an area that scrolls,
  // so a short tile cuts off the oldest years, never the newest.
  const draw=(c,noHead)=>{
    const cols=`grid-template-columns:${labW}px repeat(12,${c.toFixed(1)}px)${mini?"":` ${totW}px`};gap:${gap}px`;
    let past="";for(let y=CY-1;y>=CY-pastAll;y--)past+=row(y,false);
    el.innerHTML=`<div class="waffle-wrap${mini?" mini":""}"${tileColor(o)?` style="--wf:${tileColor(o)}"`:""}>`+
      `<div class="waffle cur" style="${cols}">${noHead?"":`<span></span>${MON.map(m=>`<span class="mh">${m[0]}</span>`).join("")}`+
      `${mini?"":'<span class="tot mh">Total</span>'}`}${row(CY,true)}</div>`+
      (pastAll?`<div class="waffle-past"><div class="waffle" style="${cols}">${past}</div></div>`:"")+
      (showLegend?`<div class="wlegend">Fewer ${[0,1,2,3,4,5].map(l=>`<span class="sw wf-l${l}"></span>`).join("")} More</div>`:"")+`</div>`;};
  let c=Math.max(6,Math.min(100,(W-fixed)/12));
  draw(c);
  if(el.clientHeight){            // only measurable once on screen
    const wrap=()=>el.firstChild, pastEl=()=>el.querySelector(".waffle-past");
    // shrink the tiles until the current year, the legend and at least one past year fit
    const tooTall=()=>{const p=pastEl();if(wrap().scrollHeight>el.clientHeight+1)return true;
      const r=p&&p.querySelector(".wf");return !!(r&&p.clientHeight<r.offsetHeight+14);};
    // …but never below a readable size: a short tile shows just the current year, past years a scroll away
    const minC=Math.min(c,18);
    while(c>minC&&tooTall()){c=Math.max(minC,c-2);draw(c);}
    // too short even then: drop the month letters (cells still name their month on hover), pin the current
    // year and let the past years scroll under it
    const all=tooTall();if(all){draw(c,true);wrap().classList.add("scrollall");}
    // a scrollbar that takes up room (not an overlay one) narrows the past rows: shrink to match
    const p=pastEl();if(!all&&p&&p.scrollWidth>p.clientWidth+1){c=Math.max(6,c-(p.scrollWidth-p.clientWidth)/12);draw(c);}
    const p2=pastEl(),leg=el.querySelector(".wlegend");
    const sc=all?wrap():p2;
    if(sc){const fade=()=>sc.classList.toggle("more",sc.scrollTop+sc.clientHeight<sc.scrollHeight-2);fade();sc.onscroll=fade;}
    if(!all&&p2&&leg&&p2.scrollHeight>p2.clientHeight+1)
      leg.insertAdjacentHTML("beforeend",`<span class="wmore">Scroll for earlier years</span>`);
  }
  el.onclick=e=>{if(DASH_EDIT&&el.closest("#dashCharts"))return;const t=e.target.closest(".wf[data-k]");if(!t||t.classList.contains("future"))return;
    const cc=cells[t.dataset.k],[y,m]=t.dataset.k.split("-");
    showBarBooks(`${MON[+m-1]} ${y} · ${started?"started":"finished"}`,cc?cc.books:[]);};
  return null;
}

/* --- tile: this year vs. your average (cumulative) --- */
function renderYearVsAvg(el,inst,ctx){
  const o=inst.opts, val=metricVal(o), now=new Date(), CY=now.getFullYear();
  const doy=(y,m,d)=>Math.min(364,Math.round((new Date(y,m-1,d)-new Date(y,0,1))/864e5));
  const by={};
  finishedBooks().forEach(b=>{const s=String(b.dateFinished);if(s.length<10)return;const y=+s.slice(0,4);
    (by[y]=by[y]||new Array(365).fill(0))[doy(y,+s.slice(5,7),+s.slice(8,10))]+=val(b);});
  const cum=a=>{let s=0;return a.map(v=>s+=v);};
  const past=Object.keys(by).map(Number).filter(y=>y<CY).sort((a,b)=>a-b), pc=past.map(y=>cum(by[y]));
  const today=doy(CY,now.getMonth()+1,now.getDate()), days=[...Array(365).keys()];
  const pct=(d,p)=>{const v=pc.map(a=>a[d]).sort((a,b)=>a-b);if(!v.length)return null;
    const i=(v.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return v[lo]+(v[hi]-v[lo])*(i-lo);};
  const pts=f=>days.map(d=>({x:d,y:f(d)}));
  const cur=cum(by[CY]||new Array(365).fill(0));
  const avgNow=pc.length?pc.reduce((s,a)=>s+a[today],0)/pc.length:null;
  const show=v=>o.metric==="words"?fmtK(Math.round(v)):fmt(Math.round(v));
  const C=tileColor(o)?{...ctx.C,blue:tileColor(o)}:ctx.C, muted=cssVar("--muted");
  el.innerHTML=`<div class="wleg"><span><i style="background:${C.blue}"></i>This year: <b>${show(cur[today])}</b></span>`+
    (pc.length?`<span><i style="background:${muted}"></i>Average by today: <b>${show(avgNow)}</b></span>`+
    `<span><i class="band" style="background:${hexToRgba(C.blue,.18)}"></i>Middle half of ${past[0]}–${past[past.length-1]}</span>`:"")+
    (by[CY-1]?`<span><i class="dash" style="border-color:${C.mauve}"></i>${CY-1}</span>`:"")+`</div><div class="wplot"><canvas></canvas></div>`;
  const ds=[];
  if(pc.length){
    ds.push({label:"Upper quartile",data:pts(d=>pct(d,.75)),borderWidth:0,pointRadius:0,fill:"+1",backgroundColor:hexToRgba(C.blue,.18)});
    ds.push({label:"Lower quartile",data:pts(d=>pct(d,.25)),borderWidth:0,pointRadius:0,fill:false});
    ds.push({label:"Average",data:pts(d=>pc.reduce((s,a)=>s+a[d],0)/pc.length),borderColor:muted,borderWidth:1.5,pointRadius:0,fill:false});
  }
  if(by[CY-1]){const l=cum(by[CY-1]);ds.push({label:String(CY-1),data:pts(d=>l[d]),borderColor:C.mauve,borderWidth:1.2,borderDash:[5,4],pointRadius:0,fill:false});}
  ds.push({label:"This year",data:days.slice(0,today+1).map(d=>({x:d,y:cur[d]})),borderColor:C.blue,borderWidth:2.5,
    pointRadius:days.slice(0,today+1).map(d=>d===today?4:0),pointBackgroundColor:C.blue,fill:false});
  const monthStarts=MON.map((m,i)=>doy(2025,i+1,1));
  const dayLabel=d=>{const t=new Date(2025,0,1+Math.round(d));return MON[t.getMonth()]+" "+t.getDate();};
  return new Chart(el.querySelector("canvas"),{type:"line",data:{datasets:ds},
    options:{maintainAspectRatio:false,parsing:false,normalized:true,interaction:{mode:"index",intersect:false},
      plugins:{legend:{display:false},tooltip:{filter:i=>!/quartile/.test(i.dataset.label),
        callbacks:{title:i=>i.length?dayLabel(i[0].parsed.x):"",label:c=>`${c.dataset.label}: ${show(c.parsed.y)}`}}},
      scales:{x:{type:"linear",min:0,max:364,grid:{display:false},
          afterBuildTicks:a=>{a.ticks=monthStarts.map(v=>({value:v}));},
          ticks:{color:muted,autoSkip:true,maxRotation:0,callback:v=>MON[monthStarts.indexOf(v)]||""}},
        y:{beginAtZero:true,grid:{color:hexToRgba(muted,.15)},border:{display:false},ticks:{color:muted,maxTicksLimit:5,callback:v=>show(v)}}}}});
}

/* --- tile: highlights per book (scrolls inside its tile when the list is longer than the tile) --- */
function renderHlBooks(el,inst,ctx){
  const o=inst.opts, g={};
  HL.forEach(h=>{if(o.count==="fav"&&!h.fav)return;const k=h.key||normTitle(h.title);
    (g[k]=g[k]||{title:h.title||k,items:[]}).items.push(h);});
  let rows=Object.values(g).sort((a,b)=>b.items.length-a.items.length||a.title.localeCompare(b.title));
  if(o.top!=="all")rows=rows.slice(0,+o.top);
  if(!rows.length){el.innerHTML=`<div class="wempty">No ${o.count==="fav"?"favorite ":""}highlights yet.</div>`;return null;}
  const need=rows.length*30+24;
  el.innerHTML=`<div class="wscroll"><div class="wlist" style="height:max(100%,${need}px)"><canvas></canvas></div></div>`;
  const short=s=>String(s).split(":")[0].trim();   // drop the subtitle; long titles wrap (full title in the tooltip)
  return new Chart(el.querySelector("canvas"),{type:"bar",
    data:{labels:rows.map(r=>short(r.title)),datasets:[{data:rows.map(r=>r.items.length),backgroundColor:tileColor(o)||ctx.C.teal,borderRadius:4,maxBarThickness:18}]},
    options:{indexAxis:"y",maintainAspectRatio:false,layout:{padding:{right:34}},
      onClick:(e,els)=>{if(els&&els.length){const r=rows[els[0].index];showHlItems(r.title,r.items);}},
      onHover:(e,els)=>{e.native.target.style.cursor=els.length?"pointer":"default";},
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")},
        tooltip:{callbacks:{title:i=>rows[i[0].dataIndex].title,label:c=>`${c.parsed.x} highlight${c.parsed.x===1?"":"s"}`}}},
      scales:{x:ctx.valAxis,y:wrapYAxis(ctx)}},
    plugins:[barLabels]});
}
function showHlItems(title,items){
  document.getElementById("hlWinTitle").textContent=`${title} — ${items.length} highlight${items.length!==1?"s":""}`;
  document.getElementById("hlWinBody").innerHTML=hlItemsHtml(items);
  const w=document.getElementById("hlWindow");
  Object.assign(w.style,{left:"50%",top:"90px",transform:"translateX(-50%)",width:"480px",height:"540px",position:"fixed",margin:"0",display:"flex"});
}

/* --- edit mode: reorder (drag), resize (corner grip, snaps to columns and rows), change / duplicate / remove --- */
let DASH_JUST_DRAGGED=false;   // a drag or resize ends with a click: don't treat it as "open the editor"
function justDragged(){DASH_JUST_DRAGGED=true;setTimeout(()=>{DASH_JUST_DRAGGED=false;},50);}
(function wireDashboard(){
  const host=document.getElementById("dashCharts");
  document.getElementById("dashEditBtn").onclick=()=>{DASH_EDIT=!DASH_EDIT;if(!DASH_EDIT)DASH_SEL=null;renderDashboard();};
  document.getElementById("dashZoomBtn").onclick=()=>{DASH_ZOOM=DASH_ZOOM==="overview"?"full":"overview";
    try{localStorage.setItem("rlDashZoom",DASH_ZOOM);}catch(e){}renderDashboard();focusSel(false);};
  // select a tile (click or Tab focus) so the keyboard can move it
  host.addEventListener("focusin",e=>{if(!DASH_EDIT)return;const c=e.target.closest(".wcard[data-wid]");if(c&&c===e.target)selectTile(c.dataset.wid);});
  host.addEventListener("pointerdown",e=>{if(!DASH_EDIT||e.target.closest("button,.wgrip"))return;
    const c=e.target.closest(".wcard[data-wid]");if(c){selectTile(c.dataset.wid);c.focus({preventScroll:true});}},true);
  document.addEventListener("keydown",dashKey);
  document.getElementById("dashAddBtn").onclick=()=>openWidgetPicker();
  host.addEventListener("click",e=>{
    if(DASH_EDIT&&!e.target.closest(".wcard")){DASH_SEL=null;host.querySelectorAll(".wsel").forEach(x=>x.classList.remove("wsel"));}
    const b=e.target.closest("[data-wact]");
    if(!b){if(!DASH_EDIT||DASH_JUST_DRAGGED||e.target.closest("button,a,input,select,.wgrip"))return;
      const c=e.target.closest(".wcard[data-wid]"),t=c&&findWidget(c.dataset.wid);if(t){selectTile(t.id);openWidgetEditor(t);}return;}
    const card=b.closest(".wcard"),ws=getDash().widgets,i=ws.findIndex(x=>x.id===card.dataset.wid);if(i<0)return;
    if(b.dataset.wact==="edit")openWidgetEditor(ws[i]);
    else if(b.dataset.wact==="dup"){ws.splice(i+1,0,{...ws[i],id:wid(),opts:{...ws[i].opts}});saveDash();renderDashboard();}
    else if(b.dataset.wact==="remove")removeTile(ws[i].id);
  });
  // Reorder with pointer events (not HTML5 drag-and-drop: the Mac app's window intercepts those, and iPad touch
  // doesn't support them well). Mouse: drag anywhere on a tile. Touch: drag by the tile's title bar so the page still scrolls.
  host.addEventListener("pointerdown",e=>{
    if(!DASH_EDIT||e.button>0)return;
    if(e.target.closest("button,select,input,.wgrip"))return;
    const card=e.target.closest(".wcard[data-wid]");if(!card)return;
    if(e.pointerType!=="mouse"&&!e.target.closest(".whead"))return;
    const sx=e.clientX,sy=e.clientY;let started=false,drop=null,scrollT=null;
    // Drop targets: the left/right half of a tile (insert beside it), or the top/bottom edge of a row,
    // or the gap between rows (insert above/below that whole row). A line shows where the tile will land.
    const line=document.createElement("div");line.className="drop-line";line.hidden=true;host.appendChild(line);
    const clear=()=>{host.querySelectorAll(".drop-before,.drop-after").forEach(x=>x.classList.remove("drop-before","drop-after"));line.hidden=true;};
    const others=()=>[...host.querySelectorAll(".wcard[data-wid]")].filter(c=>c!==card).map(c=>({c,r:c.getBoundingClientRect()}));
    const showLine=y=>{const hr=host.getBoundingClientRect();line.style.top=(y-hr.top-2)+"px";line.hidden=false;};
    const pick=(x,y)=>{
      const os=others();if(!os.length)return null;
      const hit=os.find(o=>x>=o.r.left&&x<=o.r.right&&y>=o.r.top&&y<=o.r.bottom);
      // in a gap: use the nearest tile
      const t=hit||os.reduce((b,o)=>{const dx=Math.max(o.r.left-x,0,x-o.r.right),dy=Math.max(o.r.top-y,0,y-o.r.bottom),d=dx*dx+dy*dy;return !b||d<b.d?{...o,d}:b;},null);
      const row=os.filter(o=>Math.abs(o.r.top-t.r.top)<4), ids=getDash().widgets.map(w=>w.id), idx=o=>ids.indexOf(o.c.dataset.wid);
      const first=row.reduce((a,b)=>idx(a)<idx(b)?a:b), last=row.reduce((a,b)=>idx(a)>idx(b)?a:b);
      const rowTop=Math.min(...row.map(o=>o.r.top)), rowBot=Math.max(...row.map(o=>o.r.bottom));
      const full=t.r.width>=host.clientWidth*.9, edge=full?t.r.height/2:Math.min(30,t.r.height*.28);
      if(y<t.r.top+edge)return {id:first.c.dataset.wid,after:false,line:rowTop-7};
      if(y>t.r.bottom-edge)return {id:last.c.dataset.wid,after:true,line:rowBot+7};
      return {id:t.c.dataset.wid,after:x>t.r.left+t.r.width/2,el:t.c};
    };
    const move=ev=>{
      if(!started){if(Math.hypot(ev.clientX-sx,ev.clientY-sy)<6)return;
        started=true;card.classList.add("dragging");try{card.setPointerCapture(e.pointerId);}catch(_){}}
      ev.preventDefault();
      card.style.transform=`translate(${ev.clientX-sx}px,${ev.clientY-sy}px)`;
      clear();drop=pick(ev.clientX,ev.clientY);
      if(drop){if(drop.el)drop.el.classList.add(drop.after?"drop-after":"drop-before");else showLine(drop.line);}
      clearInterval(scrollT);const edge=70;           // auto-scroll near the top/bottom of the window
      if(ev.clientY<edge)scrollT=setInterval(()=>window.scrollBy(0,-14),16);
      else if(ev.clientY>window.innerHeight-edge)scrollT=setInterval(()=>window.scrollBy(0,14),16);
    };
    const end=()=>{
      document.removeEventListener("pointermove",move);document.removeEventListener("pointerup",end);document.removeEventListener("pointercancel",end);
      clearInterval(scrollT);clear();line.remove();card.classList.remove("dragging");card.style.transform="";
      if(started)justDragged();
      if(!started||!drop)return;
      const ws=getDash().widgets,from=ws.findIndex(x=>x.id===card.dataset.wid);const [m]=ws.splice(from,1);
      ws.splice(ws.findIndex(x=>x.id===drop.id)+(drop.after?1:0),0,m);DASH_SEL=m.id;saveDash();renderDashboard();
    };
    document.addEventListener("pointermove",move,{passive:false});document.addEventListener("pointerup",end);document.addEventListener("pointercancel",end);
  });
  host.addEventListener("pointerdown",e=>{
    const g=e.target.closest(".wgrip");if(!g)return;e.preventDefault();
    const card=g.closest(".wcard"),inst=findWidget(card.dataset.wid);
    const cs=getComputedStyle(host), gap=parseFloat(cs.columnGap)||TILE_GAP, cols=cs.gridTemplateColumns.split(" ").length;
    const colW=(host.getBoundingClientRect().width-gap*(cols-1))/cols, r0=card.getBoundingClientRect();
    const rowH=parseFloat(cs.gridAutoRows)||TILE_ROW, rgap=parseFloat(cs.rowGap)||gap;
    let w=inst.w,h=inst.h;try{g.setPointerCapture(e.pointerId);}catch(_){}
    const badge=document.createElement("div");badge.className="wsizebadge";badge.textContent=`${w} × ${h}`;card.appendChild(badge);
    const move=ev=>{
      if(cols>1)w=Math.max(1,Math.min(cols,Math.round((ev.clientX-r0.left+gap)/(colW+gap))));
      h=Math.max(TILE_MIN_H,Math.min(TILE_MAX_H,Math.round((ev.clientY-r0.top+rgap)/(rowH+rgap))));
      card.style.gridColumn=`span ${w}`;card.style.gridRow=`span ${h}`;badge.textContent=`${w} × ${h}`;
      const c=charts[inst.id];if(c)c.resize();};
    const up=()=>{justDragged();g.removeEventListener("pointermove",move);inst.w=w;inst.h=h;DASH_SEL=inst.id;saveDash();renderDashboard();};
    g.addEventListener("pointermove",move);g.addEventListener("pointerup",up,{once:true});
  });
})();

/* --- keyboard layout editing: select a tile, then arrows move it, Shift+arrows resize it --- */
function selectTile(id){DASH_SEL=id;document.querySelectorAll("#dashCharts .wcard").forEach(c=>c.classList.toggle("wsel",c.dataset.wid===id));}
function focusSel(scroll){if(!DASH_SEL)return;const c=document.querySelector(`#dashCharts [data-wid="${DASH_SEL}"]`);
  if(c){c.focus({preventScroll:true});if(scroll!==false)c.scrollIntoView({block:"nearest"});}}
// The tile drawn directly above/below the selected one (most horizontal overlap, nearest row); its index, or -1.
function tileToward(dir){
  const cards=[...document.querySelectorAll("#dashCharts .wcard[data-wid]")],me=cards.find(c=>c.dataset.wid===DASH_SEL);if(!me)return -1;
  const r=me.getBoundingClientRect(),cx=r.left+r.width/2;let best=null,bd=1e9;
  cards.forEach(c=>{if(c===me)return;const q=c.getBoundingClientRect();
    if(dir<0?q.bottom>r.top+4:q.top<r.bottom-4)return;
    const dy=dir<0?r.top-q.bottom:q.top-r.bottom, dx=cx<q.left?q.left-cx:cx>q.right?cx-q.right:0, d=dy*4+dx;
    if(d<bd){bd=d;best=c;}});
  return best?getDash().widgets.findIndex(x=>x.id===best.dataset.wid):-1;
}
function dashKey(e){
  if(!DASH_EDIT||!DASH_SEL||!isBoardView())return;
  if(document.getElementById("widgetOverlay").classList.contains("open"))return;
  if(e.target.closest&&e.target.closest("input,select,textarea,[contenteditable]"))return;
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  const ws=getDash().widgets,i=ws.findIndex(x=>x.id===DASH_SEL);if(i<0)return;const t=ws[i];
  const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},a=arrows[e.key];
  let changed=false;
  if(a&&e.shiftKey){             // resize
    const w=Math.max(1,Math.min(4,t.w+a[0])),h=Math.max(TILE_MIN_H,Math.min(TILE_MAX_H,t.h+a[1]));
    if(w!==t.w||h!==t.h){t.w=w;t.h=h;changed=true;}
  }else if(a&&a[0]){             // move earlier/later in the layout
    const j=i+a[0];if(j>=0&&j<ws.length){ws.splice(i,1);ws.splice(j,0,t);changed=true;}
  }else if(a){                   // move up/down: take the place of the tile drawn above/below
    let j=tileToward(a[1]);if(j>=0){ws.splice(i,1);if(j>i)j--;ws.splice(a[1]>0?j+1:j,0,t);changed=true;}
    else if(a[1]<0&&i>0){ws.splice(i,1);ws.unshift(t);changed=true;}
    else if(a[1]>0&&i<ws.length-1){ws.splice(i,1);ws.push(t);changed=true;}
  }else if(e.key==="Delete"||e.key==="Backspace"){e.preventDefault();removeTile(t.id);return;}
  else if(e.key==="Enter"){e.preventDefault();openWidgetEditor(t);return;}
  else if(e.key==="Escape"){DASH_SEL=null;selectTile(null);document.activeElement&&document.activeElement.blur();return;}
  else return;
  e.preventDefault();
  if(changed){saveDash();renderDashboard();focusSel();}
}

/* --- tile picker & editor (one modal): choose content, its options, and the tile's size --- */
let wpCharts=[], wpState=null;
function wpClear(){wpCharts.forEach(c=>{try{c.destroy();}catch(e){}});wpCharts=[];}
function closeWidgetPicker(){const recolor=wpState&&wpState.catChanged;wpClear();wpState=null;document.getElementById("widgetOverlay").classList.remove("open");
  if(recolor){if(typeof render==="function")render();if(isBoardView())renderDashboard();}}
// "Add or remove tiles": your current tiles (each with its own ✕), then a gallery with live previews to add more.
function tileLabel(t){const def=t.type&&WIDGETS[t.type];
  if(!def)return "Empty tile";
  const d=document.createElement("div");d.innerHTML=def.title(t.opts);d.querySelectorAll(".cardsub").forEach(x=>x.remove());
  return d.textContent.trim()||def.name;}
function wpOnDash(type){return getDash().widgets.filter(x=>(x.type||"")===type).length;}
function wpMineHtml(){
  const ws=getDash().widgets;
  return `<div class="wp-sec">${dashRoot().pages.length>1?`On “${escapeHtml(getDash().name)}”`:`On ${BOARD_INFO[BOARD].where}`} <span class="wp-count">${ws.length} tile${ws.length===1?"":"s"}</span></div>`+
    (ws.length?`<ol class="wp-mine">${ws.map(t=>`<li><span class="wp-mname">${escapeHtml(tileLabel(t))}</span><span class="wp-msize">${t.w}×${t.h}</span>`+
      `<button class="wp-x" data-rmid="${t.id}" title="Remove this tile" aria-label="Remove ${escapeHtml(tileLabel(t))}">✕</button></li>`).join("")}</ol>`
      :`<p class="wp-help">No tiles yet.</p>`);
}
function wpCell(type,inner,cls){const n=wpOnDash(type);
  return `<div class="wp-cell${n?" on":""}" data-cell="${type}"><button class="wp-tile${cls||""}" data-type="${type}">${inner}</button>`+
    `<span class="wp-mark">${n?`<span class="wp-on">${n>1?n+" on dashboard":"On dashboard"}</span>`:""}</span></div>`;}
function wpRefresh(){   // after a remove/undo while the menu is open: update the list and the badges in place
  const mine=document.getElementById("wpMine");if(!mine)return;
  mine.innerHTML=wpMineHtml();
  document.querySelectorAll("#wpBody .wp-cell").forEach(c=>{const fresh=document.createElement("div");
    fresh.innerHTML=wpCell(c.dataset.cell,"");const f=fresh.firstChild;
    c.classList.toggle("on",f.classList.contains("on"));c.querySelector(".wp-mark").innerHTML=f.querySelector(".wp-mark").innerHTML;});
}
function openWidgetPicker(){
  wpClear();wpState=null;
  document.getElementById("wpTitle").textContent="Add or remove tiles";
  document.getElementById("wpFoot").style.display="none";
  const ctx=dashCtx(),body=document.getElementById("wpBody");
  const mine=BOARD_INFO[BOARD].group, groups=Object.keys(WIDGET_GROUPS).sort((a,b)=>(b===mine)-(a===mine));
  body.innerHTML=`<div id="wpMine">${wpMineHtml()}</div><div class="wp-sec">Add a tile <span class="wp-count">click one to add it</span></div>`+
    groups.map((g,gi)=>`<div class="wp-group">${WIDGET_GROUPS[g]}</div><div class="wp-grid">`+
      (gi===0?wpCell("",`<span class="wp-name">Empty tile</span><span class="wp-desc">Place and size it now, choose what it shows later</span>
      <span class="wbody wp-prev"><span class="wp-blank">＋</span></span>`," wp-empty"):"")+
      Object.entries(WIDGETS).filter(([k,d])=>(d.group||"reading")===g&&tileFeatureOn(k)).map(([k,d])=>wpCell(k,`<span class="wp-name">${d.name}</span><span class="wp-desc">${d.desc}</span><span class="wbody wp-prev"></span>`)).join("")+`</div>`).join("");
  document.getElementById("widgetOverlay").classList.add("open");
  body.querySelectorAll(".wp-tile:not(.wp-empty)").forEach(t=>{const c=drawWidget(t.querySelector(".wp-prev"),newTile(t.dataset.type),ctx);if(c)wpCharts.push(c);});
}
// Remove one tile; the message offers Undo, which puts it back in the same place with the same size and options.
function removeTile(id){
  const ws=getDash().widgets,i=ws.findIndex(x=>x.id===id);if(i<0)return;
  const page=getDash(),[gone]=ws.splice(i,1);saveDash();renderDashboard();wpRefresh();
  toastUndo(`Removed “${tileLabel(gone)}”`,()=>{
    const w=page.widgets;if(w.some(x=>x.id===gone.id))return;setPage(page.id);
    w.splice(Math.min(i,w.length),0,gone);saveDash();renderDashboard();wpRefresh();toast("Tile restored");});
}
let undoT=null;
function toastUndo(msg,undo){
  const t=document.getElementById("toast");clearTimeout(toastT);clearTimeout(undoT);
  t.innerHTML="";const span=document.createElement("span");span.textContent=msg;
  const b=document.createElement("button");b.className="toast-undo";b.textContent="Undo";
  b.onclick=()=>{clearTimeout(undoT);t.classList.remove("show","undo");undo();};
  t.append(span,b);t.classList.add("show","undo");
  undoT=setTimeout(()=>t.classList.remove("show","undo"),8000);
}
// tile = existing tile to edit (content + size), or a new draft from the gallery
function openWidgetEditor(tile,isNew){
  wpClear();
  wpState={draft:{...tile,opts:{...tile.opts}},isNew:!!isNew,place:isNew?(DASH_SEL&&DASH_EDIT?"after:"+DASH_SEL:"top"):null,order:{}};
  document.getElementById("wpTitle").textContent=isNew?"Add a tile":"Edit tile";
  document.getElementById("wpOk").textContent=isNew?"Add to dashboard":"Save";
  document.getElementById("wpFoot").style.display="";
  document.getElementById("widgetOverlay").classList.add("open");
  wpForm();
}
// full display order of a reorderable list: chosen items in their saved order, then the rest in catalog order
function wpOrder(f){
  const d=wpState.draft;
  if(!wpState.order[f.k]){const on=String(d.opts[f.k]||"").split(",").filter(v=>f.multi.some(m=>m[0]===v));
    wpState.order[f.k]=[...on,...f.multi.map(m=>m[0]).filter(v=>!on.includes(v))];}
  return wpState.order[f.k];
}
function wpMultiHtml(f){
  const d=wpState.draft,on=new Set(String(d.opts[f.k]||"").split(",")),ord=wpOrder(f),lab=Object.fromEntries(f.multi);
  return `<ol class="wp-order" data-multi="${f.k}">${ord.map((v,i)=>`<li class="wp-orow${on.has(v)?" on":""}" data-v="${v}">`+
    `<span class="wp-handle" title="Drag to reorder" aria-hidden="true">⋮⋮</span>`+
    `<label class="wp-check"><input type="checkbox" value="${v}"${on.has(v)?" checked":""}> ${lab[v]}</label>`+
    `<button class="wp-mv" data-mv="-1" title="Move up" aria-label="Move ${lab[v]} up"${i===0?" disabled":""}>↑</button>`+
    `<button class="wp-mv" data-mv="1" title="Move down" aria-label="Move ${lab[v]} down"${i===ord.length-1?" disabled":""}>↓</button></li>`).join("")}</ol>`;
}
function wpMultiCommit(k){   // checked items, in display order
  const ol=document.querySelector(`#wpBody .wp-order[data-multi="${k}"]`);
  const on=new Set([...ol.querySelectorAll("input:checked")].map(i=>i.value));
  wpState.draft.opts[k]=wpState.order[k].filter(v=>on.has(v)).join(",");
}
function wpColorHtml(f){
  const cur=wpState.draft.opts[f.k]||"",hex=/^#/.test(cur)?cur:"";
  return `<div class="wp-swatches" data-color="${f.k}"><button class="wp-sw auto${cur?"":" on"}" data-val="" title="Theme default">Auto</button>`+
    CPP_SWATCHES.map(n=>`<button class="wp-sw${cur==="cat:"+n?" on":""}" data-val="cat:${n}" title="${n}" aria-label="${n}" style="background:${cssVar("--"+n)}"></button>`).join("")+
    `<label class="wp-sw custom${hex?" on":""}" title="Pick any color"${hex?` style="background:${hex}"`:""}><input type="color" value="${hex||"#888888"}" aria-label="Custom color"></label></div>`;
}
function toHex(c){c=String(c||"").trim();if(/^#[0-9a-f]{6}$/i.test(c))return c.toLowerCase();
  if(/^#[0-9a-f]{3}$/i.test(c))return "#"+[...c.slice(1)].map(x=>x+x).join("").toLowerCase();
  const m=c.match(/\d+/g);return m&&m.length>=3?"#"+m.slice(0,3).map(n=>(+n).toString(16).padStart(2,"0")).join(""):"#888888";}
// which categories a categorical chart is coloring right now
function catsFor(type,opts){
  if(type==="modelShare")return (SHARE_KEYS[(opts||{}).compare]||SHARE_KEYS.genre)();
  if(type==="modelFit"){const o={...(opts||{})};
    const m=modelPts(o);return m.cb==="topic"?[]:m.cats.slice(0,40);}
  const list=dashCtx().list,count=(f)=>{const m={};list.forEach(b=>{const k=f(b);if(k)m[k]=(m[k]||0)+1;});return Object.entries(m).sort((a,b)=>b[1]-a[1]).map(e=>e[0]);};
  if(type==="genre")return ["Fiction","Nonfiction",...count(b=>(b.genre==="Fiction"||b.genre==="Nonfiction")&&(b.subgenre||"(unspecified)"))];
  if(type==="gender")return count(b=>b.gender);
  if(type==="region")return count(b=>b.region);
  if(type==="sub")return count(b=>b.subgenre).slice(0,8);
  return [];
}
function wpCatColorsHtml(type,opts){
  const ov=getCatColors();
  return `<div class="wp-catcols">${catsFor(type,opts).map(n=>`<label class="wp-catcol"><input type="color" data-cat="${escapeHtml(n)}" value="${toHex(catColor(n))}">`+
    `<span>${escapeHtml(n)}</span>${ov[n]?`<button class="wp-catreset" data-catreset="${escapeHtml(n)}" title="Back to the default color">↺</button>`:""}</label>`).join("")}</div>`;
}
function wpForm(){
  const d=wpState.draft, def=d.type&&WIDGETS[d.type], opts=(def&&def.opts)||[];
  const sel=(k,label,choices,cur)=>`<div class="field"><label>${label}</label><select data-k="${k}">${choices.map(([v,l])=>
    `<option value="${v}"${String(cur)===String(v)?" selected":""}>${l}</option>`).join("")}</select></div>`;
  const preset=presetOf(d.w,d.h), body=document.getElementById("wpBody"), keep=body.scrollTop;
  body.innerHTML=`<div class="wp-stage"><div class="wp-scale"><div class="card wcard wp-preview${d.w===1?" w1":""}" data-type="${d.type||""}">`+
      `<div class="whead"><h3 id="wpPrevTitle"></h3></div><div class="wbody" id="wpPrev"></div></div></div></div>`+
    `<p class="wp-desc wp-about">${def?def.desc:"An empty tile keeps its place and size until you choose what it shows."}</p>`+
    `<div class="wp-sec">Content</div><div class="wp-form">`+
    `<div class="field"><label>Shows</label><select data-k="type"><option value=""${d.type?"":" selected"}>Nothing yet (empty tile)</option>`+
      Object.keys(WIDGET_GROUPS).sort((a,b)=>(b===BOARD_INFO[BOARD].group)-(a===BOARD_INFO[BOARD].group)).map(g=>
        `<optgroup label="${WIDGET_GROUPS[g]}">`+Object.entries(WIDGETS).filter(([,x])=>(x.group||"reading")===g).map(([k,x])=>
          `<option value="${k}"${d.type===k?" selected":""}>${x.name}</option>`).join("")+`</optgroup>`).join("")+`</select></div>`+
    opts.filter(f=>f.choices).map(f=>{const ch=typeof f.choices==="function"?f.choices(d.opts):f.choices;
      return sel("o."+f.k,f.label,ch,ch.some(c=>c[0]===d.opts[f.k])?d.opts[f.k]:ch[0][0]);}).join("")+
    (!wpState.isNew&&dashRoot().pages.length>1?sel("page","Page",dashRoot().pages.map(p=>[p.id,p.name]),wpState.page||getDash().id):"")+`</div>`+
    opts.filter(f=>f.multi).map(f=>`<div class="field wp-multi"><label>${f.label} <span class="wp-note">check to show · drag ⋮⋮ or use ↑ ↓ to reorder</span></label>${wpMultiHtml(f)}</div>`).join("")+
    opts.filter(f=>f.color).map(f=>`<div class="field wp-multi"><label>${f.label}</label>${wpColorHtml(f)}</div>`).join("")+
    (def&&def.catColors&&catsFor(d.type,d.opts).length?`<div class="field wp-multi"><label>Colors <span class="wp-note">used in every chart and the Library</span></label>${wpCatColorsHtml(d.type,d.opts)}</div>`:"")+
    `<div class="wp-sec">Size and place</div><div class="wp-form">`+
    sel("preset","Size",[...TILE_PRESETS.map(p=>[p[0],`${p[1]} (${p[2]}×${p[3]})`]),...(preset==="custom"?[["custom",`Custom (${d.w}×${d.h})`]]:[])],preset)+
    sel("w","Width",[[1,"1 column"],[2,"2 columns"],[3,"3 columns"],[4,"4 columns (full)"]],d.w)+
    sel("h","Height",[...Array(TILE_MAX_H-TILE_MIN_H+1).keys()].map(i=>[i+TILE_MIN_H,`${i+TILE_MIN_H} row${i+TILE_MIN_H>1?"s":""}`]),d.h)+
    (wpState.isNew?sel("place","Place it",[["top","At the top"],...getDash().widgets.map((t,n)=>["after:"+t.id,`After ${n+1}. ${tileLabel(t)}`]),["end","At the bottom"]],wpState.place):"")+
    `</div>`;
  body.scrollTop=keep;
  wpPreview();
}
// The preview is drawn at the tile's real size on this screen, then scaled down to fit the window.
function wpPreview(){
  if(!wpState)return;wpClear();
  const d=wpState.draft,def=d.type&&WIDGETS[d.type],el=document.getElementById("wpPrev");if(!el)return;
  const card=el.closest(".wp-preview"),scaler=card.parentElement,stage=scaler.parentElement;
  const host=document.getElementById("dashCharts"),phone=matchMedia("(max-width:760px)").matches;
  const gw=(host&&host.clientWidth)||960,cs=host?getComputedStyle(host):null,gap=cs?parseFloat(cs.columnGap)||TILE_GAP:TILE_GAP;
  const w=phone?gw:((gw-3*gap)/4)*d.w+(d.w-1)*gap, h=d.h*TILE_ROW+(d.h-1)*TILE_GAP;
  card.style.width=w+"px";card.style.height=h+"px";card.classList.toggle("w1",d.w===1);card.dataset.type=d.type||"";
  document.getElementById("wpPrevTitle").innerHTML=def?def.title(d.opts):"Empty tile";
  el.innerHTML=def?"":`<div class="wempty">Choose what this tile shows below.</div>`;
  if(def){const c=drawWidget(el,d,dashCtx());if(c)wpCharts.push(c);}
  if(phone&&d.type==="stats"){card.style.height="auto";el.firstElementChild&&(el.firstElementChild.style.height="auto");}
  const sc=getComputedStyle(stage), avail=stage.clientWidth-parseFloat(sc.paddingLeft)-parseFloat(sc.paddingRight)-2, maxH=Math.max(170,Math.min(380,window.innerHeight*0.38));
  const realH=card.offsetHeight, s=Math.min(1,avail/w,maxH/realH);
  scaler.style.transform=`scale(${s})`;scaler.style.width=w+"px";stage.style.height=(realH*s+2)+"px";
  stage.dataset.scale=s<0.999?`Preview · ${Math.round(s*100)}%`:"Preview";
}
(function wirePicker(){
  const ov=document.getElementById("widgetOverlay"), body=document.getElementById("wpBody");
  document.getElementById("wpClose").onclick=closeWidgetPicker;
  document.getElementById("wpCancel").onclick=closeWidgetPicker;
  ov.addEventListener("click",e=>{if(e.target===ov){closeWidgetPicker();return;}
    const x=e.target.closest(".wp-x");if(x){removeTile(x.dataset.rmid);return;}
    const t=e.target.closest(".wp-tile");if(t){openWidgetEditor(newTile(t.dataset.type||null),true);return;}
    if(!wpState)return;
    const mv=e.target.closest(".wp-mv");
    if(mv){const li=mv.closest(".wp-orow"),k=li.parentElement.dataset.multi,ord=wpState.order[k],i=ord.indexOf(li.dataset.v),j=i+(+mv.dataset.mv);
      if(j<0||j>=ord.length)return;ord.splice(i,1);ord.splice(j,0,li.dataset.v);wpMultiCommit(k);wpRefreshList(k,li.dataset.v,mv.dataset.mv);wpPreview();return;}
    const sw=e.target.closest(".wp-sw[data-val]");
    if(sw){const k=sw.parentElement.dataset.color;wpState.draft.opts[k]=sw.dataset.val;
      sw.parentElement.querySelectorAll(".wp-sw").forEach(b=>b.classList.toggle("on",b===sw));
      const cu=sw.parentElement.querySelector(".custom");cu.style.background="";wpPreview();return;}
    const rs=e.target.closest("[data-catreset]");
    if(rs){e.preventDefault();const m=getCatColors();delete m[rs.dataset.catreset];saveCatColors(m);wpState.catChanged=true;wpForm();return;}
  });
  body.addEventListener("input",e=>{
    if(!wpState)return;
    const cc=e.target.closest(".wp-swatches .custom input");
    if(cc){const box=cc.closest(".wp-swatches"),k=box.dataset.color;wpState.draft.opts[k]=cc.value;
      box.querySelectorAll(".wp-sw").forEach(b=>b.classList.toggle("on",b.classList.contains("custom")));
      cc.parentElement.style.background=cc.value;clearTimeout(wpState.t);wpState.t=setTimeout(wpPreview,60);return;}
    const cat=e.target.closest("input[data-cat]");
    if(cat){const m=getCatColors();m[cat.dataset.cat]=cat.value;saveCatColors(m);wpState.catChanged=true;clearTimeout(wpState.t);wpState.t=setTimeout(wpPreview,60);}
  });
  body.addEventListener("change",e=>{
    if(!wpState)return;
    const ol=e.target.closest(".wp-order");
    if(ol){wpMultiCommit(ol.dataset.multi);e.target.closest(".wp-orow").classList.toggle("on",e.target.checked);wpPreview();return;}
    if(e.target.closest("input[data-cat]")){const rs=e.target.closest(".wp-catcol");if(rs&&!rs.querySelector("[data-catreset]"))wpForm();return;}
    const s=e.target.closest("select[data-k]");if(!s)return;const k=s.dataset.k,d=wpState.draft,def0=d.type&&WIDGETS[d.type];
    if(k==="type"){d.type=s.value||null;d.opts=defOpts(d.type);wpState.order={};
      if(wpState.isNew&&d.type){[d.w,d.h]=WIDGETS[d.type].size;}}   // a new tile takes the content's natural size; an existing one keeps its size
    else if(k.startsWith("o.")){d.opts[k.slice(2)]=s.value;   // options that change other choices or the color list redraw the form
      if(def0)def0.opts.forEach(f=>{if(typeof f.choices!=="function")return;const cs=f.choices(d.opts);   // keep dependent options valid
        if(cs.length&&!cs.some(c=>String(c[0])===String(d.opts[f.k])))d.opts[f.k]=cs[0][0];});
      if(def0&&(def0.catColors||def0.opts.some(f=>typeof f.choices==="function"))){wpForm();return;}}
    else if(k==="preset"){const p=TILE_PRESETS.find(p=>p[0]===s.value);if(p){d.w=p[2];d.h=p[3];}}
    else if(k==="w")d.w=+s.value;else if(k==="h")d.h=+s.value;
    else if(k==="place"){wpState.place=s.value;return;}
    else if(k==="page"){wpState.page=s.value;return;}
    if(k.startsWith("o."))wpPreview();else wpForm();});
  // drag ⋮⋮ to reorder a list (mouse or touch)
  body.addEventListener("pointerdown",e=>{
    const hd=e.target.closest(".wp-handle");if(!hd||!wpState)return;e.preventDefault();
    const li=hd.closest(".wp-orow"),ol=li.parentElement,k=ol.dataset.multi;li.classList.add("dragging");
    const move=ev=>{const rows=[...ol.children].filter(r=>r!==li);
      const after=rows.find(r=>{const b=r.getBoundingClientRect();return ev.clientY<b.top+b.height/2;});
      if(after)ol.insertBefore(li,after);else ol.appendChild(li);};
    const up=()=>{document.removeEventListener("pointermove",move);document.removeEventListener("pointerup",up);document.removeEventListener("pointercancel",up);
      li.classList.remove("dragging");wpState.order[k]=[...ol.children].map(r=>r.dataset.v);wpMultiCommit(k);wpRefreshList(k);wpPreview();};
    document.addEventListener("pointermove",move);document.addEventListener("pointerup",up);document.addEventListener("pointercancel",up);
  });
})();
function wpRefreshList(k,focusV,dir){
  const ol=document.querySelector(`#wpBody .wp-order[data-multi="${k}"]`);if(!ol)return;
  const f=WIDGETS[wpState.draft.type].opts.find(x=>x.k===k);
  const tmp=document.createElement("div");tmp.innerHTML=wpMultiHtml(f);ol.replaceWith(tmp.firstChild);
  if(focusV){const b=document.querySelector(`#wpBody .wp-order[data-multi="${k}"] .wp-orow[data-v="${focusV}"] .wp-mv[data-mv="${dir}"]`);if(b&&!b.disabled)b.focus();}
}
(function wireSave(){
  document.getElementById("wpOk").onclick=()=>{
    if(!wpState)return;const ws=getDash().widgets,d=wpState.draft;
    const added=wpState.isNew;
    if(added){const p=wpState.place||"top";let at=p==="end"?ws.length:0;
      if(p.startsWith("after:")){const k=ws.findIndex(x=>x.id===p.slice(6));at=k>=0?k+1:0;}
      ws.splice(at,0,d);if(DASH_EDIT)DASH_SEL=d.id;}
    else{const i=ws.findIndex(x=>x.id===d.id);
      const to=wpState.page&&wpState.page!==getDash().id&&dashRoot().pages.find(p=>p.id===wpState.page);
      if(to&&i>=0){ws.splice(i,1);to.widgets.unshift(d);const nm=to.name;closeWidgetPicker();saveDash();renderDashboard();toast(`Moved to “${nm}”`);return;}
      if(i>=0)ws[i]=d;}
    closeWidgetPicker();saveDash();renderDashboard();
    if(added){toast(`Added “${tileLabel(d)}”`);flashTile(d.id);}else if(DASH_EDIT)focusSel(false);
  };
  const reset=n=>{setBoardRoot(n,n==="model"?defaultModelBoard():defaultDash());
    try{localStorage.removeItem(BOARD_INFO[n].pageKey);}catch(e){}if(n===BOARD){DASH_CHECKED=null;dashRoot();}saveDash();
    if(currentView===n)renderDashboard();toast(`${BOARD_INFO[n].name} reset to the default tiles`);};
  document.getElementById("dashResetBtn").onclick=()=>reset("dashboard");
  document.getElementById("modelResetBtn").onclick=()=>reset("model");
})();
