/* ============ SUMMARY TILES: rankings, mix by year, summary table, world map ============ */
// Each groups the titles in Show by one "dimension" (author, subgenre, region…) and measures them in
// books, pages or words. A title with several authors counts once for each of its authors' values.

// Country names as the map spells them (the library may use older or shorter names)
const MAP_COUNTRY={"United States of America":"United States",USA:"United States",US:"United States",
  UK:"United Kingdom",England:"United Kingdom",Scotland:"United Kingdom",Wales:"United Kingdom","Northern Ireland":"United Kingdom",
  "Great Britain":"United Kingdom",Korea:"South Korea","Republic of Korea":"South Korea","Czech Republic":"Czechia",
  "People's Republic of China":"China","Kingdom of the Netherlands":"Netherlands",Holland:"Netherlands",
  "Russian Federation":"Russia","Côte d'Ivoire":"Ivory Coast","Congo":"Republic of the Congo","DR Congo":"Democratic Republic of the Congo",
  Burma:"Myanmar",Swaziland:"Eswatini",Macedonia:"North Macedonia","Türkiye":"Turkey"};
const mapCountry=c=>MAP_COUNTRY[c]||c;

// "New or returning author": a title is by a new author when none of its authors appears in an earlier reading
let NEW_AUTH=null,NEW_AUTH_FOR=null;
function newAuthorMap(){
  if(NEW_AUTH&&NEW_AUTH_FOR===BOOKS)return NEW_AUTH;
  const seen=new Set(),m=new Map(),when=b=>b.dateFinished||b.dateStarted||(b.year?b.year+"-12-31":"9999");
  [...BOOKS].sort((a,b)=>String(when(a)).localeCompare(String(when(b)))).forEach(b=>{
    const names=authorsOf(b).map(a=>personName(a).toLowerCase()).filter(Boolean);
    m.set(b,names.length&&!names.some(n=>seen.has(n))?"New author":"Returning author");names.forEach(n=>seen.add(n));});
  NEW_AUTH=m;NEW_AUTH_FOR=BOOKS;return m;
}
const NEW_AUTH_COLORS={"New author":"green","Returning author":"blue"};

const DIMS={
  author:{short:"Author",label:"Author",plural:"authors",vals:b=>[...new Set(authorsOf(b).map(personName).filter(Boolean))]},
  genre:{short:"Genre",label:"Genre",plural:"genres",cat:true,vals:b=>b.genre?[b.genre]:[]},
  subgenre:{short:"Subgenre",label:"Subgenre",plural:"subgenres",cat:true,vals:b=>b.subgenre?[b.subgenre]:[]},
  region:{short:"Region",label:"Author region",plural:"regions",cat:true,vals:b=>valsOf(b,"region")},
  country:{short:"Country",label:"Author country of birth",plural:"countries",vals:b=>[...new Set(valsOf(b,"country").map(mapCountry))]},
  gender:{short:"Gender",label:"Author gender",plural:"author genders",cat:true,vals:b=>valsOf(b,"gender")},
  tag:{short:"Tag",label:"Tag",plural:"tags",feature:"tags",vals:b=>typeof bookTags==="function"?bookTags(b):[]},
  lang:{short:"Language",label:"Original language",plural:"languages",vals:b=>b.lang?[b.lang]:[]},
  decade:{short:"Decade",label:"Decade published",plural:"decades",vals:b=>b.published?[pubLabel(Math.floor(b.published/10)*10,true)]:[]},
  newAuthor:{short:"New or returning",label:"New or returning author",plural:"new and returning authors",vals:b=>[newAuthorMap().get(b)||"Returning author"],
    color:v=>cssVar("--"+NEW_AUTH_COLORS[v])},
};
function dimChoices(...skip){return Object.entries(DIMS).filter(([k,d])=>!skip.includes(k)&&(!d.feature||featureOn(d.feature))).map(([k,d])=>[k,d.label]);}
function dimOf(o,key){return DIMS[o&&o[key]]||DIMS.author;}
function dimColor(d,v,fallback){return d.color?d.color(v):d.cat?catColor(v):fallback;}
// {value → {books:[…], v:measure}} for the titles in `books`
function groupBy(books,dim,measure){
  const m=new Map();
  books.forEach(b=>dim.vals(b).forEach(v=>{let g=m.get(v);if(!g)m.set(v,g={name:v,books:[],v:0});g.books.push(b);g.v+=measure(b);}));
  return [...m.values()];
}
const MEASURE_UNIT={books:["book","books"],pages:["page","pages"],words:["word","words"]};
function measureText(metric,v){const u=MEASURE_UNIT[metric]||MEASURE_UNIT.books;
  return metric==="words"?`${fmtK(Math.round(v))} words`:`${fmt(Math.round(v))} ${v===1?u[0]:u[1]}`;}
const MEASURE_OPT={...METRIC_OPT,label:"Measure"};
const TOP_OPT={k:"top",label:"Show",choices:[["10","Top 10"],["20","Top 20"],["all","All"]]};
function multiNote(dim){return dim===DIMS.author?"Titles with more than one author count once for each."
  :dim===DIMS.region||dim===DIMS.country||dim===DIMS.gender?ORIGIN_NOTE[dim===DIMS.gender?"gender":"region"]:"";}

/* --- tile: top authors / subgenres / … (horizontal bars, scrolls inside the tile) --- */
/* --- tile: Count bars — a bar for each title, author, subgenre, country…, counting titles, pages, words or highlights,
   optionally split into segments by another field; the total is labeled at the end of each bar --- */
const TITLE_DIM={short:"Title",label:"Title",plural:"titles",vals:b=>b.title?[b.title]:[]};
const COUNT_METRICS=[["books","Titles"],["pages","Pages"],["words","Word count"],["hl","Highlights"],["fav","Favorite highlights"]];
const barDim=k=>k==="title"?TITLE_DIM:DIMS[k]||DIMS.author;
// highlights for each title in the library (a highlight whose title matches no book is left out)
function hlByBook(fav){const byKey=new Map(),out=new Map();
  HL.forEach(h=>{if(fav&&!h.fav)return;const k=h.key||normTitle(h.title||"");(byKey.get(k)||byKey.set(k,[]).get(k)).push(h);});
  byKey.forEach((items,k)=>{const b=bookForHighlightKey(k);if(b)out.set(b,[...(out.get(b)||[]),...items]);});
  return out;}
