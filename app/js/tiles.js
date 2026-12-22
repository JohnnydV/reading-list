/* ============ DASHBOARD TILES ============ */
// The dashboard is a grid of tiles: {id,w,h,type,opts}. w = columns (1–4), h = rows of TILE_ROW px (2–8).
// A tile's size and place are independent of what it shows: `type` picks the content (null = empty tile)
// and can be swapped without moving the tile. Saved in library.json (`dashboard`, v2) so the layout syncs
// between devices and is backed up with your data.
let DASH=null, DASH_EDIT=false, DASH_SEL=null;
// Two tile boards share this code and the same on-screen grid: the Dashboard and the Model tab.
// DASH is the root of the board on screen; the other board's root waits in BOARD_STORE.
let BOARD="dashboard";
const BOARD_INFO={dashboard:{name:"Dashboard",tabKey:"rlDashPage",where:"the Dashboard",group:"reading"},
  model:{name:"Model",tabKey:"rlModelPage",where:"the Model Page",group:"model"}};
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
const METRIC_OPT={k:"metric",label:"Measure",choices:[["books","Books"],["pages","Pages"],["words","Word count"]]};
const METRIC_NAME={books:"Books",pages:"Pages",words:"Word count"};
function metricVal(o){return b=>o.metric==="pages"?(b.pages||0):o.metric==="words"?wordsOf(b):1;}
function fillCanvas(el){el.innerHTML=`<div class="cfill"><canvas></canvas></div>`;return el.querySelector("canvas");}
const COLOR_OPT={k:"color",label:"Color",color:true};
function tileColor(o){return o&&o.color?resolveCatValue(o.color):"";}
// colorKey: single-color charts get a Color option that replaces that theme color; the rest are colored by category
// Per-year charts and the year table can also group books by when they were published.
const YEAR_ROWS=["read","pubDecade","pubYear"];
const YEAR_BY_OPT={k:"by",label:"Group by",choices:[["read","Year read"],["pubDecade","Decade published"],["pubYear","Year published"]]};
// Pages and word count: all at the finish date, or spread over each reading's days (books always count at the finish)
const SPREAD_OPT=also=>({k:"spread",label:"Count pages and words",choices:[["","At the finish date"],["days","Spread over reading dates"]],
  when:o=>o.metric!=="books"&&(!also||also(o))});
const BY_TITLE={pubDecade:"by decade published",pubYear:"by year published"};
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
      // only as many lines as fit the label's row, so neighbouring labels never overlap (the tooltip has the full name)
      const n=Math.max(1,this.getLabels().length),rowH=(this.height>40?this.height:this.chart.height-30)/n,most=Math.max(1,Math.min(3,Math.floor(rowH/(sz+3))));
      const maxW=Math.min(w*(frac||0.4)-10,(w-60)/2-14);   // Chart.js gives the label column at most half the width (less padding): wider is cut off
      const ls=wrapText(this.getLabelForValue(v),Math.max(60,maxW),`${sz}px ${fam}`,most);return ls.length===1?ls[0]:ls;}}};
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
const REG_SRC={k:"source",label:"Data",choices:()=>[["training","Project Gutenberg sample"],["mine",LIB_NAME||"My library"]]};
const MODEL_SRC={k:"source",label:"Data",choices:[["mine","My library"],["training","Project Gutenberg historical sample"]]};
const MODEL_COLOR={k:"colorBy",label:"Color by",choices:o=>o.source==="training"?[["topic","Topic"],["fiction","Fiction / Nonfiction"]]:[["subgenre","Subgenre"],["genre","Genre"]]};
const cap1=s=>s?s[0].toUpperCase()+s.slice(1):s, known=v=>v&&v!=="unknown"?v:null;   // books with no known value sit out that grouping
const ERR_GROUPS=[{k:"topic",label:"Topic",f:t=>cap1(t.g)},{k:"fiction",label:"Fiction or nonfiction",f:t=>t.f?"Fiction":"Nonfiction"},
  {k:"region",label:"Author region",f:t=>known(t.r)},{k:"gender",label:"Author gender",f:t=>known(t.gn)}];
const ORIENT_OPT={k:"orient",label:"Bars",choices:[["h","Horizontal"],["v","Vertical"]]};
const LEGEND_OPT={k:"legend",label:"Legend",choices:[["show","Show"],["hide","Hide"]]};
const SHARE_KEYS={genre:()=>BASE_CATS.genre,gender:()=>BASE_CATS.gender,region:()=>BASE_CATS.region};   // the Gutenberg sample only has the built-in categories
const SHARE_NAME={genre:"Genre mix",gender:"Author gender",region:"Region mix"};
// Stat ribbon: which numbers it can show. f(st) → [value, small note]
const STAT_DEFS=[
  {k:"books",label:"Books finished",f:st=>[fmt(st.books)]},
  {k:"words",label:"Word count",f:st=>[fmtK(st.words)]},
  {k:"pages",label:"Pages",f:st=>[fmt(st.pages)]},
  {k:"ppd",label:"Pages / day",f:st=>[st.pagesPerDay!=null?st.pagesPerDay.toFixed(1):"—"]},
  {k:"fic",label:"Fiction / Nonfiction",f:st=>[st.fiction+" / "+st.nonfiction]},
  {k:"avgpp",label:"Avg. pages per book",f:st=>[st.books?fmt(Math.round(st.pages/st.books)):"—"]},
  {k:"days",label:"Avg. days per book",f:st=>[st.avgDays!=null?st.avgDays.toFixed(1):"—"]},
  {k:"hl",label:"Highlights saved",f:st=>[fmt(st.hl)]},
  {k:"authors",label:"Different authors",f:st=>[fmt(st.authors)]},
];
const PERIODS={year:"Current year",last:"Last year","12m":"Last 12 months",all:"All years"};
// Year-by-year table columns
const YT_COLS=[
  {k:"books",label:"Books",f:bs=>fmt(bs.length)},
  {k:"words",label:"Word count",f:bs=>fmt(bs.reduce((s,b)=>s+wordsOf(b),0))},
  {k:"pages",label:"Pages",f:bs=>fmt(bs.reduce((s,b)=>s+(b.pages||0),0))},
  {k:"wpp",label:"Words per page",f:bs=>{const w=bs.reduce((s,b)=>s+wordsOf(b),0),p=bs.reduce((s,b)=>s+(b.pages||0),0);return p?Math.round(w/p):"—";}},
  {k:"fic",label:"Fiction",f:bs=>bs.filter(b=>b.genre==="Fiction").length},
  {k:"nonfic",label:"Nonfic",f:bs=>bs.filter(b=>b.genre==="Nonfiction").length},
  {k:"genders",label:"Author genders",gender:true},
  {k:"median",label:"Median pages",f:bs=>bs.length?fmt(median(bs.map(b=>b.pages||0))):"—"},
  {k:"hl",label:"Highlights",f:bs=>{const ks=new Set(bs.map(b=>normTitle(b.title||"")));return HL.filter(h=>ks.has(h.key||normTitle(h.title||""))).length;}},
];
// Highlight tiles: keep only highlights from titles with one genre, subgenre, author gender, region… (set under ⚙, not in the tile)
const HL_ONLY_OPT={k:"only",label:"Titles",choices:()=>[["","All titles"],...shareChoices()]};
function hlOnly(o,hls){if(!o||!o.only)return hls;const pk=sharePick(o.only),hit=new Map();
  return hls.filter(h=>{const k=h.key||normTitle(h.title||"");if(!hit.has(k)){const b=bookForHighlightKey(k);hit.set(k,!!b&&pk.dim.vals(b).includes(pk.v));}return hit.get(k);});}
