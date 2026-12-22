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
    if(e.target.closest("[data-addtiles]")){openWidgetPicker();return;}   // the empty Tab's own button
    if(DASH_EDIT&&!e.target.closest(".wcard")){DASH_SEL=null;host.querySelectorAll(".wsel").forEach(x=>x.classList.remove("wsel"));}
    const b=e.target.closest("[data-wact]");
    if(!b){if(!DASH_EDIT||DASH_JUST_DRAGGED||e.target.closest("button,a,input,select,.wgrip"))return;
      const c=e.target.closest(".wcard[data-wid]"),t=c&&findWidget(c.dataset.wid);if(t){selectTile(t.id);if(t.type)openWidgetEditor(t);else openWidgetPicker(t);}return;}
    const card=b.closest(".wcard"),ws=getDash().widgets,i=ws.findIndex(x=>x.id===card.dataset.wid);if(i<0)return;
    if(b.dataset.wact==="edit"){if(ws[i].type)openWidgetEditor(ws[i]);else openWidgetPicker(ws[i]);}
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
function closeWidgetPicker(){const recolor=wpState&&wpState.catChanged;wpClear();wpState=null;wpFill=null;document.getElementById("widgetOverlay").classList.remove("open");
  if(recolor){if(typeof render==="function")render();if(isBoardView())renderDashboard();}}
// "+ Add tiles" (while editing the layout): your current tiles (each with its own ✕), then a gallery with live previews to add more.
function autoTitleText(t){const def=t.type&&WIDGETS[t.type];if(!def)return "";const x=document.createElement("div");x.innerHTML=def.title(t.opts);
  x.querySelectorAll(".cardsub").forEach(n=>n.remove());return x.textContent.trim();}