function renderTopGroups(el,inst,ctx){
  const o={...WIDGETS.topGroups.defOpts,...inst.opts},dim=barDim(o.by),isHl=o.metric==="hl"||o.metric==="fav";
  const hl=isHl?hlByBook(o.metric==="fav"):null;
  const measure=isHl?(b=>(hl.get(b)||[]).length):metricVal(o);
  // highlights can belong to titles still being read, so "All titles" counts every title for them
  let list=isHl&&(!ctx.scope||ctx.scope==="all")?BOOKS:ctx.list;
  if(o.only){const pk=sharePick(o.only);list=list.filter(b=>pk.dim.vals(b).includes(pk.v));}
  let rows=groupBy(list,dim,measure).filter(g=>g.v>0).sort((a,b)=>b.v-a.v||a.name.localeCompare(b.name));
  if(o.top!=="all")rows=rows.slice(0,+o.top||10);
  const what=isHl?(o.metric==="fav"?"favorite highlights":"highlights"):"titles";
  if(!rows.length){el.innerHTML=`<div class="wempty">No ${what}${scopeWord(ctx)} to count yet.</div>`;return null;}
  const vert=o.orient==="v";   // vertical bars widen the plot (scrolling sideways) instead of growing taller
  el.innerHTML=vert?`<div class="wscroll wscroll-x"><div class="wlist" style="height:100%;width:max(100%,${rows.length*44+60}px)"><canvas></canvas></div></div>`
    :`<div class="wscroll"><div class="wlist" style="height:max(100%,${rows.length*28+(o.split?60:24)}px)"><canvas></canvas></div></div>`;
  const fill=tileColor(o)||ctx.C[isHl?"teal":"blue"],muted=cssVar("--muted"),num=v=>o.metric==="words"?fmtK(v):fmt(v);
  const sub=o.split&&o.split!==o.by&&DIMS[o.split];
  let datasets;
  if(sub){   // segments: each title counts once, under its first value of the split field, so segments add up to the bar
    const segOf=b=>sub.vals(b)[0]||"(unspecified)";
    const tot=new Map();rows.forEach(r=>r.books.forEach(b=>{const k=segOf(b);tot.set(k,(tot.get(k)||0)+measure(b));}));
    const ord=[...tot].sort((a,b)=>b[1]-a[1]).map(e=>e[0]),keep=ord.filter(k=>k!=="(unspecified)").slice(0,8);
    if(o.split==="decade")keep.sort();   // decades read in order
    const keys=[...keep,...(ord.length>keep.length?["Other"]:[])],keyOf=b=>keep.includes(segOf(b))?segOf(b):"Other";
    datasets=keys.map((k,i)=>{const bs=rows.map(r=>r.books.filter(b=>keyOf(b)===k));
      return {label:k,data:bs.map(x=>x.reduce((t,b)=>t+measure(b),0)),_books:bs,_labels:rows.map(r=>`${r.name} · ${k}`),
        backgroundColor:k==="Other"?hexToRgba(muted,.45):dimColor(sub,k,ctx.palette[i%ctx.palette.length]),borderColor:segLine(),borderWidth:0.5,maxBarThickness:18};});
  } else datasets=[{data:rows.map(r=>r.v),backgroundColor:rows.map(r=>tileColor(o)||(dim.cat||dim.color?dimColor(dim,r.name,fill):fill)),
      borderRadius:4,maxBarThickness:18,_books:rows.map(r=>r.books),_labels:rows.map(r=>r.name)}];
  const totals={id:"barTotals",afterDatasetsDraw(chart){const g=chart.ctx;g.save();g.font=`600 11px ${LABEL_FONT}`;g.fillStyle=cssVar("--ink");
    g.textAlign=vert?"center":"left";g.textBaseline=vert?"bottom":"middle";
    rows.forEach((r,i)=>{let x=null,y=null;chart.data.datasets.forEach((d,di)=>{const m=chart.getDatasetMeta(di);if(m.hidden||!m.data[i]||!d.data[i])return;
      const bar=m.data[i];if(vert){y=Math.min(y??1e9,bar.y);x=bar.x;}else{x=Math.max(x??-1e9,bar.x);y=bar.y;}});
      const t=chart.data.datasets.reduce((s,d,di)=>s+(chart.getDatasetMeta(di).hidden?0:d.data[i]||0),0);
      if(x!=null&&t)g.fillText(num(t),vert?x:x+6,vert?y-4:y);});g.restore();}};
  const val=c=>vert?c.parsed.y:c.parsed.x;
  // highlights open as a list of passages; other counts open the titles
  const click=isHl?(e,els,chart)=>{const t=barBooksTarget(e,els,chart);if(!t)return;const ds=chart.data.datasets[t.datasetIndex];
      const items=(ds._books[t.index]||[]).flatMap(b=>hl.get(b)||[]);if(items.length)showHlItems(ds._labels[t.index],items);}:barBooksOnClick;
  return new Chart(el.querySelector("canvas"),{type:"bar",data:{labels:rows.map(r=>r.name),datasets},
    options:{indexAxis:vert?"x":"y",maintainAspectRatio:false,layout:{padding:vert?{top:18}:{right:52}},onClick:click,onHover:barBooksHover,
      plugins:{legend:{display:!!sub&&o.legend!=="hide",position:"bottom",labels:{boxWidth:10,boxHeight:10,font:{size:11},color:muted}},
        tooltip:{callbacks:{title:cs=>cs[0]?(cs[0].dataset._labels[cs[0].dataIndex]||""):"",
          label:c=>" "+(isHl?`${fmt(val(c))} ${val(c)===1?what.replace(/s$/,""):what}`:measureText(o.metric,val(c)))+(o.metric!=="books"?` · ${c.dataset._books[c.dataIndex].length} title${c.dataset._books[c.dataIndex].length===1?"":"s"}`:"")}},
        subtitle:{display:!sub&&!!multiNote(dim)&&list.some(b=>dim.vals(b).length>1),text:multiNote(dim),position:"bottom",color:muted,font:{size:11}}},
      scales:vert?{x:{...ctx.axis,stacked:!!sub,ticks:{...(ctx.axis.ticks||{}),autoSkip:false,maxRotation:60,callback(v){const l=this.getLabelForValue(v);return l.length>22?l.slice(0,21)+"…":l;}}},y:{...ctx.valAxis,stacked:!!sub}}
        :{x:{...ctx.valAxis,stacked:!!sub},y:{...wrapYAxis(ctx,0.36),stacked:!!sub}}},
    plugins:[totals,barRowClicks]});
}

/* --- tile: mix by year (100% or stacked horizontal bars) --- */
function renderMixYear(el,inst,ctx){
  const o=inst.opts,dim=dimOf(o,"split"),measure=metricVal(o),share=o.scale!=="total";
  const {labels,groups}=yearGroups({...ctx,by:o.rows||"read"});
  if(!labels.length){el.innerHTML=`<div class="wempty">No titles${scopeWord(ctx)} to show.</div>`;return null;}
  // the biggest values overall get their own color; the rest share "Other"
  const MAXK=o.split==="subgenre"||o.split==="author"||o.split==="country"||o.split==="tag"?8:12;
  const tot=groupBy(ctx.list,dim,measure).sort((a,b)=>b.v-a.v),keep=tot.slice(0,MAXK).map(g=>g.name);
  const order=dim.cat?[...catList(o.split==="subgenre"?"subgenre":o.split),...keep].filter((v,i,a)=>keep.includes(v)&&a.indexOf(v)===i):keep;
  const other=tot.length>keep.length?"Other":null,keys=other?[...order,other]:order;
  const rowsBooks=groups.map(bs=>{const g={};keys.forEach(k=>g[k]=[]);
    bs.forEach(b=>dim.vals(b).forEach(v=>{const k=keep.includes(v)?v:other;if(k)g[k].push(b);}));return g;});
  const rowTot=rowsBooks.map(g=>keys.reduce((s,k)=>s+g[k].reduce((t,b)=>t+measure(b),0),0));
  const muted=cssVar("--muted");
  const datasets=keys.map((k,i)=>({label:k,
    data:rowsBooks.map((g,r)=>{const v=g[k].reduce((t,b)=>t+measure(b),0);return share?(rowTot[r]?v/rowTot[r]*100:0):v;}),
    _raw:rowsBooks.map(g=>g[k].reduce((t,b)=>t+measure(b),0)),_books:rowsBooks.map(g=>g[k]),_labels:labels.map(l=>`${l} · ${k}`),
    backgroundColor:k===other?hexToRgba(muted,.45):dimColor(dim,k,ctx.palette[i%ctx.palette.length]),borderColor:segLine(),borderWidth:0.5,maxBarThickness:22}));
  // percent labels inside segments that are wide enough
  const segLabels={id:"segLabels",afterDatasetsDraw(chart){if(!share)return;const g=chart.ctx;g.save();g.font=`600 10.5px ${LABEL_FONT}`;
    g.textAlign="center";g.textBaseline="middle";g.fillStyle=cssVar("--crust");
    chart.data.datasets.forEach((ds,di)=>{const meta=chart.getDatasetMeta(di);if(meta.hidden)return;meta.data.forEach((bar,i)=>{
      const v=ds.data[i],w=Math.abs(bar.x-bar.base);if(v>=6&&w>30&&bar.height>=12)g.fillText(Math.round(v)+"%",(bar.x+bar.base)/2,bar.y);});});g.restore();}};
  return new Chart(fillCanvas(el),{type:"bar",data:{labels,datasets},
    options:{indexAxis:"y",maintainAspectRatio:false,onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:o.legend!=="hide",position:"bottom",labels:{boxWidth:10,boxHeight:10,font:{size:11},color:muted}},
        tooltip:{callbacks:{title:cs=>cs[0]?`${cs[0].label} · ${cs[0].dataset.label}`:"",
          label:c=>{const raw=c.dataset._raw[c.dataIndex];return " "+measureText(o.metric,raw)+(share?` (${Math.round(c.parsed.x)}%)`:"");}}}},
      scales:{x:{stacked:true,max:share?100:undefined,grid:{display:false},border:{display:false},ticks:{display:false}},
        y:{...ctx.axis,stacked:true,reverse:(o.rows||"read")==="read"&&o.order!=="old"}}},
    plugins:[segLabels]});
}

