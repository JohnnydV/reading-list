/* ============ TILE BUILDER: "Create Tile" ============
   One tile type, "custom", whose options depend on the chart type chosen. Each chart type reuses a pre-made
   tile's drawing code with options mapped onto it, so new chart types can be added here over time.
   Options carry when(o) so the editor and the tile's dropdowns only show what the chosen chart uses. */

// chart types, grouped by what they're for: [key, name, group]
const CT=[
  ["bars","Bars","Compare"],["table","Table","Compare"],
  ["donut","Donut","Composition"],["mix","100% bars by year","Composition"],["radar","Radar","Composition"],
  ["lines","Lines by year","Change over time"],["stacked","Stacked bars by year","Change over time"],["timeline","Timeline dots","Change over time"],
  ["map","World map","Geography"],
  ["plane","Two-share plane","Relationship"],
  ["ribbon","Ribbon of numbers","Numbers"]];
const CT_USES={   // which options each chart type uses
  bars:["by","metric","top","orient","color"],table:["by","sort","top"],donut:["by","outer","metric","legend"],
  mix:["by","metric","rows","legend"],radar:["by","metric","top","color"],
  lines:["by","metric","rows","values","top","legend"],stacked:["by","metric","rows","legend"],timeline:["tlColor","tlBy","legend"],
  map:["metric","color"],plane:["x","y","metric","rows","color"],
  ribbon:["period","cells","cell1","cell2","cell3","cell4","cell5","cell6","cell7","cell8"]};
const CT_SIZE={bars:[2,3],table:[4,3],donut:[2,3],mix:[4,3],radar:[2,3],lines:[4,3],stacked:[4,3],timeline:[4,3],map:[4,4],plane:[2,4],ribbon:[4,1]};
const uses=(o,k)=>(CT_USES[(o&&o.chart)||"bars"]||[]).includes(k);

// Ribbon fields: the stat ribbon's numbers, plus shares and "most-read" leaders
const RB_FIELDS=[
  ...STAT_DEFS.map(d=>({k:d.k,label:d.label,f:(st)=>d.f(st)[0]})),
  {k:"pctFic",label:"Share fiction",f:(st,c)=>pctOf(c.done,b=>b.genre==="Fiction")},
  {k:"pctWomen",label:"Share by women authors",f:(st,c)=>pctOf(c.done,b=>valsOf(b,"gender").includes("Women"))},
  {k:"countries",label:"Author countries",f:(st,c)=>fmt(new Set(c.done.flatMap(b=>DIMS.country.vals(b))).size)},
  {k:"topAuthor",label:"Most-read author",f:(st,c)=>leader(c.done,DIMS.author)},
  {k:"topSub",label:"Most-read subgenre",f:(st,c)=>leader(c.done,DIMS.subgenre)},
  {k:"topCountry",label:"Most-read country",f:(st,c)=>leader(c.done,DIMS.country)},
  {k:"medPub",label:"Median year published",f:(st,c)=>{const v=c.done.map(b=>+b.published).filter(Number.isFinite).sort((a,b)=>a-b);
    return v.length?pubLabel(v[Math.floor(v.length/2)],false):"—";}}];
function pctOf(list,f){return list.length?Math.round(list.filter(f).length/list.length*100)+"%":"—";}
function leader(list,dim){const g=groupBy(list,dim,()=>1).sort((a,b)=>b.v-a.v)[0];return g?escapeHtml(g.name):"—";}
const RB_DEFAULT=["books","words","pages","pctFic","topAuthor","topSub","countries","medPub"];