// a tile's own title when one was typed under ⚙, else the automatic one
function tileTitleHtml(inst,opts){const def=WIDGETS[inst.type];return inst.title?escapeHtml(inst.title):def.title(opts||inst.opts);}
const PER_YEAR_COLOR={books:"blue",pages:"teal",words:"mauve"};
const WIDGETS={
  stats:{name:"Stat ribbon",desc:"Show headline numbers for a chosen period.",
    size:[4,1],defOpts:{period:"year",show:"books,words,pages,ppd,fic"},html:true,scoped:true,
    opts:[{k:"period",label:"Period",choices:Object.entries(PERIODS)},{k:"show",label:"Show these stats",multi:STAT_DEFS.map(d=>[d.k,d.label])}],
    title:o=>`${PERIODS[o.period]||"Current year"} <span class="cardsub">${periodRange(o.period)}</span>`,
    render:renderStats},
  // Composition rings: an inner and an outer layer, either of which can be left out
  // (key kept from "Genre & subgenre"; saved "Author gender" tiles become this with only an inner gender ring)
  genre:{name:"Composition rings",desc:"Split reading into an inner and an outer ring, such as genre, then subgenre.",size:[2,3],scoped:true,catColors:true,
    defOpts:{inner:"genre",outer:"subgenre",metric:"books"},
    opts:[{k:"inner",label:"Inner layer",choices:()=>[["","None"],...dimChoices()]},
      {k:"outer",label:"Outer layer",choices:o=>[["","None"],...dimChoices(o&&o.inner)]},METRIC_OPT],
    title:o=>{const a=DIMS[o.inner],b=DIMS[o.outer]&&o.outer!==o.inner?DIMS[o.outer]:null;
      return a&&b?`${a.label} &amp; ${b.label.toLowerCase()}`:(a||b||{label:"Composition rings"}).label;},
    render:(el,inst,ctx)=>{const o=inst.opts;
      if(!DIMS[o.inner]&&!DIMS[o.outer]){el.innerHTML=`<div class="wempty">Choose an inner or outer layer.</div>`;return null;}
      return buildLayers(fillCanvas(el),ctx,o);}},
  // Reading per year: books, pages or words (key kept from "Books per year"; saved "Words read per year" tiles become this with Words)
  booksYear:{name:"Bars per year",desc:"Count the books, pages or words read each year, or by year published.",size:[4,3],scoped:true,
    defOpts:{metric:"books",by:"read",spread:"",orient:"v",color:""},opts:[METRIC_OPT,YEAR_BY_OPT,SPREAD_OPT(o=>(o.by||"read")==="read"),ORIENT_OPT,COLOR_OPT],
    title:o=>{const m=o.metric||"books",w=m==="books"?"Books":m==="words"?"Word count":METRIC_NAME[m]+" read";
      return BY_TITLE[o.by]?`${w} ${BY_TITLE[o.by]}${pubNote(o)}`:`${w} per year`;},
    render:(el,inst,ctx)=>{const o=inst.opts,m=o.metric||"books";
      return buildPerYear(fillCanvas(el),{...ctx,by:o.by||"read"},m,tileColor(o)||ctx.C[PER_YEAR_COLOR[m]],o.orient==="h",o.spread==="days");}},
  waffle:{name:"PCR chart",desc:"Map reading month by month, with a row for each year.",
    size:[4,4],defOpts:{basis:"finished",metric:"books",color:""},html:true,scoped:true,
    opts:[{k:"basis",label:"Count by",choices:[["finished","Date finished"],["started","Date started"]]},METRIC_OPT,SPREAD_OPT(o=>o.basis!=="started"),
      {k:"colorBy",label:"Color by",choices:()=>[["","Count only"],...dimChoices("author","newAuthor")]},COLOR_OPT],
    title:o=>`${o.metric==="words"?"Word count of titles":METRIC_NAME[o.metric]} ${o.basis==="started"?"started":o.spread==="days"&&o.metric!=="books"?"read":"finished"} by month`,
    render:renderWaffle},
  yearVsAvg:{name:"Running total vs average year",desc:"Track this year’s running total against an average year and last year.",
    size:[4,3],defOpts:{metric:"books",color:""},scoped:true,opts:[METRIC_OPT,COLOR_OPT],
    title:o=>`Reading trend`,
    render:renderYearVsAvg},
  randomHl:{name:"Daily highlight",desc:"Surface a random highlight, new each day.",
    size:[2,2],defOpts:{from:"all"},html:true,scoped:true,
    opts:[{k:"from",label:"From",choices:[["all","All highlights"],["fav","Favorites only"]]},HL_ONLY_OPT],
    title:o=>o.from==="fav"?"A favorite passage":"Daily highlight",
    render:renderRandomHl},
  // yearTable: the Summary table, defined with the category tiles (tiles-summary.js), whose options it uses
  modelSummary:{group:"model",name:"Model summary",desc:"Summarize the word-count formula and how accurate it is.",
    size:[4,2],defOpts:{source:"mine"},html:true,opts:[MODEL_SRC],
    title:o=>o.source==="training"?"Word-count model":"Model vs library",render:renderModelSummary},
  modelStats:{group:"model",name:"Regression statistics",desc:"Measure how much page count, genre, topic, author gender and region each explain word count.",
    size:[4,4],defOpts:{source:"training"},opts:[REG_SRC],html:true,title:()=>`Regression statistics`,render:renderModelStats},
  modelFit:{group:"model",name:"Word count prediction",desc:"Plot word count against page count for each title, with the model’s curve.",
    size:[2,3],defOpts:{source:"mine",colorBy:"subgenre",legend:"show"},opts:[MODEL_SRC,MODEL_COLOR,LEGEND_OPT],catColors:true,
    title:o=>`Word count prediction: ${o.source==="training"?"Project Gutenberg sample":escapeHtml(LIB_NAME||"My Library")}`,render:renderModelFit},
  // (key kept from the old "Estimate accuracy" scatter, so saved layouts pick up this chart)
  modelCalib:{group:"model",name:"Estimate error box plots",desc:"Compare word-count estimates with true counts, as box plots by group.",
    size:[4,3],defOpts:{groupBy:"topic"},opts:[{k:"groupBy",label:"Group by",choices:()=>errGroups().map(g=>[g.k,g.label])}],html:true,
    title:o=>`Estimate error by ${(errGroups().find(g=>g.k===(o&&o.groupBy))||errGroups()[0]).label.toLowerCase()}`,render:renderModelErr},
  modelShare:{name:"Mix comparison bars",desc:"Compare the library’s genre, gender or region mix with the Project Gutenberg sample.",
    size:[2,2],defOpts:{compare:"genre",legend:"show"},opts:[{k:"compare",label:"Compare",choices:[["genre","Genre"],["gender","Author gender"],["region","Region"]]},LEGEND_OPT],catColors:true,
    title:o=>`${SHARE_NAME[o.compare]||"Genre mix"}: ${escapeHtml(LIB_NAME||"My Library")} vs Project Gutenberg sample`,render:renderModelShare},
};
const WIDGET_GROUPS={reading:"Reading",model:"Word-count model"};
const NEW_WIDGETS=["waffle","yearVsAvg","hlBooks"];   // appended once when the old per-device layout is migrated
function wid(){return "w"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
function defOpts(type){return type&&WIDGETS[type]?{...(WIDGETS[type].defOpts||{})}:{};}
function newTile(type,over){const sz=type?WIDGETS[type].size:[2,2];
  return {id:wid(),type:type||null,w:sz[0],h:sz[1],opts:defOpts(type),...(over||{})};}
function defaultDash(){
  return {v:2,widgets:[newTile("stats"),newTile("stats",{opts:{...defOpts("stats"),period:"all"}}),newTile("waffle"),newTile("genre"),newTile("genre",{opts:{...defOpts("genre"),inner:"gender",outer:""}}),
    newTile("topGroups",{opts:{...defOpts("topGroups"),by:"region",top:"all"}}),newTile("topGroups",{opts:{...defOpts("topGroups"),by:"subgenre"}}),
    newTile("topGroups",{opts:{...defOpts("topGroups"),by:"title",metric:"hl"}}),newTile("yearVsAvg",{w:2}),newTile("booksYear"),newTile("booksYear",{opts:{...defOpts("booksYear"),metric:"words"}}),newTile("yearTable")]};
}
// Older layouts: the per-device list from before widgets, and the first widget version (h = s|m|l or content-sized).
const OLD_H={s:2,m:3,l:4};
function migrateDash(d){
  if(d&&Array.isArray(d.widgets))return {v:2,widgets:d.widgets.map(x=>({...x,h:typeof x.h==="number"?x.h:
    (x.type&&WIDGETS[x.type]&&(WIDGETS[x.type].html||x.type==="hlBooks")?WIDGETS[x.type].size[1]:OLD_H[x.h]||3)}))};
  let old=null;try{old=JSON.parse(localStorage.getItem(LAYOUT_KEY));}catch(e){}
  if(!Array.isArray(old)||!old.length)return defaultDash();
  const ws=[];
  old.forEach(it=>{if(!it||it.visible===false)return;const m=mergedTile({type:it.key,opts:{}});
    if(WIDGETS[m.type])ws.push(newTile(m.type,{w:it.width==="full"?4:2,opts:{...defOpts(m.type),...m.opts}}));});
  NEW_WIDGETS.forEach(t=>ws.push(WIDGETS[t]?newTile(t):{id:wid(),type:t,w:2,h:3,opts:{}}));   // retired types are converted when the layout is checked
  return {v:2,widgets:ws};
}
let DASH_CHECKED=null;   // normalize once per loaded layout, so callers can hold on to the same arrays and objects
// library.json `dashboard` = {v:3, pages:[{id,name,widgets}]}; older v2 = one page of {widgets}.
function pid(){return "p"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);}
function ytGenderCols(o){if(!o||typeof o.cols!=="string"||!/\b(men|women)\b/.test(o.cols))return o;
  const ks=[];o.cols.split(",").forEach(k=>{const n=k==="men"||k==="women"?"genders":k;if(!ks.includes(n))ks.push(n);});return {...o,cols:ks.join(",")};}
