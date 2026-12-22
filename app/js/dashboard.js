/* ============ DASHBOARD ============ */
const charts={};
function destroyCharts(){Object.values(charts).forEach(c=>{try{c.destroy();}catch(e){}});}
// A finished reading's share of its pages or word count in each month ("2024-03") or year ("2024") it ran:
// spread evenly over the days from start to finish. With no start date (or one after the finish) it all lands at the finish.
function spreadParts(b,unit){
  const day=x=>new Date(String(x).slice(0,10)+"T12:00:00"),f=day(b.dateFinished);let s=b.dateStarted?day(b.dateStarted):f;
  if(isNaN(f))return new Map();if(isNaN(s)||s>f)s=f;
  const days=Math.round((f-s)/864e5)+1,m=new Map();
  for(const d=new Date(s);d<=f;d.setDate(d.getDate()+1)){
    const k=unit==="year"?String(d.getFullYear()):`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;m.set(k,(m.get(k)||0)+1/days);}
  return m;}
function finishedBooks(){return BOOKS.filter(b=>b.completed!==false && b.dateFinished && !b.abandoned);}
function median(arr){if(!arr.length)return 0;const s=[...arr].sort((a,b)=>a-b);const m=s.length>>1;
  return s.length%2?s[m]:Math.round((s[m-1]+s[m])/2);}
function hexToRgba(hex,a){
  if(typeof hex!=="string"||hex[0]!=="#"||hex.length<7)return hex;
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${a})`;}

/* ===== central category (genre/subgenre) color system ===== */
// Defaults reference Catppuccin var names so they adapt to the active theme.
const DEFAULT_CAT={Fiction:"sapphire",Nonfiction:"peach",
  Fantasy:"mauve","Sci-Fi":"blue","Literary Fiction":"sky",Satire:"teal",Horror:"red",Thriller:"lavender",
  "Politics & Society":"peach",History:"yellow",Science:"green",Biography:"maroon","Long Form":"pink",Policy:"sapphire",
  // regions
  "North America":"blue","Western Europe":"mauve","Eastern Europe":"red","Asia Pacific":"green",
  "Latin America":"yellow","Middle East":"peach","Africa":"teal",
  // gender
  Men:"blue",Women:"pink",Other:"mauve","Non-binary":"mauve"};
const CPP_SWATCHES=["blue","sapphire","sky","teal","green","yellow","peach","maroon","red","mauve","pink","lavender"];
const EXTENDED_SWATCHES=["#e74c3c","#e67e22","#f39c12","#f1c40f","#2ecc71","#16a085","#1abc9c","#3498db",
  "#2980b9","#9b59b6","#8e44ad","#e84393","#fd79a8","#636e72","#b2bec3","#dfe6e9"];
function getCatColors(){return {...(LIB_SET.catColors||{})};}
function saveCatColors(m){setLibSet("catColors",m&&Object.keys(m).length?{...m}:null);saveDash();}   // saveDash: batched save to library.json
function resolveCatValue(v){return v&&v.startsWith("cat:")?cssVar("--"+v.slice(4)):v;}
function catColor(name){
  const ov=getCatColors()[name];
  if(ov)return resolveCatValue(ov);
  if(DEFAULT_CAT[name])return cssVar("--"+DEFAULT_CAT[name]);
  let h=0;for(let i=0;i<name.length;i++)h=(h*31+name.charCodeAt(i))>>>0;
  return cssVar("--"+CPP_SWATCHES[h%CPP_SWATCHES.length]);
}

/* --- card registry & layout --- */
const LAYOUT_KEY="rlDashLayout";   // legacy per-device layout; read once to migrate into library.json

function ribbonsHtml(){
  const now=new Date(), curYear=now.getFullYear();
  const dayOfYear=Math.max(1,Math.floor((now-new Date(curYear,0,0))/864e5));
  const finished=BOOKS.filter(b=>b.completed!==false && b.dateFinished);
  const yrsArr=finished.map(b=>b.year).filter(Boolean);
  const minYear=yrsArr.length?Math.min(...yrsArr):curYear;
  const totalDays=Math.max(1,Math.floor((now-new Date(minYear,0,1))/864e5)+1);
  const curStats=computeStats(BOOKS.filter(b=>b.year===curYear),dayOfYear);
  const allStats=computeStats(BOOKS,totalDays);
  return statRow("Current year",String(curYear),curStats)+
         statRow("All years",(minYear===curYear?String(curYear):minYear+"–"+curYear),allStats);
}

const SCOPE_LABEL={all:"all titles",current:"this year",reading:"currently reading",perennial:"perennials",abandoned:"abandoned titles"};
function scopedBooks(scope){
  const cy=new Date().getFullYear();
  const inProgress=b=>!b.dateFinished && !b.abandoned;
  if(scope==="current")return BOOKS.filter(b=>b.year===cy && !b.abandoned);
  if(scope==="reading")return BOOKS.filter(inProgress);
  if(scope==="perennial")return BOOKS.filter(b=>b.perennial);
  if(scope==="abandoned")return BOOKS.filter(b=>b.abandoned);
  return finishedBooks(); // "all" = your read library
}
// Tiles that gather their own data (highlights, dates) still follow Show: they narrow it with these.
// "All titles" leaves them as they were (every highlight; their own choice of finished or started titles).
function inScope(ctx,books){if(!ctx||!ctx.scope||ctx.scope==="all")return books;const s=new Set(ctx.all);return books.filter(b=>s.has(b));}
function hlInScope(ctx,hls){if(!ctx||!ctx.scope||ctx.scope==="all")return hls;
  const t=new Set(ctx.all.map(b=>bareTitle(b.title)));return hls.filter(h=>t.has(bareTitle(h.key||h.title||"")));}
function scopeWord(ctx){return ctx&&ctx.scope&&ctx.scope!=="all"?` for ${SCOPE_LABEL[ctx.scope]}`:"";}
function dashCtx(){
  const scope=document.getElementById("dashScope").value||"all";
  const all=scopedBooks(scope);
  const allYears=[...new Set(all.map(b=>b.year).filter(Boolean))].sort((a,b)=>a-b);
  const {C,palette}=themeColors();
  const axis={grid:{display:false},ticks:{color:cssVar("--muted")}};                 // category axis (labels shown)
  const valAxis={grid:{display:false},border:{display:false},ticks:{display:false},beginAtZero:true}; // value axis (numbers hidden; we label bar ends)
  return {scope,all,allYears,list:all,C,palette,axis,valAxis,panel:cssVar("--panel"),noLegend:{plugins:{legend:{display:false}}}};
}

/* --- chart builders --- */
// Bars for the per-year charts: by year read (default), or by when the books were first published.
function pubLabel(y,dec){return y<0?`${-y}${dec?"s":""} BC`:`${y}${dec?"s":""}`;}
function yearGroups(ctx){
  if(ctx.by==="pubDecade"||ctx.by==="pubYear"){
    const dec=ctx.by==="pubDecade", k=b=>dec?Math.floor(b.published/10)*10:b.published;
    const bs=ctx.all.filter(b=>b.published);let ks=[...new Set(bs.map(k))].sort((a,b)=>a-b);
    if(dec&&ks.length&&ks[ks.length-1]-ks[0]<=400)ks=Array.from({length:(ks[ks.length-1]-ks[0])/10+1},(_,i)=>ks[0]+i*10);   // keep empty decades so spacing is true
    return {labels:ks.map(x=>pubLabel(x,dec)),groups:ks.map(x=>bs.filter(b=>k(b)===x))};
  }
  const ys=[...new Set(ctx.all.map(b=>b.year).filter(Boolean))].sort((a,b)=>a-b);
  return {labels:ys,groups:ys.map(y=>ctx.all.filter(b=>b.year===y))};
}
// Books, pages or words per year (or per publication year/decade): one bar per year
// spread: pages or word count spread over each reading's days, so a book read across New Year counts in both years
function buildPerYear(id,ctx,metric,color,horiz,spread){
  let {labels:ys,groups}=yearGroups(ctx);const val=metricVal({metric}),short=metric!=="books";
  let data=groups.map(g=>g.reduce((s,b)=>s+val(b),0));
  if(spread&&metric!=="books"&&(ctx.by||"read")==="read"){const per=new Map();   // year → {v, books}
    ctx.all.forEach(b=>spreadParts(b,"year").forEach((sh,y)=>{const p=per.get(+y)||{v:0,books:[]};p.v+=val(b)*sh;p.books.push(b);per.set(+y,p);}));
    ys=[...per.keys()].sort((a,b)=>a-b);data=ys.map(y=>Math.round(per.get(y).v));groups=ys.map(y=>per.get(y).books);}
  return new Chart(id,{type:"bar",data:{labels:ys,datasets:[{data,backgroundColor:color,borderRadius:5,_books:groups}]},
    options:{indexAxis:horiz?"y":"x",maintainAspectRatio:false,layout:{padding:horiz?{right:46}:{top:18}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink"),...(short?{fmt:fmtK}:{})},
        tooltip:{callbacks:{label:c=>" "+measureText(metric,horiz?c.parsed.x:c.parsed.y)}}},
      scales:horiz?{x:ctx.valAxis,y:ctx.axis}:{x:ctx.axis,y:ctx.valAxis}},
    plugins:[barLabels,barRowClicks]});
}
// Draws labels for inner genres (all) and the N largest subgenres (outer), with a halo for legibility.
const sunburstLabels={
  id:"sunburstLabels",
  afterDatasetsDraw(chart,args,opts){
    const ctx=chart.ctx, ink=opts.ink||"#000", pill=opts.pill||"rgba(0,0,0,.55)";
    chart.data.datasets.forEach((ds,di)=>{
      if(!ds._pill)return;   // only the outer ring gets name labels (the inner ring is conveyed by color)
      const meta=chart.getDatasetMeta(di); if(!meta||!meta.data)return;
      const lab=i=>(ds._labels&&ds._labels[i])||"",skip=i=>lab(i)==="Other"||lab(i)==="(unspecified)";   // catch-all slices get no label
      const idxs=ds.data.map((v,i)=>[v,i]).filter(p=>!skip(p[1])).sort((a,b)=>b[0]-a[0]).slice(0,3).filter(p=>p[0]>0).map(p=>p[1]);
      idxs.forEach(i=>{
        const arc=meta.data[i]; if(!arc)return;
        if((arc.endAngle-arc.startAngle)<0.14)return; // skip too-thin arcs
        const ang=(arc.startAngle+arc.endAngle)/2, r=(arc.innerRadius+arc.outerRadius)/2;
        const x=arc.x+Math.cos(ang)*r, y=arc.y+Math.sin(ang)*r;
        const label=(ds._labels&&ds._labels[i])||""; if(!label)return;
        drawPill(ctx,label,x,y,arc.outerRadius*0.85,ink,pill);   // soft capsule chip; wraps long names
      });
    });
  }
};
// Capsule labels for a single-ring doughnut (e.g. gender) — same look as the sunburst's outer ring.
const wedgeLabels={
  id:"wedgeLabels",
  afterDatasetsDraw(chart,args,opts){
    const ctx=chart.ctx, ink=opts.ink||"#000", pill=opts.pill||"rgba(0,0,0,.55)";
    const ds=chart.data.datasets[0]; const meta=chart.getDatasetMeta(0); if(!ds||!meta||!meta.data)return;
    meta.data.forEach((arc,i)=>{
      if(!arc||(arc.endAngle-arc.startAngle)<0.14)return; // skip too-thin slivers
      const label=(ds._labels&&ds._labels[i])||(chart.data.labels&&chart.data.labels[i])||""; if(!label)return;
      const ang=(arc.startAngle+arc.endAngle)/2, r=(arc.innerRadius+arc.outerRadius)/2;
      const x=arc.x+Math.cos(ang)*r, y=arc.y+Math.sin(ang)*r;
      drawPill(ctx,label,x,y,arc.outerRadius*0.85,ink,pill);
    });
  }
};
// Value label just past the end of each bar (works for horizontal indexAxis:"y" and vertical bars).
const barLabels={
  id:"barLabels",
  afterDatasetsDraw(chart,args,opts){
    const horizontal=chart.options.indexAxis==="y";
    const fmtFn=(opts&&opts.fmt)||(v=>String(v));
    const ctx=chart.ctx;
    ctx.save();
    ctx.fillStyle=(opts&&opts.ink)||"#000";
    ctx.font="600 11px -apple-system,Segoe UI,Roboto,sans-serif";
    chart.data.datasets.forEach((ds,di)=>{
      const meta=chart.getDatasetMeta(di); if(!meta||meta.hidden||!meta.data)return;
      meta.data.forEach((el,i)=>{
        const v=ds.data[i]; if(v==null||v===0)return;
        const t=fmtFn(v);
        if(horizontal){ctx.textAlign="left";ctx.textBaseline="middle";ctx.fillText(t,el.x+6,el.y);}
        else{ctx.textAlign="center";ctx.textBaseline="bottom";ctx.fillText(t,el.x,el.y-5);}
      });
    });
    ctx.restore();
  }
};
// Click a bar → floating list of the books in that bucket (datasets carry _books aligned to labels).
// In a bar chart, anywhere in a bar's row or column counts, including its label, so thin bars are easy to hit.
function barBooksTarget(e,els,chart){
  if(els&&els.length)return els[0];
  if(chart.config.type!=="bar"||!e)return null;
  const horiz=chart.options.indexAxis==="y", sc=horiz?chart.scales.y:chart.scales.x;
  if(!sc)return null;
  const p=horiz?e.y:e.x, n=(chart.data.labels||[]).length;
  if(horiz?(p<sc.top||p>sc.bottom):(p<sc.left||p>sc.right))return null;
  const i=Math.round(sc.getValueForPixel(p));
  return i>=0&&i<n?{datasetIndex:0,index:i}:null;
}
function barBooksHover(e,els,chart){
  const c=chart&&chart.canvas;if(c)c.style.cursor=barBooksTarget(e,els,chart)?"pointer":"";
}
// Chart.js only reports clicks inside the plot area; this passes clicks and hovers on the axis labels through too.
const barRowClicks={id:"barRowClicks",afterEvent(chart,args){
  if(args.inChartArea)return;const e=args.event;
  if(e.type==="click")barBooksOnClick(e,[],chart);else if(e.type==="mousemove")barBooksHover(e,[],chart);}};
function barBooksOnClick(e,els,chart){
  const el=barBooksTarget(e,els,chart);if(!el)return;
  const ds=chart.data.datasets[el.datasetIndex];
  const books=(ds&&ds._books&&ds._books[el.index])||[];
  const label=(ds&&ds._labels&&ds._labels[el.index])||(chart.data.labels&&chart.data.labels[el.index])||"";
  showBarBooks(String(label), books);
}
function showBarBooks(label,books){
  const t=document.getElementById("barBooksTitle"), body=document.getElementById("barBooksBody");
  t.textContent=`${label} — ${books.length} title${books.length!==1?"s":""}`;
  const sorted=[...books].sort((a,b)=>String(a.title||"").localeCompare(String(b.title||"")));
  body.innerHTML=books.length?sorted.map((b,i)=>{
    const au=authorLine(b);
    return `<div class="bb-item clickable" data-i="${i}" role="button" tabindex="0"><div class="bb-title">${escapeHtml(b.title||"Untitled")}</div>${au?`<div class="bb-author">${escapeHtml(au)}</div>`:""}</div>`;
  }).join(""):`<div class="muted" style="font-size:12.5px">No titles.</div>`;
  body.onclick=e=>{const it=e.target.closest(".bb-item[data-i]");if(it)openProfile(sorted[+it.dataset.i],sorted);};
  body.onkeydown=e=>{if(e.key==="Enter"){const it=e.target.closest(".bb-item[data-i]");if(it)openProfile(sorted[+it.dataset.i],sorted);}};
  const w=document.getElementById("barBooksWin");
  w.style.left="50%";w.style.top="90px";w.style.transform="translateX(-50%)";w.style.width="380px";w.style.height="460px";w.style.position="fixed";w.style.margin="0";w.style.display="flex";if(typeof fitPane==="function")fitPane(w);
}
// Composition rings: an inner ring (e.g. genre) and an outer ring that splits each inner slice (e.g. subgenre).
// Either layer can be left out, which draws a single ring. Each ring keeps its 12 largest slices; the rest join "Other".
const RING_MAX=12;
function ringSlices(books,dim,key,measure,order){
  let gs=groupBy(books,dim,measure).filter(g=>g.v>0);
  const ord=order&&catList(key);
  gs.sort((a,b)=>ord?((ord.indexOf(a.name)+1||999)-(ord.indexOf(b.name)+1||999))||b.v-a.v:b.v-a.v);
  if(gs.length>RING_MAX){const rest=gs.slice(RING_MAX-1);gs=[...gs.slice(0,RING_MAX-1),{name:"Other",other:true,books:rest.flatMap(g=>g.books),v:rest.reduce((t,g)=>t+g.v,0)}];}
  const none=books.filter(b=>!dim.vals(b).length);   // titles without this value still fill their share of the ring
  if(none.length){const v=none.reduce((t,b)=>t+measure(b),0);if(v>0)gs.push({name:"(unspecified)",other:true,books:none,v});}
  return gs;
}
function buildLayers(id,ctx,o){
  const IN=DIMS[o.inner],OUT=DIMS[o.outer]&&o.outer!==o.inner?DIMS[o.outer]:null,measure=metricVal(o),muted=hexToRgba(cssVar("--muted"),.45);
  const col=(dim,g,fb)=>g.other?muted:dimColor(dim,g.name,fb);
  const pal=ctx.palette,ink=cssVar("--ink"),pill=hexToRgba(ctx.panel,0.78);
  const tip={callbacks:{title:cs=>{const c=cs[0];return c?(c.dataset._labels[c.dataIndex]||""):"";},
    label:c=>{const tot=c.dataset.data.reduce((a,b)=>a+b,0);return ` ${measureText(o.metric,c.parsed)} (${tot?Math.round(c.parsed/tot*100):0}%)`;}}};
  const base={maintainAspectRatio:false,cutout:"26%",onClick:barBooksOnClick,onHover:barBooksHover};
  const one=IN||OUT,oneKey=IN?o.inner:o.outer;
  if(!IN||!OUT){   // a single ring
    const gs=ringSlices(ctx.list,one,oneKey,measure,oneKey==="genre");
    const note=typeof multiNote==="function"&&ctx.list.some(b=>one.vals(b).length>1)?multiNote(one):"";
    return new Chart(id,{type:"doughnut",data:{labels:gs.map(g=>g.name),datasets:[{data:gs.map(g=>g.v),
        backgroundColor:gs.map((g,i)=>col(one,g,pal[i%pal.length])),borderColor:segLine(),borderWidth:0.5,_labels:gs.map(g=>g.name),_books:gs.map(g=>g.books)}]},
      options:{...base,plugins:{legend:{display:false},wedgeLabels:{ink,pill},tooltip:tip,
        subtitle:{display:!!note,text:note,position:"bottom",color:cssVar("--muted"),font:{size:11}}}},
      plugins:[wedgeLabels]});
  }
  const inner=ringSlices(ctx.list,IN,o.inner,measure,o.inner==="genre");
  const innerCols=inner.map((g,i)=>col(IN,g,pal[i%pal.length]));
  const outer=[],outerCols=[];
  inner.forEach((g,i)=>ringSlices(g.books,OUT,o.outer,measure,false).forEach((s,j)=>{
    outer.push({...s,label:s.name});outerCols.push(s.other?muted:OUT.cat||OUT.color?dimColor(OUT,s.name,pal[j%pal.length]):hexToRgba(innerCols[i],.55+.45*(j%3)/2));}));
  // Chart.js draws the first dataset as the outermost ring
  return new Chart(id,{type:"doughnut",data:{labels:outer.map(s=>s.name),datasets:[
      {data:outer.map(s=>s.v),backgroundColor:outerCols,borderColor:segLine(),borderWidth:0.5,weight:1.1,_pill:true,_labels:outer.map(s=>s.name),_books:outer.map(s=>s.books)},
      {data:inner.map(g=>g.v),backgroundColor:innerCols,borderColor:segLine(),borderWidth:0.5,weight:0.7,_labels:inner.map(g=>g.name),_books:inner.map(g=>g.books)}]},
    options:{...base,plugins:{legend:{display:false},sunburstLabels:{ink,pill},tooltip:tip}},
    plugins:[sunburstLabels]});
}