const CUSTOM_OPTS=[
  {k:"chart",label:"Chart type",choices:CT},
  {k:"by",label:"Break down by",choices:o=>(o&&o.chart)==="radar"?dimChoices("genre","author"):dimChoices(),when:o=>uses(o,"by")},
  {k:"outer",label:"Outer ring",choices:o=>[["","None"],...dimChoices(o&&o.by)],when:o=>uses(o,"outer")},
  {k:"tlColor",label:"Color dots by",choices:()=>Object.entries(TL_COLOR),when:o=>uses(o,"tlColor")},
  {k:"tlBy",label:"Place titles by",choices:[["published","Publication year"],["finished","Date finished"]],when:o=>uses(o,"tlBy")},
  {k:"x",label:"Across (x)",choices:()=>shareChoices(),when:o=>uses(o,"x")},
  {k:"y",label:"Up (y)",choices:()=>shareChoices(),when:o=>uses(o,"y")},
  {...MEASURE_OPT,when:o=>uses(o,"metric")},
  {k:"values",label:"Values",choices:TREND_VALUES,when:o=>uses(o,"values")},
  {...YEAR_BY_OPT,k:"rows",label:"Across",when:o=>uses(o,"rows")},
  {k:"sort",label:"Sort by",choices:()=>[...PIVOT_FIGS.filter(f=>!f.gender).map(f=>[f.k,f.label]),["name","A to Z"]],when:o=>uses(o,"sort")},
  {k:"top",label:"Show",choices:[["5","Top 5"],["8","Top 8"],["10","Top 10"],["20","Top 20"],["all","All"]],when:o=>uses(o,"top")},
  {k:"period",label:"Period",choices:Object.entries(PERIODS),when:o=>uses(o,"period")},
  {k:"cells",label:"Cells",choices:[2,3,4,5,6,7,8].map(n=>[String(n),String(n)]),when:o=>uses(o,"cells")},
  ...[1,2,3,4,5,6,7,8].map(i=>({k:"cell"+i,label:"Cell "+i,choices:RB_FIELDS.map(f=>[f.k,f.label]),when:o=>uses(o,"cells")&&i<=(+o.cells||4)})),
  {k:"only",label:"Titles",choices:()=>[["","All titles"],...shareChoices()]},
  {...ORIENT_OPT,when:o=>uses(o,"orient")},
  {...LEGEND_OPT,when:o=>uses(o,"legend")&&!(o.chart==="donut"&&o.outer&&o.outer!==o.by)},
  {...COLOR_OPT,when:o=>uses(o,"color")}];

function customTitle(o){
  const d=DIMS[o.by]||DIMS.genre,m=METRIC_NAME[o.metric||"books"],per=BY_TITLE[o.rows]?BY_TITLE[o.rows].replace(/^by /,"per "):"per year";
  const only=o.only?` (${escapeHtml(sharePick(o.only).v)})`:"";
  const t={bars:`Most-read ${d.plural}`,table:`${d.label} summary`,donut:`${m} by ${d.label.toLowerCase()}`,radar:`${d.label} mix`,
    mix:`${d.label} mix ${BY_TITLE[o.rows]||"by year"}`,stacked:`${m} by ${d.label.toLowerCase()} ${per}`,lines:`${m} by ${d.label.toLowerCase()} ${per}`,
    timeline:`Timeline by ${o.tlBy==="finished"?"date finished":"publication year"}`,map:`${m} by author country of birth`,
    plane:`% ${escapeHtml(sharePick(o.x||"genre|Fiction").v)} and % ${escapeHtml(sharePick(o.y||"gender|Women").v)} ${BY_TITLE[o.rows]||"by year"}`,
    ribbon:`${PERIODS[o.period]||"All years"} <span class="cardsub">${periodRange(o.period||"all")}</span>`}[o.chart||"bars"];
  const ring=o.chart==="donut"&&DIMS[o.outer]&&o.outer!==o.by?DIMS[o.outer]:null;   // a second ring: Composition rings' title
  return (ring?`${d.label} &amp; ${ring.label.toLowerCase()}`:t)+only;
}

function renderDonut(el,inst,ctx){
  const o=inst.opts,dim=DIMS[o.by]||DIMS.genre,measure=metricVal(o);
  const all=groupBy(ctx.list,dim,measure).sort((a,b)=>b.v-a.v);
  if(!all.length){el.innerHTML=`<div class="wempty">No titles${scopeWord(ctx)} have a ${dim.label.toLowerCase()} yet.</div>`;return null;}
  const keep=all.slice(0,10),rest=all.slice(10),gs=rest.length?[...keep,{name:"Other",books:rest.flatMap(g=>g.books),v:rest.reduce((t,g)=>t+g.v,0)}]:keep;
  const tot=gs.reduce((t,g)=>t+g.v,0),muted=cssVar("--muted");
  return new Chart(fillCanvas(el),{type:"doughnut",data:{labels:gs.map(g=>g.name),datasets:[{data:gs.map(g=>g.v),
      backgroundColor:gs.map((g,i)=>g.name==="Other"?hexToRgba(muted,.45):dimColor(dim,g.name,ctx.palette[i%ctx.palette.length])),
      borderColor:cssVar("--panel"),borderWidth:1.5,_books:gs.map(g=>g.books)}]},
    options:{maintainAspectRatio:false,cutout:"55%",onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:o.legend!=="hide",position:"right",labels:{boxWidth:10,boxHeight:10,font:{size:11},color:muted}},
        tooltip:{callbacks:{label:c=>` ${c.label}: ${measureText(o.metric,c.parsed)} (${Math.round(c.parsed/tot*100)}%)`}}}}});
}