/* --- tile: summary table by author / subgenre / … --- */
/* --- tile: Summary table, a pivot table ---
   Rows: years (read or published) or a category. Columns: summary figures (a checklist), or a second field with a
   column for each of its values, each cell showing the chosen value. Totals on both sides; select a row or cell to see its titles. */
const sumOf=(bs,f)=>bs.reduce((s,b)=>s+f(b),0);
const PIVOT_FIGS=[
  {k:"books",label:"Titles",n:bs=>bs.length},
  {k:"words",label:"Word count",n:bs=>sumOf(bs,wordsOf)},
  {k:"pages",label:"Pages",n:bs=>sumOf(bs,b=>b.pages||0)},
  {k:"avg",label:"Avg. pages",n:bs=>bs.length?Math.round(sumOf(bs,b=>b.pages||0)/bs.length):null},
  {k:"median",label:"Median pages",n:bs=>bs.length?median(bs.map(b=>b.pages||0)):null},
  {k:"wpp",label:"Words per page",n:bs=>{const p=sumOf(bs,b=>b.pages||0);return p?Math.round(sumOf(bs,wordsOf)/p):null;}},
  {k:"fic",label:"Fiction",n:bs=>bs.filter(b=>b.genre==="Fiction").length},
  {k:"nonfic",label:"Nonfiction",n:bs=>bs.filter(b=>b.genre==="Nonfiction").length},
  {k:"genders",label:"Author genders (a column for each)",gender:true},
  {k:"share",label:"Share of words",n:(bs,all)=>{const t=sumOf(all,wordsOf);return t?sumOf(bs,wordsOf)/t*100:null;},pct:true},
  {k:"first",label:"First read",n:bs=>bs.map(b=>String(b.dateFinished||b.dateStarted||"").slice(0,10)).filter(Boolean).sort()[0]||null,text:true},
  {k:"last",label:"Last read",n:bs=>bs.map(b=>String(b.dateFinished||b.dateStarted||"").slice(0,10)).filter(Boolean).sort().pop()||null,text:true},
  {k:"hl",label:"Highlights",n:bs=>{const ks=new Set(bs.map(b=>normTitle(b.title||"")));return HL.filter(h=>ks.has(h.key||normTitle(h.title||""))).length;}}];
const PIVOT_VALUES=[["books","Titles"],["pages","Pages"],["words","Word count"],["avg","Avg. pages"],["rowpct","Share of row (titles)"],["colpct","Share of column (titles)"]];
const isYearRows=k=>YEAR_ROWS.includes(k||"read");
function pivotFieldChoices(skip){return [...YEAR_BY_OPT.choices.filter(([k])=>k!==skip).map(([k,l])=>[k,l,"Years"]),
  ...dimChoices("decade").filter(([k])=>k!==skip).map(([k,l])=>[k,l,"Categories"])];}
const pivotFieldLabel=k=>isYearRows(k)?{read:"Year read",pubDecade:"Decade published",pubYear:"Year published"}[k]:(DIMS[k]||DIMS.author).label;
// groups of a field: years keep their order; a category is largest first, its 12 largest values for columns plus "Other"
function pivotGroups(k,list,ctx,cap){
  if(isYearRows(k)){const g=yearGroups({...ctx,all:list,by:k});return g.labels.map((l,i)=>({name:String(l),books:g.groups[i]})).filter(x=>x.books.length||k==="pubDecade");}
  const dim=DIMS[k]||DIMS.author;let gs=groupBy(list,dim,()=>1).sort((a,b)=>b.v-a.v||a.name.localeCompare(b.name));
  if(cap&&gs.length>cap){const keep=new Set(gs.slice(0,cap-1).map(g=>g.name));gs=gs.slice(0,cap-1);
    const rest=list.filter(b=>dim.vals(b).some(v=>!keep.has(v)));if(rest.length)gs.push({name:"Other",books:rest,other:true});}
  return gs;
}
function fmtFig(f,v){if(v==null||v==="")return "—";if(f.text)return escapeHtml(String(v));if(f.pct)return Math.round(v)+"%";return fmt(Math.round(v));}
function renderPivot(el,inst,ctx){
  const o={...WIDGETS.yearTable.defOpts,...inst.opts},rk=o.by||"read",ck=o.colsBy||"",yr=isYearRows(rk);
  let list=ctx.all;
  if(o.only){const pk=sharePick(o.only);list=list.filter(b=>pk.dim.vals(b).includes(pk.v));}
  let rows=pivotGroups(rk,list,ctx,0);
  if(!rows.length){el.innerHTML=`<div class="wempty">No titles${scopeWord(ctx)} to summarize.</div>`;return null;}
  const rowDim=!yr&&(DIMS[rk]||DIMS.author),dot=n=>rowDim&&(rowDim.cat||rowDim.color)?`<span class="gdot" style="background:${dimColor(rowDim,n,"")}"></span>`:"";
  // columns: [{label, cell(rowBooks) → [text, books|null], n(rowBooks) → sort number}]
  let cols;
  if(!ck){
    const gcols=catList("gender").filter(x=>list.some(b=>hasVal(b,"gender",x)))
      .map(x=>({label:escapeHtml(x),cell:bs=>{const m=bs.filter(b=>hasVal(b,"gender",x));return [fmt(m.length),m];},n:bs=>bs.filter(b=>hasVal(b,"gender",x)).length}));
    cols=String(o.cols||"").split(",").flatMap(k=>{const f=PIVOT_FIGS.find(c=>c.k===k);return !f?[]:f.gender?gcols:
      [{label:f.label,cell:bs=>[fmtFig(f,f.n(bs,list)),null],n:bs=>f.n(bs,list)}];});
  } else {
    const cgs=pivotGroups(ck,list,ctx,12),val=o.value||"books";
    const meas=bs=>val==="pages"?sumOf(bs,b=>b.pages||0):val==="words"?sumOf(bs,wordsOf):val==="avg"?(bs.length?sumOf(bs,b=>b.pages||0)/bs.length:null):bs.length;
    const show=(v)=>v==null?"—":val==="rowpct"||val==="colpct"?Math.round(v)+"%":val==="words"?fmtK(v):fmt(Math.round(v));
    const colTot=new Map(cgs.map(c=>[c,c.books.length]));
    const mk=(label,cbs)=>{const set=cbs&&new Set(cbs);return {label,cell:bs=>{const m=set?bs.filter(b=>set.has(b)):bs;
      const v=val==="rowpct"?(bs.length?m.length/bs.length*100:null):val==="colpct"?((set?cbs.length:list.length)?m.length/(set?cbs.length:list.length)*100:null):meas(m);
      return [m.length||val==="avg"?show(v):"—",m.length?m:null];},n:bs=>{const m=set?bs.filter(b=>set.has(b)):bs;return meas(m)||0;}};};
    cols=[...cgs.map(c=>mk(escapeHtml(c.name),c.books)),{...mk("Total",null),total:true}];
  }
  // which rows, in which order
  if(yr){if(o.order!=="old")rows.reverse();}
  else{
    if(o.sort==="name")rows.sort((a,b)=>a.name.localeCompare(b.name));
    else if(ck)rows.sort((a,b)=>cols[cols.length-1].n(b.books)-cols[cols.length-1].n(a.books));
    else{const f=PIVOT_FIGS.find(c=>c.k===o.sort&&!c.gender)||PIVOT_FIGS[0];
      rows.sort((a,b)=>{const x=f.n(a.books,list),y=f.n(b.books,list);return (f.text?String(y||"").localeCompare(String(x||"")):(y||0)-(x||0))||a.name.localeCompare(b.name);});}
  }
  const allRows=rows.length;if(!yr&&o.top!=="all")rows=rows.slice(0,+o.top||20);
  const cells=[];   // books behind each clickable cell
  const tr=(name,bs,cls,label)=>{const i=cells.push({name,books:bs})-1;
    return `<tr data-ci="${i}" class="clickable${cls?" "+cls:""}" tabindex="0"><td>${label}</td>`+cols.map(c=>{const [t,m]=c.cell(bs);
      if(!m||!ck)return `<td${c.total?' class="ptot"':""}>${t}</td>`;const j=cells.push({name:`${name} · ${c.label.replace(/<[^>]+>/g,"")}`,books:m})-1;
      return `<td data-ci="${j}" class="pcell${c.total?" ptot":""}">${t}</td>`;}).join("")+`</tr>`;};
  el.innerHTML=`<div class="wscroll wtablescroll"><table class="ytable gtable${ck?" pivot":""}"><thead><tr><th>${escapeHtml(yr&&rk!=="pubDecade"?"Year":yr?"Decade":rowDim.label)}</th>${cols.map(c=>`<th>${c.label}</th>`).join("")}</tr></thead><tbody>`+
    rows.map(r=>tr(r.name,r.books,"",dot(r.name)+escapeHtml(r.name))).join("")+tr("All titles",yr&&rk!=="read"?list.filter(b=>b.published):list,"total","All")+`</tbody></table>`+
    (rows.length<allRows?`<div class="wempty">${allRows-rows.length} more ${rowDim.plural} not shown.</div>`:"")+`</div>`;
  const open=t=>{const c=cells[+t.dataset.ci];if(c&&c.books.length)showBarBooks(c.name,c.books);};
  el.onclick=e=>{if(DASH_EDIT)return;const t=e.target.closest("[data-ci]");if(t)open(t);};
  el.onkeydown=e=>{const t=e.target.closest("tr[data-ci]");if(t&&e.key==="Enter")open(t);};
  return null;
}