const TILE_MERGED={
  gender:o=>["genre",{inner:"gender",outer:""}],
  genre:o=>{if(!o.show)return ["genre",o];const {show,...rest}=o;   // the one-dropdown version of Composition rings
    return ["genre",{...rest,inner:show,outer:show==="genre"?"subgenre":""}];},
  region:o=>["topGroups",{by:"region",metric:"books",top:"all"}],
  sub:o=>["topGroups",{by:"subgenre",metric:"books",top:"10"}],
  wordsYear:o=>["booksYear",{...o,metric:"words"}],
  groupTrend:o=>["mixYear",{...o,scale:"lines"}],
  hlBooks:o=>["topGroups",{by:"title",metric:o.count==="fav"?"fav":"hl",top:o.top||"10",only:o.only||"",color:o.color||""}],
  modelCalib:o=>{const {source,...r}=o;return ["modelCalib",ERR_GROUPS.some(g=>g.k===r.groupBy)?r:{...r,groupBy:"topic"}];},
  groupTable:o=>["yearTable",{by:o.by||"author",top:o.top||"20",sort:!o.sort||o.sort==="titles"?"books":o.sort,cols:"books,words,pages,avg,share,first,last"}]};
function mergedTile(x){const m=x&&TILE_MERGED[x.type];if(!m)return x;const [type,opts]=m(x.opts||{});
  const y={...x,type,opts};if(Array.isArray(y.quick))y.quick=y.quick.filter(k=>WIDGETS[type].opts.some(f=>f.k===k));return y;}
function normTiles(ws){return (Array.isArray(ws)?ws:[]).map(mergedTile).filter(x=>x&&(x.type==null||WIDGETS[x.type])).map(x=>x.type==="yearTable"?{...x,opts:ytGenderCols(x.opts)}:x).map(x=>({id:x.id||wid(),type:x.type||null,
    w:Math.max(1,Math.min(4,Math.round(+x.w)||2)),h:Math.max(TILE_MIN_H,Math.min(TILE_MAX_H,Math.round(+x.h)||3)),
    opts:{...defOpts(x.type),...(x.opts||{})},...(typeof x.title==="string"&&x.title.trim()?{title:x.title.trim().slice(0,80)}:{}),...(Array.isArray(x.quick)?{quick:x.quick.filter(k=>typeof k==="string")}:{})}));}   // quick: the tile's "Show Dropdown" picks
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
  DASH.pages=(DASH.pages||[]).filter(p=>p&&typeof p==="object").map(p=>({id:p.id||pid(),name:String(p.name||"Tab").slice(0,40),widgets:normTiles(p.widgets)}));
  if(!DASH.pages.length)DASH.pages=[{id:pid(),name:BOARD_INFO[BOARD].name,widgets:[]}];
  DASH_CHECKED=DASH;return DASH;
}
// which page is showing: per device, not saved in the library
function curTabIdx(){const r=dashRoot();let id=null;try{id=localStorage.getItem(BOARD_INFO[BOARD].tabKey);}catch(e){}
  const i=r.pages.findIndex(p=>p.id===id);return i<0?0:i;}
function setTab(id){try{localStorage.setItem(BOARD_INFO[BOARD].tabKey,id);}catch(e){}DASH_SEL=null;}
function getDash(){const r=dashRoot();return r.pages[curTabIdx()];}   // the current page: {id,name,widgets}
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

/* --- in-tile view dropdowns: quick, temporary changes to a tile's settings (memory only; back to the saved
   settings on restart, in Edit Layout, or when the tile is saved under ⚙) --- */
const TILE_VIEW={};
const QUICK={stats:["period"],genre:["inner","outer"],booksYear:["metric","by"],waffle:["metric","colorBy"],worldMap:["metric","only","zoom"],yearVsAvg:["metric"],
  yearTable:["by","colsBy","value"],modelFit:["source","colorBy"],modelCalib:["groupBy"],modelStats:["source"],modelShare:["compare"],
  topGroups:["by","metric"],sharePlane:["x","y"],radar:["spokes","metric","year"],mixYear:["split","metric","scale","values"],timeline:["colorBy","by"]};
// the options shown as dropdowns in a tile's header: the tile's own pick (⚙ → "Show Dropdown"), else the defaults above
// every option picked to show in the tile, including ones the current chart type doesn't use
function quickKeysAll(inst){const def=inst.type&&WIDGETS[inst.type];if(!def)return [];
  const ks=Array.isArray(inst.quick)?inst.quick:(QUICK[inst.type]||[]);return (def.opts||[]).filter(f=>f.choices&&ks.includes(f.k)).map(f=>f.k);}
function quickKeys(inst){const def=inst.type&&WIDGETS[inst.type];if(!def)return [];
  const ks=Array.isArray(inst.quick)?inst.quick:(QUICK[inst.type]||[]);
  const o=viewInst(inst).opts||{};
  return (def.opts||[]).filter(f=>f.choices&&ks.includes(f.k)&&(!f.when||f.when(o))).map(f=>f.k);}
function viewInst(inst){const v=!DASH_EDIT&&TILE_VIEW[inst.id];return v?{...inst,opts:{...inst.opts,...v}}:inst;}
// <option>s for [value, label, group?] choices; choices with a group are gathered under an <optgroup>
function optionsHtml(ch,cur){let html="",grp=null;
  ch.forEach(([v,l,g])=>{if(g!==grp){if(grp)html+="</optgroup>";if(g)html+=`<optgroup label="${escapeHtml(g)}">`;grp=g;}
    html+=`<option value="${escapeHtml(String(v))}"${String(v)===String(cur)?" selected":""}>${escapeHtml(l)}</option>`;});
  return html+(grp?"</optgroup>":"");}
