/* ============ DASHBOARD ============ */
const charts={};
function destroyCharts(){Object.values(charts).forEach(c=>{try{c.destroy();}catch(e){}});}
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
  Men:"blue",Women:"pink","Non-binary":"mauve"};
const CAT_KEY="rlCatColors";
const CPP_SWATCHES=["blue","sapphire","sky","teal","green","yellow","peach","maroon","red","mauve","pink","lavender"];
const EXTENDED_SWATCHES=["#e74c3c","#e67e22","#f39c12","#f1c40f","#2ecc71","#16a085","#1abc9c","#3498db",
  "#2980b9","#9b59b6","#8e44ad","#e84393","#fd79a8","#636e72","#b2bec3","#dfe6e9"];
function getCatColors(){try{return JSON.parse(localStorage.getItem(CAT_KEY))||{};}catch(e){return {};}}
function saveCatColors(m){localStorage.setItem(CAT_KEY,JSON.stringify(m));saveDash();}   // saveDash: batched save to library.json
function resolveCatValue(v){return v&&v.startsWith("cat:")?cssVar("--"+v.slice(4)):v;}
function catColor(name){
  const ov=getCatColors()[name];
  if(ov)return resolveCatValue(ov);
  if(DEFAULT_CAT[name])return cssVar("--"+DEFAULT_CAT[name]);
  let h=0;for(let i=0;i<name.length;i++)h=(h*31+name.charCodeAt(i))>>>0;
  return cssVar("--"+CPP_SWATCHES[h%CPP_SWATCHES.length]);
}