/* --- tile: world map, countries shaded by titles read (author's country of birth) --- */
let WORLD=null;
function worldMap(){if(WORLD)return WORLD;try{WORLD=JSON.parse(document.getElementById("worldmap").textContent);}catch(e){WORLD={w:1000,h:440,c:{}};}return WORLD;}
// Map zoom: a region or one country. The book form's COUNTRY_REGION covers the common countries; the rest of the map's are here.
const MAP_REGION_EXTRA=(()=>{const m={},put=(r,list)=>list.split("|").forEach(c=>m[c]=r);
  put("Africa","Tanzania|Western Sahara|Democratic Republic of the Congo|Sudan|Chad|Lesotho|Botswana|Namibia|Senegal|Mali|Mauritania|Benin|Niger|Cameroon|Togo|Ivory Coast|Guinea|Guinea-Bissau|Liberia|Sierra Leone|Burkina Faso|Central African Republic|Republic of the Congo|Gabon|Equatorial Guinea|Zambia|Malawi|Mozambique|Eswatini|Angola|Burundi|Madagascar|Gambia|Tunisia|Algeria|Eritrea|Morocco|Libya|Djibouti|Uganda|Rwanda|South Sudan");
  put("Asia Pacific","Fiji|Kazakhstan|Uzbekistan|Papua New Guinea|Timor-Leste|Vanuatu|Cambodia|Laos|Myanmar|North Korea|Mongolia|Bhutan|Nepal|Afghanistan|Tajikistan|Kyrgyzstan|Turkmenistan|New Caledonia|Solomon Islands|Sri Lanka|Malaysia|Brunei");
  put("Latin America","Haiti|Dominican Republic|Bahamas|Falkland Islands|Uruguay|Bolivia|Panama|Costa Rica|Nicaragua|Honduras|El Salvador|Belize|Guyana|Suriname|Ecuador|Puerto Rico|Jamaica|Paraguay|Trinidad and Tobago");
  put("North America","Greenland");
  put("Middle East","Jordan|United Arab Emirates|Qatar|Kuwait|Oman|Yemen|Cyprus");
  put("Eastern Europe","Belarus|Moldova|Lithuania|Latvia|Estonia|Albania|Slovenia|Slovakia|Bosnia and Herzegovina|North Macedonia|Montenegro|Kosovo|Armenia|Azerbaijan|Georgia");
  put("Western Europe","Luxembourg");return m;})();
const mapRegionOf=n=>COUNTRY_REGION[n]||MAP_REGION_EXTRA[n]||null;
const MAP_FRAME_SKIP=new Set(["Russia","Fiji","French Southern Territories"]);   // left out when framing a region: they'd stretch it across the world
const MAP_BOX={};
// a country's frame: the box around its largest piece of land, so France means mainland France, not French Guiana too
function pathBox(n,d){if(MAP_BOX[n])return MAP_BOX[n];let x=0,y=0,sx=0,sy=0,cmd="",best=null,cur=null;
  const tk=d.match(/[MmLlHhVvZz]|-?\d*\.?\d+(?:e-?\d+)?/g)||[];let i=0;const num=()=>+tk[i++];
  const close=()=>{if(cur&&(!best||(cur[2]-cur[0])*(cur[3]-cur[1])>(best[2]-best[0])*(best[3]-best[1])))best=cur;cur=null;};
  const see=()=>{if(!cur)cur=[x,y,x,y];cur[0]=Math.min(cur[0],x);cur[2]=Math.max(cur[2],x);cur[1]=Math.min(cur[1],y);cur[3]=Math.max(cur[3],y);};
  while(i<tk.length){if(/[A-Za-z]/.test(tk[i]))cmd=tk[i++];
    switch(cmd){case"M":close();x=num();y=num();sx=x;sy=y;cmd="L";break;case"m":close();x+=num();y+=num();sx=x;sy=y;cmd="l";break;
      case"L":x=num();y=num();break;case"l":x+=num();y+=num();break;case"H":x=num();break;case"h":x+=num();break;
      case"V":y=num();break;case"v":y+=num();break;case"Z":case"z":x=sx;y=sy;break;default:i++;continue;}
    see();}
  close();return MAP_BOX[n]=best||[0,0,0,0];}
function mapZoomChoices(){const W=worldMap(),rs=catList("region").filter(r=>Object.keys(W.c).some(n=>mapRegionOf(n)===r));
  return [["","World"],...rs.map(r=>["r:"+r,r,"Regions"]),...Object.keys(W.c).sort().map(n=>["c:"+n,n,"Countries"])];}