function renderRibbon(el,inst,ctx){
  const o=inst.opts,n=+o.cells||4,st=periodStats(o.period||"all",ctx),done=st.done;
  const cells=[...Array(n)].map((_,i)=>RB_FIELDS.find(f=>f.k===o["cell"+(i+1)])||RB_FIELDS.find(f=>f.k===RB_DEFAULT[i])||RB_FIELDS[0]);
  // names and other words get a smaller font than numbers, so they fit
  el.innerHTML=`<div class="wstats rb-cells" style="--rbn:${n}">${cells.map(f=>{const v=String(f.f(st,{done}));
    return stat(f.label,v).replace('class="stat"',/^[\d.,%\/ —MK–-]+$/.test(v)?'class="stat"':'class="stat rb-text" title="'+v.replace(/"/g,"&quot;")+'"');}).join("")}</div>`;
  // as few rows as fit, with the cells spread evenly over them (8 cells → 4 + 4, not 6 + 2)
  const w=el.clientWidth;if(w){const rows=Math.ceil(n*148/w),cols=Math.ceil(n/rows);el.firstChild.style.gridTemplateColumns=`repeat(${cols},minmax(0,1fr))`;}
  return null;
}

function renderCustom(el,inst,ctx){
  const o={...WIDGETS.custom.defOpts,...inst.opts},only=o.only?sharePick(o.only):null;
  if(only){const keep=b=>only.dim.vals(b).includes(only.v),f=ctx.list.filter(keep);ctx={...ctx,list:f,all:ctx.all.filter(keep),only:keep};}
  const as=opts=>({...inst,opts:{...opts,color:o.color}});
  switch(o.chart){
    case "table":return renderPivot(el,{...inst,opts:{by:o.by,sort:o.sort==="titles"?"books":o.sort||"books",top:o.top,cols:"books,words,pages,avg,share,first,last"}},ctx);
    case "donut":return DIMS[o.outer]&&o.outer!==o.by?buildLayers(fillCanvas(el),ctx,{inner:o.by,outer:o.outer,metric:o.metric,legend:o.legend})
      :renderDonut(el,as(o),ctx);
    case "mix":return renderMixYear(el,as({split:o.by,metric:o.metric,rows:o.rows,scale:"share",legend:o.legend}),ctx);
    case "stacked":return renderMixYear(el,as({split:o.by,metric:o.metric,rows:o.rows,scale:"total",legend:o.legend}),ctx);
    case "radar":return renderRadar(el,as({spokes:o.by==="genre"||o.by==="author"?"subgenre":o.by,metric:o.metric,year:"all",top:o.top==="all"?"12":o.top}),ctx);
    case "lines":return renderGroupTrend(el,as({split:o.by,metric:o.metric,rows:o.rows,values:o.values,top:o.top==="all"?"12":o.top,legend:o.legend}),ctx);
    case "timeline":return renderTimeline(el,as({by:o.tlBy,colorBy:o.tlColor,legend:o.legend}),ctx);
    case "map":return renderWorldMap(el,as({metric:o.metric,only:""}),ctx);
    case "plane":return renderSharePlane(el,as({x:o.x,y:o.y,metric:o.metric,rows:o.rows}),ctx);
    case "ribbon":return renderRibbon(el,inst,ctx);
    default:return renderTopGroups(el,as({by:o.by,metric:o.metric,top:o.top==="all"?"20":o.top,orient:o.orient}),ctx);
  }
}

WIDGETS.custom={name:"Custom tile",desc:"Build a tile from a chart type, a breakdown, a measure and the titles to include.",
  size:[2,3],scoped:true,catColors:true,builder:true,
  defOpts:{chart:"bars",by:"genre",tlColor:"genre",tlBy:"published",x:"genre|Fiction",y:"gender|Women",metric:"books",values:"year",
    outer:"",rows:"read",sort:"books",top:"10",period:"all",cells:"4",...Object.fromEntries(RB_DEFAULT.map((k,i)=>["cell"+(i+1),k])),only:"",orient:"h",legend:"show",color:""},
  opts:CUSTOM_OPTS,title:customTitle,
  html:o=>["table","map","ribbon"].includes(o.chart),   // these draw without Chart.js
  render:renderCustom};
QUICK.custom=["by","outer","tlColor","x","y","metric","period","only"];