// tile dropdowns use short names: "Gender" for "Author gender", "Words" for a long label with a note in parentheses
function quickLabel(v,l){const d=typeof DIMS!=="undefined"&&DIMS[v];return d&&d.short&&d.label===l?d.short:String(l).replace(/ \(.*\)$/,"");}
function quickGroup(g){const d=typeof DIMS!=="undefined"&&Object.values(DIMS).find(x=>x.label===g);return d&&d.short?d.short:g;}
// fit each tile dropdown to its selected option (browsers without CSS field-sizing)
const QUICK_FIT=typeof CSS!=="undefined"&&CSS.supports&&CSS.supports("field-sizing","content");
function fitQuick(root){if(QUICK_FIT||!root)return;
  const c=fitQuick.c||(fitQuick.c=document.createElement("canvas").getContext("2d"));
  root.querySelectorAll(".wquick select").forEach(s=>{const o=s.options[s.selectedIndex];if(!o)return;
    const cs=getComputedStyle(s);c.font=`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    s.style.width=Math.ceil(c.measureText(o.text).width+parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+22)+"px";});}
function quickHtml(inst){
  const def=inst.type&&WIDGETS[inst.type],keys=quickKeys(inst);
  if(!def||!keys.length||DASH_EDIT||dashOverview())return "";
  const o=viewInst(inst).opts;
  const sels=keys.map(k=>{const f=def.opts.find(x=>x.k===k);if(!f||!f.choices)return "";
    const ch=typeof f.choices==="function"?f.choices(o):f.choices,cur=String(o[k]??"");
    return `<select data-qk="${k}" title="${escapeHtml(f.label)}" aria-label="${escapeHtml(f.label)}">${optionsHtml(ch.map(([v,l,g])=>[v,quickLabel(v,l),g&&quickGroup(g)]),cur)}</select>`;}).join("");
  const changed=TILE_VIEW[inst.id]&&Object.keys(TILE_VIEW[inst.id]).length;
  return `<div class="wquick">${sels}${changed?`<button type="button" data-qreset title="Back to this tile’s saved view" aria-label="Back to this tile’s saved view">↺</button>`:""}</div>`;
}
function setTileView(id,k,v){
  const inst=getDash().widgets.find(x=>x.id===id);if(!inst)return;
  const cur=TILE_VIEW[id]||{};
  if(k==null)delete TILE_VIEW[id];
  else{if(String(inst.opts[k]??"")===v)delete cur[k];else cur[k]=v;
    if(Object.keys(cur).length)TILE_VIEW[id]=cur;else delete TILE_VIEW[id];}
  redrawTile(inst);
}
function redrawTile(inst){
  const card=document.querySelector(`#dashCharts [data-wid="${inst.id}"]`);if(!card)return;
  if(charts[inst.id]&&charts[inst.id].destroy)charts[inst.id].destroy();delete charts[inst.id];
  const v=viewInst(inst),def=WIDGETS[inst.type];
  const h3=card.querySelector(".whead h3");h3.innerHTML=tileTitleHtml(inst,v.opts);h3.toggleAttribute("data-custom",!!inst.title);
  const q=card.querySelector(".wquick"),t=document.createElement("div");t.innerHTML=quickHtml(inst);
  if(q&&t.firstChild)q.replaceWith(t.firstChild);else if(q)q.remove();
  fitQuick(card);
  const el=card.querySelector(".wbody");el.innerHTML="";el.onclick=el.onkeydown=null;
  const c=drawWidget(el,v,dashCtx());if(c)charts[inst.id]=c;
}
(function wireQuick(){
  const host=document.getElementById("dashCharts");if(!host)return;
  host.addEventListener("change",e=>{const s=e.target.closest(".wquick select");if(!s)return;
    setTileView(s.closest("[data-wid]").dataset.wid,s.dataset.qk,s.value);});
  host.addEventListener("click",e=>{const b=e.target.closest(".wquick [data-qreset]");if(!b)return;
    e.stopPropagation();setTileView(b.closest("[data-wid]").dataset.wid,null);});
})();
function tileHtml(inst){
  const def=inst.type&&WIDGETS[inst.type];
  const tools=`<div class="wtools"><button data-wact="edit" title="Change content and size" aria-label="Change content and size">⚙</button>`+
    `<button data-wact="dup" title="Duplicate" aria-label="Duplicate">⧉</button>`+
    `<button data-wact="remove" title="Remove tile" aria-label="Remove tile">✕</button></div>`;
  const ov=dashOverview(), sel=DASH_EDIT&&DASH_SEL===inst.id;
  return `<div class="card wcard${def?"":" wtile-empty"}${def&&!tileFeatureOn(inst.type)?" feat-hidden":""}${inst.w===1?" w1":""}${sel?" wsel":""}" data-wid="${inst.id}" data-type="${inst.type||""}"${DASH_EDIT?' tabindex="0"':""} style="grid-column:span ${inst.w};grid-row:span ${inst.h}">
    <div class="whead"><h3${inst.title?" data-custom":""}>${ov?escapeHtml(tileLabel(inst))+(inst.h===1?` <span class="wov-size">· ${inst.w} × 1</span>`:""):def?tileTitleHtml(inst,viewInst(inst).opts):"Empty tile"}</h3>${quickHtml(inst)}${tools}</div>
    <div class="wbody">${ov?(inst.h===1?"":`<span class="wov-size">${inst.w} × ${inst.h}</span>`):def?"":`<button class="btn" data-wact="edit">Choose What to Show</button>`}</div>
    ${DASH_EDIT?'<div class="wgrip" title="Drag to resize"></div>':""}</div>`;
}
// Draws one tile's content into `el`; returns a Chart (to destroy later) or null.
function drawWidget(el,inst,ctx){
  const def=inst.type&&WIDGETS[inst.type]; if(!def)return null;
  const html=typeof def.html==="function"?def.html(inst.opts||{}):def.html;
  if(!html&&typeof Chart==="undefined"){el.innerHTML=`<div class="wempty">Charts need an internet connection.</div>`;return null;}
  try{const r=def.render(el,inst,ctx)||null;
    // tables get a column picker, except the pivot table, which picks its columns under ⚙, which picks its columns under ⚙
    if(inst.type!=="yearTable"&&inst.type!=="modelStats")el.querySelectorAll("table").forEach((t,n)=>colToggle(t,`tile:${inst.id}:${n}`));
    return r;}
  catch(e){console.error(e);el.innerHTML=`<div class="wempty">Couldn’t draw this tile.</div>`;return null;}
}
function renderDashboard(){
  const bh=document.getElementById("boardHost"),sec=document.getElementById(BOARD);
  if(bh&&sec&&bh.parentElement!==sec)sec.appendChild(bh);
  renderDashTabs();
  const ctx=dashCtx(), host=document.getElementById("dashCharts");
  destroyCharts(); Object.keys(charts).forEach(k=>delete charts[k]);
  if(typeof Chart!=="undefined"){
    Chart.defaults.color=cssVar("--muted"); Chart.defaults.animation=false;  // snappier on mobile
    Chart.defaults.font.family="-apple-system,Segoe UI,Roboto,sans-serif";
  }
  const ws=getDash().widgets;
  if(DASH_SEL&&!ws.some(x=>x.id===DASH_SEL))DASH_SEL=null;
  host.classList.add("tilegrid"); host.classList.toggle("dash-editing",DASH_EDIT); host.classList.toggle("overview",dashOverview());
  // one entry point: Edit layout; while editing, + Add tiles opens the gallery and each tile has its own ✕
  const eb=document.getElementById("dashEditBtn");eb.textContent=DASH_EDIT?"Done":"Edit Layout";eb.classList.toggle("primary",DASH_EDIT);
  document.getElementById("dashAddBtn").hidden=!DASH_EDIT;
  const zb=document.getElementById("dashZoomBtn");zb.hidden=!DASH_EDIT;zb.innerHTML=`<span class="tgl-ico" aria-hidden="true">⇄</span> ${DASH_ZOOM==="overview"?"Show Charts":"Tile Layout"}`;
  document.getElementById("dashEditHint").hidden=!DASH_EDIT;
  host.innerHTML=ws.map(tileHtml).join("")+
    (!ws.length?`<div class="card wcard wempty-card" style="grid-column:1/-1">This tab is empty. <button class="btn sm" data-addtiles>+ Add Tiles</button></div>`:"");
  if(!dashOverview())ws.forEach(inst=>{if(!tileFeatureOn(inst.type))return;const el=host.querySelector(`[data-wid="${inst.id}"] .wbody`);const c=drawWidget(el,viewInst(inst),ctx);if(c)charts[inst.id]=c;});
  fitQuick(host);
  if(!dashOverview()&&matchMedia("(max-width:760px)").matches)fitPhoneTiles(host);
  const scoped=ws.some(x=>x.type&&WIDGETS[x.type].scoped);
  document.getElementById("dashScope").hidden=!scoped;const sl=document.querySelector('label[for="dashScope"]');if(sl)sl.hidden=!scoped;
  document.getElementById("dashScopeHint").hidden=!scoped;
  document.getElementById("dashNote").textContent=typeof Chart==="undefined"?"Charts need an internet connection; tables and the activity grid still work offline.":"";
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
const MAX_TABS=50, TAB_COLS=10;   // up to 5 rows of 10
function renderDashTabs(){
  const r=dashRoot(),cur=curTabIdx(),host=document.getElementById("dashTabs");
  if(r.pages.length<2&&!DASH_EDIT){host.hidden=true;host.innerHTML="";return;}
  host.hidden=false;
  const full=r.pages.length>=MAX_TABS;
  host.innerHTML=`<div class="tabgrid" style="--tabcols:${Math.min(TAB_COLS,r.pages.length)}">`+
    r.pages.map((p,i)=>`<button class="tab${i===cur?" on":""}" data-tab="${p.id}"${i===cur?' aria-current="page"':""} title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>`).join("")+`</div>`+
    (DASH_EDIT?`<span class="tab-tools">`+
      `<button class="tab-act" data-tabact="rename" title="Rename this tab">Rename</button>`+
      (r.pages.length>1?`<button class="tab-act" data-tabact="left" title="Move this tab left"${cur===0?" disabled":""}>‹</button>`+
        `<button class="tab-act" data-tabact="right" title="Move this tab right"${cur===r.pages.length-1?" disabled":""}>›</button>`+
        `<button class="tab-act" data-tabact="remove" title="Remove this tab">Remove Tab</button>`:"")+
      `</span>`:"")+
    `<button class="tab tab-add${full?" full":""}" data-tabact="add" title="${full?`${BOARD_INFO[BOARD].name} holds up to ${MAX_TABS} Tabs`:"Add a tab"}" aria-disabled="${full}">+ New Tab</button>`;
}
function renameTab(){
  const p=getDash(),btn=document.querySelector(`#dashTabs [data-tab="${p.id}"]`);if(!btn)return;
  const inp=document.createElement("input");inp.className="tab-input";inp.value=p.name;inp.maxLength=40;
  btn.replaceWith(inp);inp.focus();inp.select();let done=false;
  const commit=ok=>{if(done)return;done=true;const v=inp.value.trim();if(ok&&v&&v!==p.name){p.name=v;saveDash();}renderDashTabs();};
  inp.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();commit(true);}else if(e.key==="Escape"){e.preventDefault();commit(false);}e.stopPropagation();};
  inp.onblur=()=>commit(true);
}
// Drag a Tab to reorder it, like the Pages above (pointer events: HTML5 drag-and-drop is unreliable in the Mac app).
let tabDragMoved=false;
(function initTabDrag(){
  const host=document.getElementById("dashTabs");let dragEl=null,startX=0,startY=0,dragging=false;
  const tabs=()=>[...host.querySelectorAll("[data-tab]")];
  function onMove(e){
    if(!dragEl)return;
    if(!dragging){if(Math.hypot(e.clientX-startX,e.clientY-startY)<5)return;dragging=true;tabDragMoved=true;
      dragEl.classList.add("page-dragging");document.body.style.userSelect="none";}
    // the grid wraps, so drop next to the nearest tab: before it if the pointer is on its left half, else after it
    let best=null,bd=Infinity;tabs().filter(t=>t!==dragEl).forEach(t=>{const r=t.getBoundingClientRect();
      const d=Math.hypot(e.clientX-(r.left+r.width/2),(e.clientY-(r.top+r.height/2))*2);if(d<bd){bd=d;best=t;}});
    if(best){const r=best.getBoundingClientRect(),after=e.clientX>r.left+r.width/2;
      best.parentElement.insertBefore(dragEl,after?best.nextSibling:best);}
    e.preventDefault();
  }
  function onUp(){
    document.removeEventListener("pointermove",onMove);document.removeEventListener("pointerup",onUp);
    document.body.style.userSelect="";
    if(dragging){const r=dashRoot(),ids=tabs().map(t=>t.dataset.tab),before=r.pages.map(p=>p.id).join();
      r.pages.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));
      if(r.pages.map(p=>p.id).join()!==before)saveDash();
      renderDashTabs();setTimeout(()=>{tabDragMoved=false;},0);}   // clear after the click that follows
    dragEl=null;dragging=false;
  }
  host.addEventListener("pointerdown",e=>{const t=e.target.closest("[data-tab]");
    if(!t||e.button!==0||tabs().length<2)return;
    dragEl=t;startX=e.clientX;startY=e.clientY;dragging=false;
    document.addEventListener("pointermove",onMove);document.addEventListener("pointerup",onUp);});
  host.addEventListener("click",e=>{if(tabDragMoved){e.stopPropagation();e.preventDefault();}},true);   // a drag isn't a click
})();
(function wirePages(){
  document.getElementById("dashTabs").addEventListener("click",e=>{
    const r=dashRoot(),pg=e.target.closest("[data-tab]");
    if(pg){if(pg.dataset.tab!==getDash().id){setTab(pg.dataset.tab);renderDashboard();}return;}
    const a=e.target.closest("[data-tabact]");if(!a)return;const i=curTabIdx();
    if(a.dataset.tabact==="add"&&r.pages.length>=MAX_TABS){toast(`${BOARD_INFO[BOARD].name} holds up to ${MAX_TABS} Tabs`);return;}
    if(a.dataset.tabact==="add"){const p={id:pid(),name:`Tab ${r.pages.length+1}`,widgets:[]};r.pages.push(p);setTab(p.id);
      DASH_EDIT=true;saveDash();renderDashboard();renameTab();}
    else if(a.dataset.tabact==="rename")renameTab();
    else if(a.dataset.tabact==="left"||a.dataset.tabact==="right"){const j=i+(a.dataset.tabact==="left"?-1:1);
      if(j<0||j>=r.pages.length)return;const [p]=r.pages.splice(i,1);r.pages.splice(j,0,p);saveDash();renderDashboard();}
    else if(a.dataset.tabact==="remove"&&r.pages.length>1){const [gone]=r.pages.splice(i,1);
      setTab(r.pages[Math.max(0,i-1)].id);saveDash();renderDashboard();
      toastUndo(`Removed tab “${gone.name}” (${gone.widgets.length} tile${gone.widgets.length===1?"":"s"})`,()=>{
        const rr=dashRoot();if(rr.pages.some(p=>p.id===gone.id))return;rr.pages.splice(Math.min(i,rr.pages.length),0,gone);
        setTab(gone.id);saveDash();renderDashboard();toast("Tab restored");});}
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
function periodStats(period,ctx){
  const now=new Date(),cy=now.getFullYear(),DAY=864e5;
  let list,days,from=null,to=null;
  if(period==="last"){list=BOOKS.filter(b=>b.year===cy-1);days=Math.round((new Date(cy,0,1)-new Date(cy-1,0,1))/DAY);from=`${cy-1}-01-01`;to=`${cy-1}-12-31`;}
  else if(period==="12m"){const a=new Date(now.getTime()-365*DAY),iso=a.toISOString().slice(0,10);
    list=BOOKS.filter(b=>String(b.dateFinished||"")>=iso);days=365;from=iso;}
  else if(period==="all"){const ys=BOOKS.map(b=>b.year).filter(Boolean),m=ys.length?Math.min(...ys):cy;
    list=BOOKS;days=Math.floor((now-new Date(m,0,1))/DAY)+1;}
  else{list=BOOKS.filter(b=>b.year===cy);days=Math.max(1,Math.floor((now-new Date(cy,0,0))/DAY));from=`${cy}-01-01`;}
  list=inScope(ctx,list);if(ctx.only)list=list.filter(ctx.only);   // a custom tile's Titles filter
  const st=computeStats(list,days);
  const done=list.filter(b=>b.completed!==false&&b.dateFinished&&!b.abandoned);
  const ds=done.map(daysOf).filter(d=>d>0);st.avgDays=ds.length?ds.reduce((a,b)=>a+b,0)/ds.length:null;
  st.authors=new Set(done.flatMap(b=>authorsOf(b).map(a=>personName(a).toLowerCase())).filter(Boolean)).size;
  st.hl=hlInScope(ctx,HL).filter(h=>{const d=String(h.added||"");return (!from||d>=from)&&(!to||d<=to);}).length;
  st.done=done;
  return st;
}
function renderStats(el,inst,ctx){
  const keys=String(inst.opts.show||"").split(",").filter(k=>STAT_DEFS.some(d=>d.k===k));
  if(!keys.length){el.innerHTML=`<div class="wempty">No stats chosen. Select Edit tile to choose some.</div>`;return null;}
  const st=periodStats(inst.opts.period,ctx);
  el.innerHTML=`<div class="wstats">${keys.map(k=>{const d=STAT_DEFS.find(x=>x.k===k),[v,sub]=d.f(st);return stat(d.label,v,sub);}).join("")}</div>`;
  return null;
}

/* --- tile: year-by-year table --- */
function renderYearTableTile(el,inst,ctx){
  const by=inst.opts.by||"read", g=yearGroups({...ctx,by}), all=ctx.all;
  // "Author genders" becomes a column for each gender that has a title here (custom genders included)
  const gcols=catList("gender").filter(x=>all.some(b=>hasVal(b,"gender",x)))
    .map(x=>({k:"g:"+x,label:escapeHtml(x),f:bs=>bs.filter(b=>hasVal(b,"gender",x)).length}));
  const cols=String(inst.opts.cols||"").split(",").flatMap(k=>{const c=YT_COLS.find(c=>c.k===k);return !c?[]:c.gender?gcols:[c];});
  const idx=g.labels.map((_,i)=>i); if(inst.opts.order!=="old")idx.reverse();   // groups come oldest-first
  if(!idx.length){el.innerHTML=`<div class="wempty">No titles with a ${by==="read"?"":"publication "}year yet.</div>`;return null;}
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
function renderRandomHl(el,inst,ctx){
  const o=inst.opts,pool=hlOnly(o,hlInScope(ctx,hlPool(o))),scoped=!!scopeWord(ctx)||!!o.only,pk=inst.id+(scoped?":"+ctx.scope+":"+(o.only||""):"");
  if(!pool.length){el.innerHTML=`<div class="wempty">No ${o.from==="fav"?"favorite ":""}highlights${scoped?scopeWord(ctx):" yet"}.</div>`;return null;}
  // A new passage on the first launch each day (local date); it stays for the rest of the day.
  const today=dayStamp(), saved=dailyHl()[inst.id];
  let h=pool.find(x=>x.id===HL_PICK[pk])||(saved&&saved.d===today&&pool.find(x=>x.id===saved.id));
  if(!h){h=pool[Math.floor(Math.random()*pool.length)];if(!scoped)setDailyHl(inst.id,h.id);}   // a filtered pick doesn't replace the day's passage
  HL_PICK[pk]=h.id;
  const key=h.key||normTitle(h.title||""), n=HL.filter(x=>(x.key||normTitle(x.title||""))===key).length;
  el.innerHTML=`<div class="wquote"><blockquote>${escapeHtml(String(h.text).trim())}</blockquote>`+
    `<div class="wq-src">— <b${bookForHighlightKey(key)?` class="hl-booklink" data-hlkey="${encodeURIComponent(key)}" title="Open the book's profile"`:""}>${escapeHtml(h.title||"")}</b>${h.author?`, ${escapeHtml(h.author)}`:""}${h.page?` · p. ${escapeHtml(String(h.page))}`:""}</div>`+
    `<div class="wq-acts"><button class="btn sm" data-hlnext>↻ Refresh</button>`+
    (n>1?`<button class="btn sm ghost" data-hlbook>See All ${n} Highlights from This Title</button>`:"")+favBtn(h)+`</div></div>`;
  el.querySelector("[data-hlnext]").onclick=e=>{e.stopPropagation();
    let nx=h;if(pool.length>1)while(nx===h)nx=pool[Math.floor(Math.random()*pool.length)];
    HL_PICK[pk]=nx.id;if(!scoped)setDailyHl(inst.id,nx.id);renderRandomHl(el,inst,ctx);};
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
      `<div class="wstats">${stat("Median error","±"+wm.medape+"%")}${stat("Mean error","±"+wm.mape+"%","MAPE")}${stat("R²",wm.r2.toFixed(2))}${stat("Sample size",wm.n+" books")}</div></div>`;
  }else{
    const m=modelPts(o);
    el.innerHTML=`<div class="wmodel"><p>Word counts in the library are estimated from page count, using the Project Gutenberg historical sample.</p>`+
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
/* Multiple regression on the Project Gutenberg sample: how much each attribute says about ln(word count),
   alone and on top of page count — the reason the estimate uses page count only. */
// ordinary least squares: X rows (with a leading 1), y → coefficients, standard errors, R²
function ols(X,y){
  const n=X.length,k=X[0].length,A=[...Array(k)].map(()=>new Array(2*k).fill(0));
  for(let i=0;i<k;i++){A[i][k+i]=1;for(let j=0;j<k;j++){let v=0;for(let r=0;r<n;r++)v+=X[r][i]*X[r][j];A[i][j]=v;}}
  for(let c=0;c<k;c++){let p=c;for(let r=c+1;r<k;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];
    const d=A[c][c]||1e-12;for(let j=0;j<2*k;j++)A[c][j]/=d;
    for(let r=0;r<k;r++)if(r!==c){const m=A[r][c];if(m)for(let j=0;j<2*k;j++)A[r][j]-=m*A[c][j];}}
  const inv=A.map(row=>row.slice(k)),xty=[...Array(k)].map((_,i)=>X.reduce((t,row,r)=>t+row[i]*y[r],0));
  const b=inv.map(row=>row.reduce((t,v,j)=>t+v*xty[j],0));
  const my=y.reduce((t,v)=>t+v,0)/n;let sse=0,sst=0;
  X.forEach((row,r)=>{const e=y[r]-row.reduce((t,v,j)=>t+v*b[j],0);sse+=e*e;sst+=(y[r]-my)**2;});
  const df=n-k,s2=sse/df;
  return {b,se:inv.map((row,i)=>Math.sqrt(Math.max(0,row[i]*s2))),sse,r2:1-sse/sst,adj:1-(1-(1-sse/sst))*(n-1)/df,df,n,k};
}
// p-value for an F statistic (q, df): Wilson–Hilferty normal approximation of q·F ~ χ²(q)
function pF(F,q){const x=q*F,z=(Math.cbrt(x/q)-(1-2/(9*q)))/Math.sqrt(2/(9*q));return z>3.3?"< 0.001":(0.5*erfc(z/Math.SQRT2)).toFixed(3);}
function erfc(u){const k=1/(1+0.3275911*Math.abs(u)),e=k*(0.254829592+k*(-0.284496736+k*(1.421413741+k*(-1.453152027+k*1.061405429))))*Math.exp(-u*u);return u>=0?e:2-e;}
// The data a model is fit on: the Project Gutenberg sample (exact word counts) or the open library's titles that have a
// recorded word count. Both become rows of {p, w, fic, topic, gn, r, pub}.
function regRows(src){
  if(src==="mine")return BOOKS.filter(b=>b.pages>0&&+b.wordsActual>0).map(b=>({p:+b.pages,w:+b.wordsActual,t:b.title,fic:b.genre==="Fiction",
    genre:b.genre||null,topic:b.subgenre||null,gn:valsOf(b,"gender")[0]||null,r:valsOf(b,"region")[0]||null,pub:Number.isFinite(+b.published)&&b.published!==""&&b.published!=null?+b.published:null}));
  return TRAIN_DATA.filter(t=>t.p>0&&t.w>0).map(t=>({p:t.p,w:t.w,t:t.t,fic:!!t.f,genre:t.f?"Fiction":"Nonfiction",topic:t.g||null,
    gn:known(t.gn),r:known(t.r),pub:null}));
}
// a category as 0/1 columns against its most common value; values with under 5 titles (and unknowns) share "other"
function catAttr(k,label,rows,get,fmt){
  const n=new Map();rows.forEach(r=>{const v=get(r);if(v)n.set(v,(n.get(v)||0)+1);});
  const lv=[...n].filter(([,c])=>c>=5).sort((a,b)=>b[1]-a[1]).map(([v])=>v);if(lv.length<1)return null;
  const ref=lv[0],keep=lv.slice(1),other=rows.some(r=>!lv.includes(get(r)));
  const terms=[...keep.map(v=>`${label}: ${fmt?fmt(v):v}`),...(other?[`${label}: other or unknown`]:[])];
  if(!terms.length)return null;
  return {k,label,ref:fmt?fmt(ref):ref,terms,f:r=>{const v=get(r);return [...keep.map(x=>v===x?1:0),...(other?[lv.includes(v)?0:1]:[])];}};
}
function regAttrs(rows,src){
  const lib=src==="mine",out=[{k:"pages",label:"Page count",terms:["ln(pages)"],f:r=>[Math.log(r.p)]}];
  const fic=rows.filter(r=>r.fic).length;
  if(fic>=5&&rows.length-fic>=5)out.push({k:"fiction",label:"Fiction or nonfiction",terms:["Fiction (vs nonfiction)"],f:r=>[r.fic?1:0],
    inFull:!lib});   // a library's subgenres sit inside fiction or nonfiction, so the full model leaves this to subgenre
  const tp=catAttr("topic",lib?"Subgenre":"Topic",rows,r=>r.topic,lib?null:cap1);if(tp)out.push(tp);
  const gn=catAttr("gender","Gender",rows,r=>r.gn,v=>v.toLowerCase());if(gn)out.push({...gn,label:"Author gender"});
  const rg=catAttr("region","Region",rows,r=>r.r);if(rg)out.push({...rg,label:"Author region"});
  const withPub=rows.filter(r=>r.pub!=null);
  if(withPub.length>=rows.length*.8){const m=withPub.reduce((t,r)=>t+r.pub,0)/withPub.length;
    out.push({k:"pub",label:"Publication year",terms:["Publication year (per century)"],f:r=>[((r.pub!=null?r.pub:m)-2000)/100],num:true});}
  return out;
}
const REG={};
function regression(src){
  src=src==="mine"?"mine":"training";
  if(REG[src]&&REG[src].books===BOOKS)return REG[src];
  const rows=regRows(src);if(rows.length<20)return REG[src]={none:true,books:BOOKS,n:rows.length};
  const y=rows.map(r=>Math.log(r.w)),fit=attrs=>ols(rows.map(r=>[1,...attrs.flatMap(a=>a.f(r))]),y);
  const A=regAttrs(rows,src),pages=A[0],others=A.slice(1),inFull=others.filter(a=>a.inFull!==false);
  const base=fit([pages]),full=fit([pages,...inFull]);
  const added=(m,q)=>{const F=((base.sse-m.sse)/q)/(m.sse/m.df);return {add:m.r2-base.r2,p:pF(Math.max(F,1e-9),q)};};
  const out=[{label:pages.label,alone:base.r2,add:null},
    ...others.map(a=>({label:a.label,alone:fit([a]).r2,...added(fit([pages,a]),a.terms.length)})),
    {label:"All of these except page count",alone:fit(inFull).r2,...added(full,inFull.reduce((t,a)=>t+a.terms.length,0)),all:true}];
  return REG[src]={books:BOOKS,src,n:rows.length,base,full,rows:out,terms:["Intercept",...[pages,...inFull].flatMap(a=>a.terms)],
    refs:inFull.filter(a=>a.ref).map(a=>`${a.label.toLowerCase()}: ${a.ref}`),hasPub:A.some(a=>a.k==="pub")};
}
function renderModelStats(el,inst){
  const src=inst&&inst.opts&&inst.opts.source,R=regression(src),lib=src==="mine",who=lib?escapeHtml(LIB_NAME||"My Library"):"Project Gutenberg";
  if(R.none){el.innerHTML=`<div class="wempty">${lib?`Only ${R.n} titles have both a page count and a recorded word count; a regression needs at least 20.`:"No Project Gutenberg historical sample loaded."}</div>`;return null;}
  const f=(v,d)=>v.toFixed(d),pct=v=>Math.round(v*100)+"%",pts=v=>(v>=0?"+":"−")+Math.abs(v*100).toFixed(1)+" pts";
  const bar=v=>`<span class="rg-bar"><i style="width:${Math.max(1,v*100)}%"></i></span>`;
  const top=`<table class="ytable rg-attr"><thead><tr><th>Attribute</th><th>Explains alone</th><th class="num">Adds to page count</th><th class="num">p</th></tr></thead><tbody>`+
    R.rows.map(r=>`<tr${r.all?' class="rg-all"':""}><td>${r.label}</td><td>${bar(r.alone)} ${pct(r.alone)}</td><td class="num">${r.add==null?"—":pts(r.add)}</td><td class="num">${r.p||"—"}</td></tr>`).join("")+`</tbody></table>`;
  const F=R.full,eff=b=>(b>=0?"+":"−")+Math.abs(Math.round((Math.exp(b)-1)*100))+"%";
  const coef=`<table class="ytable"><thead><tr><th>Term</th><th class="num">Estimate</th><th class="num">Std. error</th><th class="num">Effect on words</th><th class="num">t</th><th class="num">p</th></tr></thead><tbody>`+
    R.terms.map((t,i)=>`<tr><td>${escapeHtml(t)}</td><td class="num">${f(F.b[i],3)}</td><td class="num">${f(F.se[i],3)}</td><td class="num">${i===0?"—":i===1?f(F.b[i],2)+" (elasticity)":eff(F.b[i])}</td>`+
      `<td class="num">${f(F.b[i]/F.se[i],1)}</td><td class="num">${pText(F.b[i]/F.se[i])}</td></tr>`).join("")+`</tbody></table>`;
  const all=R.rows.at(-1);
  el.innerHTML=`<div class="wscroll wmodel wregress">`+
    `<p>Page count alone explains <b>${pct(R.base.r2)}</b> of the variation in word count across ${R.n} ${lib?"titles in "+who:"Project Gutenberg books"}. `+
    `Every other attribute together adds <b>${pts(all.add).replace(" pts"," points")}</b> (adjusted R² ${f(R.base.adj,3)} → ${f(F.adj,3)}).`+
    (lib?"":" Tested on books held out of the fit, adding them made estimates slightly worse, so the estimate uses page count only.")+`</p>`+top+
    `<div class="rg-sec">All attributes together</div>`+coef+
    `<div class="wstats">${stat("R²",f(F.r2,3))}${stat("Adjusted R²",f(F.adj,3))}${stat("Page count only, adjusted R²",f(R.base.adj,3))}${stat("Titles",R.n)}</div>`+
    `<p class="rg-note">Word count is modeled on a log scale. Categories are compared with ${R.refs.join("; ")}.`+
    (lib?` Uses titles with a recorded word count; recorded counts may be estimates themselves (e.g. from audiobook length).`:" The sample has no publication year.")+`</p></div>`;
  return null;
}
function renderModelFit(el,inst){
  const wm=WORD_MODEL,o=inst.opts,m=modelPts(o),train=o.source==="training";
  if(!m.pts.length){el.innerHTML=`<div class="wempty">No titles with a page count yet.</div>`;return null;}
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
    options:{maintainAspectRatio:false,scales:{x:mAxis("Pages",false),y:mAxis(train?"Actual words":"Predicted words",true)},
      plugins:{legend:mLegend(o),tooltip:mTip(r=>train?`${fmt(Math.round(r.y))} w @ ${Math.round(r.x)} pp`:`${fmtK(Math.round(r.y))} w @ ${Math.round(r.x)} pp`)}}});
}
// Estimate error = estimate ÷ true word count − 1, for each training book; box plots per group.
function quantile(s,p){const k=(s.length-1)*p,f=Math.floor(k);return s[f]+((s[Math.min(f+1,s.length-1)]-s[f])*(k-f));}
function boxStats(v){const s=v.slice().sort((a,b)=>a-b),q1=quantile(s,.25),med=quantile(s,.5),q3=quantile(s,.75),iqr=q3-q1;
  const lo=s.find(x=>x>=q1-1.5*iqr),hi=[...s].reverse().find(x=>x<=q3+1.5*iqr);
  return {n:s.length,q1,med,q3,lo,hi,out:s.filter(x=>x<lo||x>hi),w20:Math.round(s.filter(x=>Math.abs(x)<=20).length/s.length*100)};}
// Estimate error groups for each data source; a library model is page count only, fit on its own titles
// Estimate error needs true word counts, which only the Project Gutenberg sample has: the library's are estimates too.
const errGroups=()=>ERR_GROUPS;
function renderModelErr(el,inst){
  const o=inst.opts,G=errGroups(),g=G.find(x=>x.k===o.groupBy)||G[0];
  const pts=TRAIN_DATA.filter(t=>t.p&&t.w).map(t=>({e:(WORD_MODEL.est(t.p)/t.w-1)*100,grp:g.f(t)}));
  if(!pts.length){el.innerHTML=`<div class="wempty">No Project Gutenberg historical sample loaded.</div>`;return null;}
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
  else{const RG=BASE_CATS.region;mine=pct(count(BOOKS.filter(b=>RG.includes(b.region)),b=>b.region,keys));train=pct(count(TRAIN_DATA.filter(t=>RG.includes(t.r)),t=>t.r,keys));}
  const ds=keys.map(k=>({label:k,backgroundColor:catColor(k),data:[mine[k]||0,train[k]||0],stack:"s",borderWidth:0.5,borderColor:segLine(),borderRadius:3,maxBarThickness:34}));
  return new Chart(fillCanvas(el),{type:"bar",data:{labels:[LIB_NAME||"My Library","Project Gutenberg historical sample"],datasets:ds},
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

/* --- tile: PCR chart (monthly activity grid, laid out like a PCR gel) — fits its tile: drops the oldest years, then shrinks tiles --- */
function renderWaffle(el,inst,ctx){
  const o=inst.opts, val=metricVal(o), started=o.basis==="started", spread=!started&&o.spread==="days"&&o.metric!=="books";
  const src=inScope(ctx,started?BOOKS.filter(b=>String(b.dateStarted||"").length>=7):finishedBooks());
  const cells={};   // month → {v, books, sh: each book's share of its total in this month}
  const add=(k,b,sh)=>{const c=cells[k]=cells[k]||{v:0,books:[],sh:new Map()};c.v+=val(b)*sh;c.books.push(b);c.sh.set(b,sh);};
  src.forEach(b=>{if(spread)spreadParts(b,"month").forEach((sh,k)=>add(k,b,sh));
    else add(String(started?b.dateStarted:b.dateFinished).slice(0,7),b,1);});
  const now=new Date(), CY=now.getFullYear(), CM=now.getMonth();
  const yrs=Object.keys(cells).map(k=>+k.slice(0,4)).filter(y=>y>1900&&y<=CY);
  if(!yrs.length){el.innerHTML=`<div class="wempty">No ${started?"start":"finish"} dates${scopeWord(ctx)||" yet"}.</div>`;return null;}
  const vals=Object.values(cells).map(c=>c.v).filter(v=>v>0).sort((a,b)=>a-b);
  const q=p=>vals[Math.min(vals.length-1,Math.floor(p*vals.length))];
  const cuts=o.metric==="books"?[1,2,4,6]:[q(.2),q(.4),q(.6),q(.8)];   // books: fixed buckets; pages/words: quintiles
  const lvl=v=>v<=0?0:v<=cuts[0]?1:v<=cuts[1]?2:v<=cuts[2]?3:v<=cuts[3]?4:5;
  const unit={books:"book",pages:"page",words:"word"}[o.metric];
  // Color by: each month is split into stripes, one per group, sized by its share (top 3 groups, the rest as Other);
  // the shading still shows how much was read
  const dim=o.colorBy&&typeof DIMS!=="undefined"&&DIMS[o.colorBy],SHADE=[0,28,48,68,86,100];
  let mixCol=null,legendGroups=[];
  if(dim){const tot=groupBy(src,dim,val).sort((a,b)=>b.v-a.v),keep=tot.slice(0,8).map(g=>g.name);
    const ord=dim.cat?[...catList(o.colorBy==="subgenre"?"subgenre":o.colorBy),...keep].filter((v,i,a)=>keep.includes(v)&&a.indexOf(v)===i):keep;
    const colOf=k=>k==="Other"?cssVar("--muted"):dimColor(dim,k,ctx.palette[ord.indexOf(k)%ctx.palette.length]);
    legendGroups=[...ord,...(tot.length>keep.length?["Other"]:[])].map(k=>[k,colOf(k)]);
    Object.values(cells).forEach(c=>{const m=new Map();
      c.books.forEach(b=>{const vs=dim.vals(b),w=val(b)*(c.sh.get(b)||1)/(vs.length||1);vs.forEach(v=>{const k=keep.includes(v)?v:"Other";m.set(k,(m.get(k)||0)+w);});});
      let parts=[...m.entries()].filter(e=>e[1]>0).sort((a,b)=>b[1]-a[1]);
      if(parts.length>4){const rest=parts.slice(3).reduce((t,e)=>t+e[1],0);parts=parts.slice(0,3);const oi=parts.findIndex(e=>e[0]==="Other");
        if(oi>=0)parts[oi][1]+=rest;else parts.push(["Other",rest]);}
      c.mix=parts;});
    mixCol=(c,l)=>{const sum=c.mix.reduce((t,e)=>t+e[1],0)||1;let at=0;
      const stops=c.mix.map(([k,v])=>{const a=at;at+=v/sum*100;const col=`color-mix(in srgb, ${colOf(k)} ${SHADE[l]}%, var(--surface0))`;
        return `${col} ${a.toFixed(1)}% ${at.toFixed(1)}%`;});
      return stops.length===1?stops[0].replace(/ [\d.]+% [\d.]+%$/,""):`linear-gradient(90deg,${stops.join(",")})`;};}
  const mixTip=c=>c&&c.mix&&c.mix.length?" — "+c.mix.map(([k,v])=>`${k} ${o.metric==="books"?fmt(Math.round(v*10)/10):o.metric==="words"?fmtK(v):fmt(Math.round(v))}`).join(", "):"";
  // fit: fill the tile's width, then drop the oldest years (and finally shrink tiles) until it fits its height
  const W=(el.clientWidth||600)-8, H=(el.clientHeight||400)-10, compact=W<420, mini=W<300;   // mini: narrow tiles drop the totals column
  const gap=mini?2:compact?3:6, labW=mini?28:compact?58:84, totW=mini?0:compact?(o.metric==="books"?28:42):48, fixed=labW+totW+(mini?12:13)*gap;
  const pastAll=CY-Math.min(...yrs), showLegend=H>=200;
  const row=(y,cur)=>{let t=0;
    const tiles=MON.map((m,i)=>{const k=`${y}-${String(i+1).padStart(2,"0")}`,v=cells[k]?Math.round(cells[k].v):0;
      const future=cur&&i>CM, live=cur&&i===CM; t+=v;
      const tip=future?`${m} ${y}: not yet`:`${m} ${y}: ${fmt(v)} ${unit}${v===1?"":"s"}${live?" so far (month in progress)":""}${mixCol?mixTip(cells[k]):""}`;
      const bg=mixCol&&!future&&v>0&&cells[k].mix&&cells[k].mix.length?` style="background:${mixCol(cells[k],lvl(v))}"`:"";
      return `<span class="wf ${future?"future":"wf-l"+lvl(v)}${live?" live":""}" data-k="${k}" title="${escapeHtml(tip)}"${bg}></span>`;}).join("");
    const tot=o.metric==="words"?fmtK(t):fmt(t);
    if(mini)return `<span class="ylab" title="${cur?"Current year":y}: ${tot}">${cur?"Now":"’"+String(y).slice(2)}</span>${tiles}`;
    return `<span class="ylab">${cur?(compact?"This year":"Current year"):y}</span>${tiles}<span class="tot">${tot}</span>`;};
  // Current year on top (with the month header), then past years newest → oldest in an area that scrolls,
  // so a short tile cuts off the oldest years, never the newest.
  const draw=(c,noHead)=>{
    const cols=`grid-template-columns:${labW}px repeat(12,${c.toFixed(1)}px)${mini?"":` ${totW}px`};gap:${gap}px`;
    let past="";for(let y=CY-1;y>=CY-pastAll;y--)past+=row(y,false);
    el.innerHTML=`<div class="waffle-wrap${mini?" mini":""}"${tileColor(o)?` style="--wf:${tileColor(o)}"`:""}>`+
      (legendGroups.length?`<div class="wf-groups wf-top">${legendGroups.map(([k,c])=>`<span class="wf-g"><span class="sw" style="background:${c}"></span>${escapeHtml(k)}</span>`).join("")}</div>`:"")+
      `<div class="waffle cur" style="${cols}">${noHead?"":`<span></span>${MON.map(m=>`<span class="mh">${m[0]}</span>`).join("")}`+
      `${mini?"":'<span class="tot mh">Total</span>'}`}${row(CY,true)}</div>`+
      (pastAll?`<div class="waffle-past"><div class="waffle" style="${cols}">${past}</div></div>`:"")+
      (showLegend?`<div class="wlegend"><span class="wf-ramp">Fewer ${[0,1,2,3,4,5].map(l=>`<span class="sw wf-l${l}"${dim?` style="background:color-mix(in srgb, var(--muted) ${SHADE[l]}%, var(--surface0))"`:""}></span>`).join("")} More</span></div>`:"")+`</div>`;};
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
  inScope(ctx,finishedBooks()).forEach(b=>{const s=String(b.dateFinished);if(s.length<10)return;const y=+s.slice(0,4);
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
  hlOnly(o,hlInScope(ctx,HL)).forEach(h=>{if(o.count==="fav"&&!h.fav)return;const k=h.key||normTitle(h.title);
    (g[k]=g[k]||{title:h.title||k,items:[]}).items.push(h);});
  let rows=Object.values(g).sort((a,b)=>b.items.length-a.items.length||a.title.localeCompare(b.title));
  if(o.top!=="all")rows=rows.slice(0,+o.top);
  if(!rows.length){el.innerHTML=`<div class="wempty">No ${o.count==="fav"?"favorite ":""}highlights${scopeWord(ctx)||" yet"}.</div>`;return null;}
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