// the zoom's countries, and a viewBox around them
function mapZoom(code,W){if(!code)return null;const [k,v]=[code.slice(0,1),code.slice(2)];
  const names=k==="c"?(W.c[v]?[v]:[]):Object.keys(W.c).filter(n=>mapRegionOf(n)===v);if(!names.length)return null;
  const frame=names.filter(n=>k==="c"||!MAP_FRAME_SKIP.has(n));let [a,b,c,d]=[1e9,1e9,-1e9,-1e9];
  (frame.length?frame:names).forEach(n=>{const q=pathBox(n,W.c[n]);a=Math.min(a,q[0]);b=Math.min(b,q[1]);c=Math.max(c,q[2]);d=Math.max(d,q[3]);});
  // a margin around them; the map fits this frame to the tile and fills the rest with neighbouring countries
  const w=Math.max(c-a,40)*1.15,h=Math.max(d-b,20)*1.15,cx=(a+c)/2,cy=(b+d)/2;
  return {names:new Set(names),country:k==="c",box:[cx-w/2,cy-h/2,w,h].map(x=>+x.toFixed(1)).join(" ")};}
function renderWorldMap(el,inst,ctx){
  const o=inst.opts,W=worldMap(),measure=metricVal(o);
  const only=o.only?sharePick(o.only):null,list=only?ctx.list.filter(b=>only.dim.vals(b).includes(only.v)):ctx.list;
  const groups=groupBy(list,DIMS.country,measure),by=new Map(groups.map(g=>[g.name,g]));
  const max=Math.max(0,...groups.filter(g=>W.c[g.name]).map(g=>g.v));
  const total=groups.reduce((s,g)=>s+g.v,0);
  const off=groups.filter(g=>!W.c[g.name]).sort((a,b)=>b.v-a.v);
  const base=tileColor(o)||cssVar("--accent")||ctx.C.blue,empty=cssVar("--surface0");
  // log scale, so one country with most of the titles doesn't wash the rest out
  const t=v=>max>1?Math.log1p(v)/Math.log1p(max):v>0?1:0;
  const shade=v=>v>0?`color-mix(in srgb, ${base} ${Math.round(22+78*t(v))}%, ${empty})`:empty;
  const z=mapZoom(o.zoom,W);
  const paths=Object.entries(W.c).map(([n,d])=>{const g=by.get(n),cl=[g?"has":"",z&&!z.names.has(n)?"out":"",z&&z.country&&z.names.has(n)?"pick":""].filter(Boolean).join(" ");
    return `<path d="${d}" data-c="${escapeHtml(n)}" fill="${shade(g?g.v:0)}"${cl?` class="${cl}"`:""}></path>`;}).join("");
  const legend=max?`<span class="wmap-legt">${o.metric==="words"?"Word count":METRIC_NAME[o.metric||"books"]+" Read"}</span><span class="wmap-legrow"><span>${o.metric==="words"?fmtK(1):1}</span><span class="wmap-ramp" style="background:linear-gradient(90deg,${shade(1)},${shade(max)})"></span><span>${o.metric==="words"?fmtK(max):fmt(max)}</span></span>`:"";
  const find=!DASH_EDIT&&getDash().widgets.some(w=>w.id===inst.id)?`<input class="wmap-find" type="search" list="wmapList-${inst.id}" placeholder="Find a country" aria-label="Find a country and zoom to it">`+
    `<datalist id="wmapList-${inst.id}">${Object.keys(W.c).sort().map(n=>`<option value="${escapeHtml(n)}">`).join("")}</datalist>`:"";
  el.innerHTML=`<div class="wmap${z?" zoomed":""}">${find}<svg viewBox="${z?z.box:`0 0 ${W.w} ${W.h}`}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="World map of titles read by author country of birth">${paths}</svg>
    <div class="wmap-foot"><span class="wmap-leg">${legend}</span>${off.length?`<span class="wmap-off">Not on the map: ${off.map(g=>`<button type="button" class="plink" data-c="${escapeHtml(g.name)}">${escapeHtml(g.name)}</button> (${o.metric==="words"?fmtK(g.v):fmt(g.v)})`).join(", ")}</span>`:""}
    ${!groups.length?`<span class="wempty">No titles${scopeWord(ctx)} have a country of birth yet.</span>`:""}</div>
    <div class="wmap-tip" hidden></div></div>`;
  const tip=el.querySelector(".wmap-tip"),wrap=el.querySelector(".wmap");
  el.onmousemove=e=>{const p=e.target.closest("path[data-c]");if(!p){tip.hidden=true;return;}
    const g=by.get(p.dataset.c),r=wrap.getBoundingClientRect();
    tip.innerHTML=`<b>${escapeHtml(p.dataset.c)}</b><br>${g?measureText(o.metric,g.v)+(total?` · ${Math.round(g.v/total*100)}%`:"")+(o.metric!=="books"?`<br>${g.books.length} title${g.books.length===1?"":"s"}`:""):"No titles"}`;
    tip.hidden=false;const x=e.clientX-r.left,y=e.clientY-r.top;
    tip.style.left=Math.min(x+12,r.width-tip.offsetWidth-4)+"px";tip.style.top=Math.max(4,y-tip.offsetHeight-10)+"px";};
  el.onmouseleave=()=>{tip.hidden=true;};
  const fi=el.querySelector(".wmap-find");
  if(fi)fi.onchange=()=>{const v=fi.value.trim(),n=Object.keys(W.c).find(x=>x.toLowerCase()===v.toLowerCase());if(n)setTileView(inst.id,"zoom","c:"+n);};
  el.onclick=e=>{if(DASH_EDIT)return;const p=e.target.closest("path[data-c],.plink[data-c]");const g=p&&by.get(p.dataset.c);if(g)showBarBooks(g.name,g.books);};
  return null;
}