/* --- card registry & layout --- */
const CARD_DEFS={
  genre:{title:'Genre &amp; subgenre <span class="cardsub">· inner: genre, outer: subgenre</span>',name:"Genre & subgenre",build:buildGenre},
  gender:{title:"Author gender",name:"Author gender",build:buildGender},
  region:{title:"Titles by region",name:"Titles by region",build:buildRegion},
  sub:{title:"Top subgenres",name:"Top subgenres",build:buildSub},
  booksYear:{title:"Titles per year",pubTitle:"Titles",name:"Titles per year",build:buildBooksYear},
  wordsYear:{title:"Words read per year",pubTitle:"Words read",name:"Words read per year",build:buildWordsYear},
};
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
function buildBooksYear(id,ctx){
  const {labels:ys,groups}=yearGroups(ctx);
  return new Chart(id,{type:"bar",data:{labels:ys,datasets:[{data:groups.map(g=>g.length),backgroundColor:ctx.C.blue,borderRadius:5,_books:groups}]},
    options:{maintainAspectRatio:false,layout:{padding:{top:18}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")}},
      scales:{x:ctx.axis,y:ctx.valAxis}},
    plugins:[barLabels,barRowClicks]});
}
function buildWordsYear(id,ctx){
  const {labels:ys,groups}=yearGroups(ctx);
  const data=groups.map(g=>g.reduce((s,b)=>s+wordsOf(b),0));
  return new Chart(id,{type:"bar",data:{labels:ys,datasets:[{data,backgroundColor:ctx.C.mauve,borderRadius:5,_books:groups}]},
    options:{maintainAspectRatio:false,layout:{padding:{top:18}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink"),fmt:fmtK},
        tooltip:{callbacks:{label:c=>fmt(c.parsed.y)+" words"}}},
      scales:{x:ctx.axis,y:ctx.valAxis}},
    plugins:[barLabels,barRowClicks]});
}
// Draws labels for inner genres (all) and the N largest subgenres (outer), with a halo for legibility.
const sunburstLabels={
  id:"sunburstLabels",
  afterDatasetsDraw(chart,args,opts){
    const ctx=chart.ctx, ink=opts.ink||"#000", pill=opts.pill||"rgba(0,0,0,.55)";
    chart.data.datasets.forEach((ds,di)=>{
      if(di===0)return;   // inner genre ring: no labels (genres conveyed by color)
      const meta=chart.getDatasetMeta(di); if(!meta||!meta.data)return;
      const idxs=ds.data.map((v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]).slice(0,3).filter(p=>p[0]>0).map(p=>p[1]);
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
  w.style.left="50%";w.style.top="90px";w.style.transform="translateX(-50%)";w.style.width="380px";w.style.height="460px";w.style.position="fixed";w.style.margin="0";w.style.display="flex";
}
function buildGenre(id,ctx){
  // inner ring: each genre (in list order); outer ring: its subgenres, largest first
  const genres=catList("genre"),gset=ctx.list.filter(b=>genres.includes(b.genre));
  const subsFor=g=>{const m={};gset.filter(b=>b.genre===g).forEach(b=>{const s=b.subgenre||"(unspecified)";m[s]=(m[s]||0)+1;});
    return Object.entries(m).sort((a,b)=>b[1]-a[1]);};
  const groups=genres.map(g=>[g,subsFor(g)]).filter(([,ss])=>ss.length);
  const innerLabels=groups.map(([g])=>g), innerData=groups.map(([,ss])=>ss.reduce((s,e)=>s+e[1],0));
  const outerLabels=groups.flatMap(([,ss])=>ss.map(e=>e[0]));
  const outerData=groups.flatMap(([,ss])=>ss.map(e=>e[1]));
  const outerColors=outerLabels.map(catColor);   // per-subgenre color (consistent app-wide)
  // books behind each wedge (inner = genre, outer = subgenre) for click-to-list
  const innerBooks=groups.map(([g])=>gset.filter(b=>b.genre===g));
  const outerBooks=groups.flatMap(([g,ss])=>ss.map(([s])=>gset.filter(b=>b.genre===g&&(b.subgenre||"(unspecified)")===s)));
  const ink=cssVar("--ink");
  return new Chart(id,{type:"doughnut",data:{labels:outerLabels,datasets:[
      {data:innerData,backgroundColor:innerLabels.map(catColor),borderColor:cssVar("--ink"),borderWidth:0.5,weight:0.7,_labels:innerLabels,_books:innerBooks},
      {data:outerData,backgroundColor:outerColors,borderColor:cssVar("--ink"),borderWidth:0.5,weight:1.1,_labels:outerLabels,_books:outerBooks}]},
    options:{maintainAspectRatio:false,cutout:"26%",onClick:barBooksOnClick,onHover:barBooksHover,plugins:{legend:{display:false},
      sunburstLabels:{ink:ink,pill:hexToRgba(ctx.panel,0.78)},
      tooltip:{callbacks:{title:cs=>{const c=cs[0];if(!c)return "";const ds=c.dataset;return (ds._labels&&ds._labels[c.dataIndex])||c.label||"";},
        label:c=>{const ds=c.dataset,tot=ds.data.reduce((a,b)=>a+b,0);return ` ${fmt(c.parsed)} title${c.parsed===1?"":"s"} (${tot?Math.round(c.parsed/tot*100):0}%)`;}}}}},
    plugins:[sunburstLabels]});
}
function buildGender(id,ctx){
  const genders=catList("gender")
    .map(g=>[g,ctx.list.filter(b=>hasVal(b,"gender",g))]).filter(p=>p[1].length);
  const many=ctx.list.some(b=>valsOf(b,"gender").length>1);
  const ink=cssVar("--ink");
  return new Chart(id,{type:"doughnut",data:{labels:genders.map(p=>p[0]),
    datasets:[{data:genders.map(p=>p[1].length),backgroundColor:genders.map(p=>catColor(p[0])),borderColor:ink,borderWidth:0.5,_labels:genders.map(p=>p[0]),_books:genders.map(p=>p[1])}]},
    options:{maintainAspectRatio:false,cutout:"26%",onClick:barBooksOnClick,onHover:barBooksHover,plugins:{legend:{display:false},
      subtitle:{display:many,text:ORIGIN_NOTE.gender,position:"bottom",color:cssVar("--muted"),font:{size:11}},
      wedgeLabels:{ink:ink,pill:hexToRgba(ctx.panel,0.78)},
      tooltip:{callbacks:{title:cs=>{const c=cs[0];if(!c)return "";const ds=c.dataset;return (ds._labels&&ds._labels[c.dataIndex])||c.label||"";},
        label:c=>{const ds=c.dataset,tot=ds.data.reduce((a,b)=>a+b,0);return ` ${fmt(c.parsed)} title${c.parsed===1?"":"s"} (${tot?Math.round(c.parsed/tot*100):0}%)`;}}}}},
    plugins:[wedgeLabels]});
}
function buildRegion(id,ctx){
  const pairs=catList("region").map(r=>[r,ctx.list.filter(b=>hasVal(b,"region",r))]).filter(p=>p[1].length).sort((a,b)=>b[1].length-a[1].length);
  const many=ctx.list.some(b=>valsOf(b,"region").length>1);
  return new Chart(id,{type:"bar",data:{labels:pairs.map(p=>p[0]),
    datasets:[{data:pairs.map(p=>p[1].length),backgroundColor:pairs.map(p=>catColor(p[0])),borderRadius:5,_books:pairs.map(p=>p[1])}]},
    options:{indexAxis:"y",maintainAspectRatio:false,layout:{padding:{right:40}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")},
        subtitle:{display:many,text:ORIGIN_NOTE.region,position:"bottom",color:cssVar("--muted"),font:{size:11}}},
      scales:{x:ctx.valAxis,y:wrapYAxis(ctx)}},
    plugins:[barLabels,barRowClicks]});
}
function buildSub(id,ctx){
  const m={};ctx.list.forEach(b=>{if(b.subgenre)(m[b.subgenre]=m[b.subgenre]||[]).push(b);});
  const pairs=Object.entries(m).sort((a,b)=>b[1].length-a[1].length).slice(0,8);
  return new Chart(id,{type:"bar",data:{labels:pairs.map(p=>p[0]),
    datasets:[{data:pairs.map(p=>p[1].length),backgroundColor:pairs.map(p=>catColor(p[0])),borderRadius:5,_books:pairs.map(p=>p[1])}]},
    options:{indexAxis:"y",maintainAspectRatio:false,layout:{padding:{right:40}},onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},barLabels:{ink:cssVar("--ink")}},
      scales:{x:ctx.valAxis,y:wrapYAxis(ctx)}},
    plugins:[barLabels,barRowClicks]});
}

