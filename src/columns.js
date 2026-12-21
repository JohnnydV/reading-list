/* ============ COLUMN PICKER ============ */
// Every table can show or hide its columns from the ⋮ button in its first header cell.
// Choices are remembered per table by header label, and travel in library.json's settings
// (so the iPad matches the Mac). The first column, and any header marked data-lock or
// without a label (like the Reading List's buttons), always shows.
const COLS_KEY="readingListHiddenCols";
const COL_DEFAULT_HIDDEN={library:["Gender","Country","Tags","Published"],reading:["Gender","Country","Tags","Published"],queue:["Country","Region"]};
function hiddenColsAll(){try{const o=JSON.parse(localStorage.getItem(COLS_KEY));return o&&typeof o==="object"&&!Array.isArray(o)?o:{};}catch(e){return {};}}
function hiddenColsFor(key){const o=hiddenColsAll();return new Set(Array.isArray(o[key])?o[key]:(COL_DEFAULT_HIDDEN[key]||[]));}
function colHeads(table){
  const ths=table&&table.tHead&&table.tHead.rows[0]?[...table.tHead.rows[0].cells]:[];
  ths.forEach(th=>{if(th.dataset.col==null)th.dataset.col=th.textContent.replace(/[▲▼⋮]/g,"").trim();});
  return ths;
}
function colLocked(th,i){return !i||th.hasAttribute("data-lock")||th.hasAttribute("data-colanchor")||!th.dataset.col;}
// Apply the saved choices to `table` and give it a ⋮ button. Call after each time the table is drawn.
function colToggle(table,key){
  const ths=colHeads(table);if(!ths.length)return;
  const hid=hiddenColsFor(key),off=new Set();
  ths.forEach((th,i)=>{if(!colLocked(th,i)&&hid.has(th.dataset.col))off.add(i);});
  [...table.rows].forEach(r=>{if(r.cells.length!==ths.length)return;   // skip rows that span columns
    [...r.cells].forEach((c,i)=>c.classList.toggle("colhid",off.has(i)));});
  const anchor=ths.find(th=>th.hasAttribute("data-colanchor"))||ths[0];
  if(anchor.querySelector(".colbtn"))return;
  const b=document.createElement("button");
  b.type="button";b.className="colbtn";b.textContent="⋮";b.title="Show or hide columns";b.setAttribute("aria-label","Show or hide columns");
  b.onclick=e=>{e.stopPropagation();e.preventDefault();
    if(COL_MENU&&COL_MENU.btn===b){closeColMenu();return;}
    openColMenu(table,key,b);};
  anchor.appendChild(b);
}
let COL_MENU=null;
function closeColMenu(){if(!COL_MENU)return;COL_MENU.el.remove();
  document.removeEventListener("mousedown",COL_MENU.out,true);document.removeEventListener("keydown",COL_MENU.esc,true);COL_MENU=null;}
function openColMenu(table,key,btn){
  closeColMenu();
  const opts=colHeads(table).filter((th,i)=>!colLocked(th,i)).map(th=>th.dataset.col);
  const hid=hiddenColsFor(key);
  const m=document.createElement("div");m.className="colmenu";
  m.innerHTML=`<div class="colmenu-h">Columns</div>`+
    opts.map(l=>`<label><input type="checkbox" data-col="${escapeHtml(l)}"${hid.has(l)?"":" checked"}><span>${escapeHtml(l)}</span></label>`).join("")+
    `<button type="button" class="btn" data-colall>Show all</button>`;
  const save=()=>{const now=new Set([...m.querySelectorAll("input[data-col]")].filter(x=>!x.checked).map(x=>x.dataset.col));
    // keep choices for columns this table isn't showing right now
    hid.forEach(l=>{if(!opts.includes(l))now.add(l);});
    const o=hiddenColsAll();o[key]=[...now];
    try{localStorage.setItem(COLS_KEY,JSON.stringify(o));}catch(e){}
    colToggle(table,key);saveDash();};
  m.addEventListener("change",save);
  m.querySelector("[data-colall]").onclick=()=>{m.querySelectorAll("input[data-col]").forEach(x=>x.checked=true);save();};
  document.body.appendChild(m);
  const r=btn.getBoundingClientRect(),w=m.offsetWidth,h=m.offsetHeight;
  m.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+"px";
  m.style.top=(r.bottom+4+h>innerHeight-8?Math.max(8,r.top-h-4):r.bottom+4)+"px";
  const out=e=>{if(!m.contains(e.target)&&e.target!==btn)closeColMenu();};
  const esc=e=>{if(e.key==="Escape"){e.stopPropagation();closeColMenu();btn.focus();}};
  document.addEventListener("mousedown",out,true);document.addEventListener("keydown",esc,true);
  COL_MENU={el:m,btn,out,esc};
  const first=m.querySelector("input");if(first)first.focus();
}
window.addEventListener("resize",closeColMenu);
window.addEventListener("scroll",e=>{if(COL_MENU&&!COL_MENU.el.contains(e.target))closeColMenu();},true);