/* --- tile: timeline, one dot per title, stacked by publication year or by month finished --- */
const TL_COLOR={genre:"Genre",subgenre:"Subgenre",region:"Author region",gender:"Author gender"};
function renderTimeline(el,inst,ctx){
  const o=inst.opts,pub=o.by==="published",colorDim=DIMS[o.colorBy]||DIMS.genre;
  const yOf=b=>{if(pub)return Number.isFinite(+b.published)&&b.published!==""&&b.published!=null?+b.published:null;
    const d=String(b.dateFinished||"");return /^\d{4}-\d{2}/.test(d)?+d.slice(0,4)+(+d.slice(5,7)-1)/12:null;};
  const books=ctx.list.filter(b=>yOf(b)!=null),missing=ctx.list.length-books.length;
  if(!books.length){el.innerHTML=`<div class="wempty">No titles${scopeWord(ctx)} have ${pub?"a publication year":"a finish date"} yet.</div>`;return null;}
  // bins: a year (or a decade when published years span centuries), a month for finish dates
  const ys=books.map(yOf),lo=Math.min(...ys),hi=Math.max(...ys),dec=pub&&hi-lo>400;
  const binOf=y=>pub?(dec?Math.floor(y/10)*10+5:y):Math.round(y*12)/12;
  const colorOf=b=>{const v=colorDim.vals(b)[0];return v?dimColor(colorDim,v,ctx.C.blue):hexToRgba(cssVar("--muted"),.6);};
  const order=catList(o.colorBy==="subgenre"?"subgenre":(o.colorBy||"genre")),rank=b=>{const v=colorDim.vals(b)[0];const i=order.indexOf(v);return i<0?999:i;};
  const bins=new Map();books.forEach(b=>{const k=binOf(yOf(b));(bins.get(k)||bins.set(k,[]).get(k)).push(b);});
  const pts=[];let maxStack=1;
  bins.forEach((bs,k)=>{bs.sort((a,b)=>rank(a)-rank(b)||String(a.title).localeCompare(String(b.title)));
    maxStack=Math.max(maxStack,bs.length);bs.forEach((b,i)=>pts.push({x:k,y:i+0.5,b}));});
  // dot size from the tile: as big as fits both the tallest stack and the spacing between bins
  const H=Math.max(60,el.clientHeight-(o.legend==="hide"?36:62)),Wd=Math.max(120,el.clientWidth-30);
  const binW=pub?(dec?10:1):1/12,nBins=(hi-lo)/binW+1;
  const r=Math.max(1.6,Math.min(6,H/maxStack/2.3,Wd/nBins/2.3));
  const used=[...new Set(books.map(b=>colorDim.vals(b)[0]||""))];
  const legendItems=order.filter(v=>used.includes(v)).concat(used.filter(v=>v&&!order.includes(v))).map(v=>({text:v,fillStyle:dimColor(colorDim,v,ctx.C.blue),strokeStyle:"transparent",pointStyle:"circle",fontColor:cssVar("--muted")}));
  const fmtX=x=>pub?(dec?pubLabel(x-5,true):pubLabel(Math.round(x),false)):`${MON[Math.round((x-Math.floor(x))*12)%12]} ${Math.floor(x+1e-9)}`;
  el.innerHTML=`<div class="cfill"><canvas></canvas></div>`+(missing?`<div class="tl-note">${missing} title${missing===1?"":"s"} without ${pub?"a publication year":"a finish date"} not shown</div>`:"");
  const muted=cssVar("--muted");
  return new Chart(el.querySelector("canvas"),{type:"scatter",
    data:{datasets:[{data:pts,pointRadius:r,pointHoverRadius:r+2.5,pointBackgroundColor:pts.map(p=>colorOf(p.b)),
      pointBorderColor:hexToRgba(ctx.panel,.9),pointBorderWidth:r>3?1:0.5}]},
    options:{maintainAspectRatio:false,animation:false,layout:{padding:{top:4,bottom:missing?14:0}},
      onClick:(e,els)=>{if(els.length&&!DASH_EDIT){const b=pts[els[0].index].b;openProfile(b,books);}},
      onHover:(e,els)=>{e.native.target.style.cursor=els.length?"pointer":"default";},
      plugins:{legend:{display:o.legend!=="hide",position:"bottom",labels:{usePointStyle:true,boxWidth:8,boxHeight:8,font:{size:11},color:muted,generateLabels:()=>legendItems},onClick:()=>{}},
        tooltip:{displayColors:false,callbacks:{
          title:i=>{const b=pts[i[0].dataIndex].b;return b.title||"Untitled";},
          label:c=>{const b=pts[c.dataIndex].b,au=authorLine(b),bits=[];
            if(au)bits.push(au);
            bits.push([b.published!=null&&b.published!==""?"Published "+pubLabel(+b.published,false):"",b.dateFinished?"Finished "+String(b.dateFinished).slice(0,10):""].filter(Boolean).join(" · "));
            bits.push([b.genre,b.subgenre].filter(Boolean).join(" › ")+(b.pages?` · ${fmt(b.pages)} pages`:""));
            return bits.filter(Boolean);}}}},
      scales:{x:{type:"linear",min:binOf(lo)-binW,max:binOf(hi)+binW,grid:{color:hexToRgba(muted,.12)},border:{display:false},
          ticks:{color:muted,maxRotation:0,autoSkipPadding:14,stepSize:!pub&&hi-lo<2?1/12:undefined,
            callback:v=>{if(pub)return pubLabel(Math.round(v),false);
              if(hi-lo<2){const m=Math.round((v-Math.floor(v+1e-6))*12)%12;return m===0?"Jan "+Math.round(v):MON[m];}   // a short span: month names
              return Math.abs(v-Math.round(v))<1e-6?String(Math.round(v)):"";}}},
        y:{display:false,min:0,max:Math.max(maxStack+0.5,H/(r*2.3))}}}});
}

/* --- tile: a line for each genre, subgenre, author… across years --- */
const TREND_VALUES=[["year","Per year"],["running","Running total"],["share","Share of each year"]];
function renderGroupTrend(el,inst,ctx){
  const o=inst.opts,dim=dimOf(o,"split"),measure=metricVal(o),mode=o.values||"year";
  const {labels,groups}=yearGroups({...ctx,by:o.rows||"read"});
  if(!labels.length){el.innerHTML=`<div class="wempty">No titles${scopeWord(ctx)} to show.</div>`;return null;}
  const tot=groupBy(ctx.list,dim,measure).sort((a,b)=>b.v-a.v),keep=tot.slice(0,+o.top||6).map(g=>g.name);
  const keys=dim.cat?[...catList(o.split==="subgenre"?"subgenre":o.split),...keep].filter((v,i,a)=>keep.includes(v)&&a.indexOf(v)===i):keep;
  const cols=groups.map(bs=>{const g={};keys.forEach(k=>g[k]=[]);bs.forEach(b=>dim.vals(b).forEach(v=>{if(g[v])g[v].push(b);}));return g;});
  const colTot=groups.map(bs=>bs.reduce((t,b)=>t+measure(b),0)),muted=cssVar("--muted");
  const datasets=keys.map((k,i)=>{const raw=cols.map(g=>g[k].reduce((t,b)=>t+measure(b),0));let run=0;
    const data=mode==="running"?raw.map(v=>run+=v):mode==="share"?raw.map((v,r)=>colTot[r]?v/colTot[r]*100:0):raw;
    const c=dimColor(dim,k,ctx.palette[i%ctx.palette.length]);
    return {label:k,data,_raw:raw,_books:cols.map(g=>g[k]),_labels:labels.map(l=>`${l} · ${k}`),borderColor:c,backgroundColor:c,
      borderWidth:2,pointRadius:labels.length>40?0:2.5,pointHoverRadius:5,tension:.25};});
  const fmtV=v=>mode==="share"?Math.round(v)+"%":o.metric==="words"?fmtK(v):fmt(Math.round(v));
  return new Chart(fillCanvas(el),{type:"line",data:{labels,datasets},
    options:{maintainAspectRatio:false,onClick:barBooksOnClick,onHover:barBooksHover,interaction:{mode:"nearest",intersect:false},
      plugins:{legend:{display:o.legend!=="hide",position:"bottom",labels:{usePointStyle:true,boxWidth:8,boxHeight:8,font:{size:11},color:muted}},
        tooltip:{callbacks:{title:cs=>cs[0]?`${cs[0].label} · ${cs[0].dataset.label}`:"",
          label:c=>{const raw=c.dataset._raw[c.dataIndex];
            return " "+(mode==="running"?measureText(o.metric,c.parsed.y)+" so far · "+measureText(o.metric,raw)+" that year"
              :measureText(o.metric,raw)+(mode==="share"?` (${Math.round(c.parsed.y)}%)`:""));}}}},
      scales:{x:{grid:{display:false},border:{display:false},ticks:{color:muted,maxRotation:0,autoSkipPadding:12}},
        y:{beginAtZero:true,max:mode==="share"?100:undefined,grid:{color:hexToRgba(muted,.12)},border:{display:false},ticks:{color:muted,callback:fmtV,maxTicksLimit:6}}}}});
}

/* --- tile: share plane — each year is a dot placed by the share of two chosen values (e.g. % fiction, % women authors) --- */
const SHARE_SKIP=["author"];
function shareChoices(){   // "dim|value" for the most common values of each category
  const out=[];dimChoices(...SHARE_SKIP).forEach(([k,label])=>{const d=DIMS[k];
    const top=groupBy(BOOKS,d,()=>1).sort((a,b)=>b.v-a.v).slice(0,12).map(g=>g.name);
    const ord=d.cat?[...catList(k==="subgenre"?"subgenre":k),...top].filter((v,i,a)=>top.includes(v)&&a.indexOf(v)===i):top;
    ord.forEach(v=>out.push([k+"|"+v,v,label]));});
  return out.length?out:[["genre|Fiction","Fiction","Genre"]];
}
function sharePick(code){const i=String(code||"").indexOf("|"),k=code.slice(0,i),v=code.slice(i+1);return {dim:DIMS[k]||DIMS.genre,k,v};}
function shareOf(books,pick,measure){const tot=books.reduce((t,b)=>t+measure(b),0);
  return tot?books.filter(b=>pick.dim.vals(b).includes(pick.v)).reduce((t,b)=>t+measure(b),0)/tot*100:0;}