function tileLabel(t){const def=t.type&&WIDGETS[t.type];
  if(!def)return "Empty tile";
  if(t.title)return t.title;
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
function wpCell(type,inner,cls){const n=type==="custom"?0:wpOnDash(type);   // the builder card never counts as "on" a Tab
  return `<div class="wp-cell${n?" on":""}" data-cell="${type}"><button class="wp-tile${cls||""}" data-type="${type}">${inner}</button>`+
    `<span class="wp-mark">${n?`<span class="wp-on">${n>1?n+" on Dashboard":"On Dashboard"}</span>`:""}</span></div>`;}
function wpRefresh(){   // after a remove/undo while the menu is open: update the list and the badges in place
  const mine=document.getElementById("wpMine");if(!mine)return;
  mine.innerHTML=wpMineHtml();
  document.querySelectorAll("#wpBody .wp-cell").forEach(c=>{const fresh=document.createElement("div");
    fresh.innerHTML=wpCell(c.dataset.cell,"");const f=fresh.firstChild;
    c.classList.toggle("on",f.classList.contains("on"));c.querySelector(".wp-mark").innerHTML=f.querySelector(".wp-mark").innerHTML;});
}
let wpFill=null;   // an empty tile on the dashboard whose contents the gallery is choosing
function openWidgetPicker(fill){
  wpClear();wpState=null;wpFill=fill||null;
  document.getElementById("wpTitle").textContent=wpFill?"Choose What to Show":"Add or Remove Tiles";
  document.getElementById("wpFoot").style.display="none";
  const ctx=dashCtx(),body=document.getElementById("wpBody");
  const mine=BOARD_INFO[BOARD].group, groups=Object.keys(WIDGET_GROUPS).sort((a,b)=>(b===mine)-(a===mine));
  body.innerHTML=(wpFill?`<div class="wp-sec">Choose what this tile shows <span class="wp-count">it keeps its place and size</span></div>`
      :`<div id="wpMine">${wpMineHtml()}</div><div class="wp-sec">Add a tile <span class="wp-count">select one to add it</span></div>`)+
    groups.map((g,gi)=>`<div class="wp-group">${WIDGET_GROUPS[g]}</div><div class="wp-grid">`+
      (gi===0?wpCell("custom",`<span class="wp-name">Create a Tile</span><span class="wp-desc">Build a tile from a chart type, a breakdown, a measure and the titles to include.</span><span class="wbody wp-prev"><span class="wp-blank">✎</span></span>`," wp-empty wp-create")+(wpFill?"":wpCell("",`<span class="wp-name">Empty tile</span><span class="wp-desc">Place and size a tile now, then choose what it shows later.</span>
      <span class="wbody wp-prev"><span class="wp-blank">＋</span></span>`," wp-empty")):"")+
      Object.entries(WIDGETS).filter(([k,d])=>(d.group||"reading")===g&&!d.builder&&tileFeatureOn(k)).map(([k,d])=>wpCell(k,`<span class="wp-name">${d.name}</span><span class="wp-desc">${d.desc}</span><span class="wbody wp-prev"></span>`)).join("")+`</div>`).join("");
  document.getElementById("widgetOverlay").classList.add("open");
  // each preview is drawn at a real tile size (2 columns × 2 rows), then scaled down to fit, so text keeps its proportions
  const host=document.getElementById("dashCharts"),gw=(host&&host.clientWidth)||960;
  const vw=Math.max(420,((gw-3*TILE_GAP)/4)*2+TILE_GAP),vh=2*TILE_ROW+TILE_GAP;
  body.querySelectorAll(".wp-tile:not(.wp-empty)").forEach(t=>{const p=t.querySelector(".wp-prev");
    p.innerHTML=`<span class="wp-pscale"><span class="wbody wp-pin" style="width:${vw}px;height:${vh}px"></span></span>`;
    const s=Math.min(p.clientWidth/vw,p.clientHeight/vh),sc=p.firstChild;
    sc.style.transform=`scale(${s})`;sc.style.left=((p.clientWidth-vw*s)/2)+"px";
    const c=drawWidget(sc.firstChild,newTile(t.dataset.type),ctx);if(c)wpCharts.push(c);});
}
// Remove one tile; the message offers Undo, which puts it back in the same place with the same size and options.
function removeTile(id){
  const ws=getDash().widgets,i=ws.findIndex(x=>x.id===id);if(i<0)return;
  const page=getDash(),[gone]=ws.splice(i,1);saveDash();renderDashboard();wpRefresh();
  toastUndo(`Removed “${tileLabel(gone)}”`,()=>{
    const w=page.widgets;if(w.some(x=>x.id===gone.id))return;setTab(page.id);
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
  document.getElementById("wpTitle").textContent=isNew?(tile.type==="custom"?"Create a Tile":"Add a Tile"):"Edit Tile";
  document.getElementById("wpOk").textContent=isNew?`Add to ${getDash().name||"Dashboard"}`:"Save";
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
  if(type==="genre"){   // composition rings: colors for the categories in either layer
    const ks=[opts&&opts.inner,opts&&opts.outer].filter(k=>DIMS[k]&&DIMS[k].cat);
    return [...new Set(ks.flatMap(k=>groupBy(list,DIMS[k],()=>1).sort((a,b)=>b.v-a.v).map(g=>g.name)))].slice(0,40);}
  if(type==="genre"){const gs=catList("genre");return [...gs,...count(b=>gs.includes(b.genre)&&(b.subgenre||"(unspecified)"))];}
  if(type==="gender"||type==="region"){const m={};list.forEach(b=>valsOf(b,type).forEach(v=>{m[v]=(m[v]||0)+1;}));
    return Object.entries(m).sort((a,b)=>b[1]-a[1]).map(e=>e[0]);}
  if(type==="sub")return count(b=>b.subgenre).slice(0,8);
  return [];
}
function wpCatColorsHtml(type,opts){
  const ov=getCatColors();
  return `<div class="wp-catcols">${catsFor(type,opts).map(n=>`<label class="wp-catcol"><input type="color" data-cat="${escapeHtml(n)}" value="${toHex(catColor(n))}">`+
    `<span>${escapeHtml(n)}</span>${ov[n]?`<button class="wp-catreset" data-catreset="${escapeHtml(n)}" title="Back to the default color">↺</button>`:""}</label>`).join("")}</div>`;
}
function wpForm(){
  const d=wpState.draft, def=d.type&&WIDGETS[d.type], opts=((def&&def.opts)||[]).filter(f=>!f.when||f.when(d.opts));
  const sel=(k,label,choices,cur)=>`<div class="field"><label>${label}</label><select data-k="${k}">${optionsHtml(choices,cur)}</select></div>`;
  const preset=presetOf(d.w,d.h), body=document.getElementById("wpBody"), keep=body.scrollTop;
  body.innerHTML=`<div class="wp-stage"><div class="wp-scale"><div class="card wcard wp-preview${d.w===1?" w1":""}" data-type="${d.type||""}">`+
      `<div class="whead"><h3 id="wpPrevTitle"></h3></div><div class="wbody" id="wpPrev"></div></div></div></div>`+
    `<p class="wp-desc wp-about">${def?`<b>${escapeHtml(def.name)}</b> · ${def.desc}`:"An empty tile keeps its place and size until its contents are chosen."}`+
      `${wpState.isNew||wpState.fill?` <button type="button" class="wp-back" data-wpback>Choose a different tile</button>`:""}</p>`+
    `<div class="wp-sec">Content</div><div class="wp-form">`+
    (def?`<div class="field wp-titlefield"><label>Custom title</label><input type="text" data-tiletitle maxlength="80" value="${escapeHtml(d.title||"")}" placeholder="${escapeHtml(autoTitleText(d))}"></div>`:"")+
    opts.filter(f=>f.choices).map(f=>{const ch=typeof f.choices==="function"?f.choices(d.opts):f.choices;
      return sel("o."+f.k,f.label,ch,ch.some(c=>c[0]===d.opts[f.k])?d.opts[f.k]:ch[0][0]).replace(/<\/div>$/,
        `<label class="wp-qshow" title="Show this as a dropdown in the tile, for quick changes that aren’t saved"><input type="checkbox" data-qshow="${f.k}"${quickKeys(d).includes(f.k)?" checked":""}> Show Dropdown</label></div>`);}).join("")+
    (!wpState.isNew&&dashRoot().pages.length>1?sel("page","Tab",dashRoot().pages.map(p=>[p.id,p.name]),wpState.page||getDash().id):"")+`</div>`+
    opts.filter(f=>f.multi).map(f=>`<div class="field wp-multi"><label>${f.label} <span class="wp-note">check to show · drag ⋮⋮ or use ↑ ↓ to reorder</span></label>${wpMultiHtml(f)}</div>`).join("")+
    opts.filter(f=>f.color).map(f=>`<div class="field wp-multi"><label>${f.label}</label>${wpColorHtml(f)}</div>`).join("")+
    (def&&def.catColors&&catsFor(d.type,d.opts).length?`<div class="field wp-multi"><label>Colors <span class="wp-note">used in every chart and on the Bookshelf</span></label>${wpCatColorsHtml(d.type,d.opts)}</div>`:"")+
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
  const pt=document.getElementById("wpPrevTitle");pt.innerHTML=def?tileTitleHtml(d,d.opts):"Empty tile";pt.toggleAttribute("data-custom",!!d.title);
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
    if(e.target.closest("[data-wpback]")){const f=wpState&&wpState.fill;openWidgetPicker(f||null);return;}
    const t=e.target.closest(".wp-tile");
    if(t&&wpFill){const ty=t.dataset.type||null,f=wpFill;openWidgetEditor({...f,type:ty,opts:defOpts(ty)},false);wpState.fill=f;wpForm();return;}
    if(t){openWidgetEditor(newTile(t.dataset.type||null),true);return;}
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
    const tt=e.target.closest("input[data-tiletitle]");
    if(tt){const v=tt.value.trim();if(v)wpState.draft.title=v;else delete wpState.draft.title;
      const pt=document.getElementById("wpPrevTitle");pt.innerHTML=tileTitleHtml(wpState.draft,wpState.draft.opts);pt.toggleAttribute("data-custom",!!v);return;}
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
    const qs=e.target.closest("input[data-qshow]");
    if(qs){const shown=[...document.querySelectorAll("#wpBody input[data-qshow]")].map(i=>i.dataset.qshow);   // options hidden for this chart keep their pick
      wpState.draft.quick=[...quickKeysAll(wpState.draft).filter(k=>!shown.includes(k)),...document.querySelectorAll("#wpBody input[data-qshow]:checked")].map(x=>typeof x==="string"?x:x.dataset.qshow);return;}
    const s=e.target.closest("select[data-k]");if(!s)return;const k=s.dataset.k,d=wpState.draft,def0=d.type&&WIDGETS[d.type];
    if(k==="type"){d.type=s.value||null;d.opts=defOpts(d.type);delete d.quick;wpState.order={};
      if(wpState.isNew&&d.type){[d.w,d.h]=WIDGETS[d.type].size;}}   // a new tile takes the content's natural size; an existing one keeps its size
    else if(k.startsWith("o.")){d.opts[k.slice(2)]=s.value;   // options that change other choices or the color list redraw the form
      if(k==="o.chart"&&wpState.isNew&&typeof CT_SIZE!=="undefined"&&CT_SIZE[s.value])[d.w,d.h]=CT_SIZE[s.value];   // a new tile takes the chart's natural size
      if(k==="o.cells"&&wpState.isNew&&d.opts.chart==="ribbon")d.h=+s.value>5?2:1;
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
    if(!wpState)return;const ws=getDash().widgets,d=wpState.draft;delete TILE_VIEW[d.id];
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
    try{localStorage.removeItem(BOARD_INFO[n].tabKey);}catch(e){}if(n===BOARD){DASH_CHECKED=null;dashRoot();}saveDash();
    if(currentView===n)renderDashboard();toast(`${BOARD_INFO[n].name} reset to the default tiles`);};
  document.getElementById("dashResetBtn").onclick=()=>reset("dashboard");
  document.getElementById("modelResetBtn").onclick=()=>reset("model");
})();