function renderSharePlane(el,inst,ctx){
  const o=inst.opts,X=sharePick(o.x),Y=sharePick(o.y),measure=metricVal(o);
  const {labels,groups}=yearGroups({...ctx,by:o.rows||"read"});
  const pts=labels.map((l,i)=>({l,books:groups[i]})).filter(p=>p.books.length);
  if(!pts.length){el.innerHTML=`<div class="wempty">No titles${scopeWord(ctx)} to show.</div>`;return null;}
  const maxN=Math.max(...pts.map(p=>p.books.length)),base=tileColor(o)||ctx.C.blue,muted=cssVar("--muted"),ink=cssVar("--ink");
  const data=pts.map((p,i)=>({x:shareOf(p.books,X,measure),y:shareOf(p.books,Y,measure)}));
  const alpha=i=>pts.length<2?1:.35+.65*i/(pts.length-1);   // older years fade, so the direction of travel reads
  const yearLabels={id:"yearLabels",afterDatasetsDraw(chart){const g=chart.ctx,meta=chart.getDatasetMeta(0);g.save();
    g.font=`600 10.5px ${LABEL_FONT}`;g.fillStyle=ink;g.textBaseline="middle";
    // newest years first, skipping a label that would overlap one already drawn (hover still names every dot)
    const placed=[];meta.data.map((pt,i)=>[pt,i]).reverse().forEach(([pt,i])=>{const r=pt.options.radius||4,t=String(pts[i].l),w=g.measureText(t).width;
      const box={x:pt.x+r+3,y:pt.y-7,w,h:14};
      if(placed.some(q=>box.x<q.x+q.w&&q.x<box.x+box.w&&box.y<q.y+q.h&&q.y<box.y+box.h))return;
      placed.push(box);g.globalAlpha=alpha(i);g.fillText(t,box.x,pt.y);});g.restore();}};
  const axis=t=>({min:0,max:100,title:{display:true,text:t,color:muted,font:{size:11}},grid:{color:hexToRgba(muted,.12)},border:{display:false},
    ticks:{color:muted,stepSize:25,callback:v=>v+"%"}});
  const name=P=>`% ${P.v} (${P.dim.label.toLowerCase()})`;
  return new Chart(fillCanvas(el),{type:"scatter",data:{datasets:[{data,showLine:true,borderColor:hexToRgba(muted,.45),borderWidth:1.2,
      pointRadius:pts.map(p=>4+7*Math.sqrt(p.books.length/maxN)),pointHoverRadius:pts.map(p=>6+7*Math.sqrt(p.books.length/maxN)),
      pointBackgroundColor:pts.map((p,i)=>hexToRgba(base,alpha(i))),pointBorderColor:"transparent",
      _books:pts.map(p=>p.books),_labels:pts.map(p=>String(p.l))}]},
    options:{maintainAspectRatio:false,onClick:barBooksOnClick,onHover:barBooksHover,layout:{padding:{right:24,top:6}},
      plugins:{legend:{display:false},tooltip:{callbacks:{title:cs=>cs[0]?String(pts[cs[0].dataIndex].l):"",
        label:c=>{const p=pts[c.dataIndex];return [` ${Math.round(c.parsed.x)}% ${X.v}`,` ${Math.round(c.parsed.y)}% ${Y.v}`,` ${p.books.length} title${p.books.length===1?"":"s"}`];}}}},
      scales:{x:axis(name(X)),y:axis(name(Y))}},plugins:[yearLabels]});
}

/* --- tile: radar — the mix of one category (subgenre, region…) across everything in Show, or one year of it --- */
function radarYears(){return [["all","All years"],...[...new Set(BOOKS.map(b=>b.year).filter(Boolean))].sort((a,b)=>b-a).map(y=>[String(y),String(y)])];}
function renderRadar(el,inst,ctx){
  const o=inst.opts,dim=dimOf(o,"spokes"),measure=metricVal(o);
  const list=o.year&&o.year!=="all"?ctx.list.filter(b=>String(b.year)===String(o.year)):ctx.list;
  const tot=list.reduce((t,b)=>t+measure(b),0);
  // categories with a fixed list (gender, region, subgenre…) keep every value as a spoke, even an empty one,
  // so the shape is comparable from year to year; the rest show their most common values
  const all=groupBy(list,dim,measure),N=+o.top||8;
  if(dim.cat)catList(o.spokes).forEach(v=>{if(!all.some(g=>g.name===v))all.push({name:v,books:[],v:0});});
  const groups=all.map((g,i)=>({...g,i})).sort((a,b)=>b.v-a.v||a.i-b.i).slice(0,N);
  const keys=dim.cat?catList(o.spokes).filter(v=>groups.some(g=>g.name===v)):groups.map(g=>g.name);
  if(keys.length<3){el.innerHTML=`<div class="wempty">${keys.length?`Only ${keys.length} ${dim.plural}`:`No titles${scopeWord(ctx)}`}${o.year&&o.year!=="all"?" in "+o.year:""}; a radar needs at least 3.</div>`;return null;}
  const by=new Map(groups.map(g=>[g.name,g])),vals=keys.map(k=>tot?by.get(k).v/tot*100:0);
  const max=Math.min(100,Math.max(20,Math.ceil(Math.max(...vals)/20)*20)),base=tileColor(o)||cssVar("--accent")||ctx.C.blue,muted=cssVar("--muted");
  return new Chart(fillCanvas(el),{type:"radar",data:{labels:keys,datasets:[{data:vals,borderColor:base,backgroundColor:hexToRgba(base,.22),borderWidth:2,
      pointBackgroundColor:keys.map(k=>dimColor(dim,k,base)),pointBorderColor:"transparent",pointRadius:4,pointHoverRadius:6,
      _books:keys.map(k=>by.get(k).books),_labels:keys.map(k=>k)}]},
    options:{maintainAspectRatio:false,onClick:barBooksOnClick,onHover:barBooksHover,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>{const g=by.get(keys[c.dataIndex]);return ` ${Math.round(c.parsed.r)}% · ${measureText(o.metric,g.v)}`;}}}},
      scales:{r:{min:0,max,ticks:{stepSize:max/4,display:false},
        grid:{color:hexToRgba(muted,.2)},angleLines:{color:hexToRgba(muted,.2)},pointLabels:{color:cssVar("--ink"),font:{size:11.5}}}}}});
}

Object.assign(WIDGETS,{
  sharePlane:{name:"Two-share plane",desc:"Place each year by the shares of two chosen values, such as % fiction and % women authors.",
    size:[2,3],defOpts:{x:"genre|Fiction",y:"gender|Women",metric:"books",rows:"read",color:""},scoped:true,
    opts:[{k:"x",label:"Across (x)",choices:()=>shareChoices()},{k:"y",label:"Up (y)",choices:()=>shareChoices()},MEASURE_OPT,
      {...YEAR_BY_OPT,k:"rows",label:"Dots"},COLOR_OPT],
    title:o=>`% ${sharePick(o.x).v} and % ${sharePick(o.y).v} ${BY_TITLE[o.rows]||"by year"}`,
    render:renderSharePlane},
  radar:{name:"Category radar",desc:"Plot reading balance across subgenres, regions, or another category.",
    size:[2,3],defOpts:{spokes:"subgenre",metric:"books",year:"all",top:"8",color:""},scoped:true,
    opts:[{k:"spokes",label:"Spokes",choices:()=>dimChoices("genre","author")},MEASURE_OPT,{k:"year",label:"Year",choices:()=>radarYears()},
      {k:"top",label:"Spokes shown",choices:[["5","Top 5"],["8","Top 8"],["12","Top 12"]]},COLOR_OPT],
    title:o=>`${dimOf(o,"spokes").label} mix${o.year&&o.year!=="all"?` in ${o.year}`:""}`,
    render:renderRadar},
  // Count bars (key kept from "Top authors and categories"; saved "Highlights per book" tiles become this with Bars = Title)
  topGroups:{name:"Count bars",desc:"Count titles, pages, words or highlights for each title, author, subgenre or other category, optionally split into segments.",
    size:[2,3],defOpts:{by:"author",metric:"books",split:"",top:"10",only:"",orient:"h",legend:"show",color:""},scoped:true,catColors:true,
    opts:[{k:"by",label:"Bars",choices:()=>[["title","Title"],...dimChoices()]},{k:"metric",label:"Count",choices:()=>COUNT_METRICS.filter(([k])=>k!=="hl"&&k!=="fav"||featureOn("highlights"))},
      {k:"split",label:"Split each bar by",choices:o=>[["","Nothing"],...dimChoices(o&&o.by)]},TOP_OPT,
      {k:"only",label:"Titles",choices:()=>[["","All titles"],...shareChoices()]},ORIENT_OPT,
      {...LEGEND_OPT,when:o=>!!o.split},{...COLOR_OPT,when:o=>!o.split}],
    title:o=>{const d=barDim(o.by),m=o.metric||"books",sub=o.split&&DIMS[o.split],only=o.only?` (${escapeHtml(sharePick(o.only).v)})`:"";
      const t=m==="hl"||m==="fav"?`${m==="fav"?"Favorite highlights":"Highlights"} ${o.by==="title"?"per title":"by "+d.label.toLowerCase()}`
        :m==="books"?`Most-read ${d.plural}`:`Most-read ${d.plural} by ${METRIC_NAME[m].toLowerCase()}`;
      if(sub)return `${(COUNT_METRICS.find(c=>c[0]===m)||COUNT_METRICS[0])[1].replace(/ \(.*\)$/,"")} by ${d.label.toLowerCase()} and ${sub.label.toLowerCase()}${only}`;
      return t+only;},
    render:renderTopGroups},
  // Categories by year: 100% bars, stacked bars or a line for each (key kept from "Mix by year";
  // saved "Trends by category" tiles become this with Chart = Lines)
  mixYear:{name:"Stacked bars or lines by year",desc:"Follow how genre, subgenre, region or another category changes year to year, as bars or lines.",
    size:[4,3],defOpts:{split:"genre",metric:"books",rows:"read",scale:"share",values:"year",top:"6",legend:"show"},scoped:true,catColors:true,
    opts:[{k:"split",label:"Split by",choices:()=>dimChoices()},MEASURE_OPT,{...YEAR_BY_OPT,k:"rows",label:"Rows"},
      {k:"scale",label:"Chart",choices:[["share","100% bars (share of each year)"],["total","Stacked bars"],["lines","Lines"]]},
      {k:"values",label:"Values",choices:TREND_VALUES,when:o=>o.scale==="lines"},
      {k:"top",label:"Lines",choices:[["4","Top 4"],["6","Top 6"],["8","Top 8"],["12","Top 12"]],when:o=>o.scale==="lines"},LEGEND_OPT],
    title:o=>o.scale==="lines"
      ?`${{year:"",running:"Running total of ",share:"Share of "}[o.values||"year"]}${(o.values||"year")==="year"?METRIC_NAME[o.metric||"books"]:METRIC_NAME[o.metric||"books"].toLowerCase()} by ${dimOf(o,"split").label.toLowerCase()} ${BY_TITLE[o.rows]?BY_TITLE[o.rows].replace(/^by /,"per "):"per year"}`
      :`${dimOf(o,"split").label} mix of ${METRIC_NAME[o.metric||"books"].toLowerCase()} ${BY_TITLE[o.rows]||"by year"}`,
    render:(el,inst,ctx)=>inst.opts.scale==="lines"?renderGroupTrend(el,inst,ctx):renderMixYear(el,inst,ctx)},
  // Summary table: rows, columns and values chosen, like a pivot table (key kept from the year table; saved category tables become this with their Rows)
  yearTable:{name:"Summary table",desc:"Summarize titles, words, pages and more by year or category, with the rows, columns and values chosen.",
    size:[4,4],defOpts:{by:"read",colsBy:"",value:"books",order:"new",cols:"books,words,pages,wpp,fic,nonfic,genders,median",sort:"books",top:"20",only:""},html:true,scoped:true,
    opts:[{k:"by",label:"Rows",choices:()=>pivotFieldChoices()},
      {k:"colsBy",label:"Columns",choices:o=>[["","Summary figures"],...pivotFieldChoices(o&&o.by)]},
      {k:"value",label:"Values",choices:PIVOT_VALUES,when:o=>!!o.colsBy},
      {k:"cols",label:"Figures",multi:PIVOT_FIGS.map(f=>[f.k,f.label]),when:o=>!o.colsBy},
      {k:"order",label:"Order",choices:[["new","Newest first"],["old","Oldest first"]],when:o=>isYearRows(o.by)},
      {k:"sort",label:"Sort rows by",choices:o=>o&&o.colsBy?[["books","Largest total first"],["name","A to Z"]]
        :[...PIVOT_FIGS.filter(f=>!f.gender).map(f=>[f.k,f.label]),["name","A to Z"]],when:o=>!isYearRows(o.by)},
      {...TOP_OPT,label:"Rows shown",when:o=>!isYearRows(o.by)},
      {k:"only",label:"Titles",choices:()=>[["","All titles"],...shareChoices()]}],
    title:o=>{const only=o.only?` (${escapeHtml(sharePick(o.only).v)})`:"";
      if(o.colsBy)return `${(PIVOT_VALUES.find(v=>v[0]===o.value)||PIVOT_VALUES[0])[1].replace(/ \(.*\)$/,"")} by ${pivotFieldLabel(o.by).toLowerCase()} and ${pivotFieldLabel(o.colsBy).toLowerCase()}${only}`;
      return (isYearRows(o.by)?(BY_TITLE[o.by]?"Summary "+BY_TITLE[o.by]+pubNote(o):"Reading history by year"):`${pivotFieldLabel(o.by)} summary`)+only;},
    render:renderPivot},
  timeline:{name:"Timeline dots",desc:"Plot a dot for every title by year published or date finished.",
    size:[4,3],defOpts:{by:"published",colorBy:"genre",legend:"show"},scoped:true,catColors:true,
    opts:[{k:"by",label:"Place titles by",choices:[["published","Publication year"],["finished","Date finished"]]},
      {k:"colorBy",label:"Color by",choices:Object.entries(TL_COLOR)},LEGEND_OPT],
    title:o=>`Timeline by ${o.by==="finished"?"date finished":"publication year"}`,
    render:renderTimeline},
  worldMap:{name:"World map",desc:"Shade countries by the titles, pages or words read, by author country of birth.",
    size:[4,4],defOpts:{metric:"books",only:"",zoom:"",color:""},html:true,scoped:true,
    opts:[MEASURE_OPT,{k:"only",label:"Titles",choices:()=>[["","All titles"],...shareChoices()]},{k:"zoom",label:"Zoom to",choices:()=>mapZoomChoices()},COLOR_OPT],
    title:o=>`${METRIC_NAME[o.metric||"books"]} by author country of birth`,
    render:renderWorldMap},
});
