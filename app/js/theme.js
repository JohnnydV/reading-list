/* ============ THEME ============ */
const THEME_KEY="rlTheme",THEME_LIGHT_KEY="rlThemeLight",THEME_DARK_KEY="rlThemeDark";
// [value, label, light?, group]
const THEMES=[
  ["light","Light",true,"Simple"],["dark","Dark",false,"Simple"],
  ["latte","Catppuccin Latte",true,"Light"],["paper","Paper",true,"Light"],["solarized-light","Solarized Light",true,"Light"],
  ["gruvbox-light","Gruvbox Light",true,"Light"],["rose-pine-dawn","Rosé Pine Dawn",true,"Light"],["high-contrast","High Contrast",true,"Light"],
  ["mocha","Catppuccin Mocha",false,"Dark"],["macchiato","Catppuccin Macchiato",false,"Dark"],["frappe","Catppuccin Frappé",false,"Dark"],
  ["nord","Nord",false,"Dark"],["gruvbox","Gruvbox",false,"Dark"],["dracula","Dracula",false,"Dark"],
  ["solarized-dark","Solarized Dark",false,"Dark"],["tokyo-night","Tokyo Night",false,"Dark"],["rose-pine","Rosé Pine",false,"Dark"],
  ["everforest","Everforest",false,"Dark"],["kanagawa","Kanagawa",false,"Dark"],["one-dark","One Dark",false,"Dark"]];
const SYS_DARK=matchMedia("(prefers-color-scheme: dark)");
// Themes made with + New theme, saved on this device: [{id,name,light,vars:{base:"#…",…}}].
const CUSTOM_THEME_KEY="rlCustomThemes";
const THEME_VAR_NAMES=["crust","mantle","base","surface0","surface1","surface2","overlay0","overlay1","text","subtext1","subtext0",
  "blue","lavender","sapphire","sky","teal","green","yellow","peach","mauve","pink","red","maroon"];
function customThemes(){try{const a=JSON.parse(localStorage.getItem(CUSTOM_THEME_KEY)||"[]");
  return Array.isArray(a)?a.filter(t=>t&&/^custom-[a-z0-9]+$/.test(t.id)&&t.vars&&typeof t.vars==="object").map(t=>({id:t.id,name:String(t.name||"Custom theme").slice(0,40),light:!!t.light,
    vars:Object.fromEntries(THEME_VAR_NAMES.filter(k=>/^#[0-9a-f]{6}$/i.test(t.vars[k])).map(k=>[k,t.vars[k]]))})):[];}catch(e){return [];}}
function saveCustomThemes(list){try{localStorage.setItem(CUSTOM_THEME_KEY,JSON.stringify(list));}catch(e){}injectCustomThemes();}
function themeCss(id,vars){return `html[data-theme="${id}"]{`+Object.entries(vars).map(([k,v])=>`--${k}:${v};`).join("")+"}";}
function injectCustomThemes(draft){let el=document.getElementById("rlCustomThemeCss");
  if(!el){el=document.createElement("style");el.id="rlCustomThemeCss";document.head.appendChild(el);}
  el.textContent=customThemes().map(t=>themeCss(t.id,t.vars)).join("\n")+(draft?"\n"+themeCss("custom-draft",draft):"");}
// Built-in and custom themes, as [value, label, light?, group].
function allThemes(){return THEMES.concat(customThemes().map(t=>[t.id,t.name,t.light,"Custom"]));}
// A theme's colors, read from its CSS (built-in) or its saved values (custom).
let THEME_VAR_CACHE=null;
function themeVars(id){
  const c=customThemes().find(t=>t.id===id);if(c)return c.vars;
  if(!THEME_VAR_CACHE){THEME_VAR_CACHE={};
    for(const sh of document.styleSheets){let rules;try{rules=sh.cssRules;}catch(e){continue;}
      for(const r of rules){const m=r.selectorText&&r.selectorText.match(/^html\[data-theme="([^"]+)"\]$/);if(!m)continue;
        const o=THEME_VAR_CACHE[m[1]]||(THEME_VAR_CACHE[m[1]]={});
        THEME_VAR_NAMES.forEach(k=>{const v=r.style.getPropertyValue("--"+k).trim();if(v)o[k]=v;});}}}
  return THEME_VAR_CACHE[id]||{};
}
const THEME_SWATCHES=["base","text","blue","mauve","green","yellow","peach","red"];
function themeSwatchesHtml(id){const v=themeVars(id);
  return `<span class="thsw" style="background:${v.mantle||"transparent"}">`+THEME_SWATCHES.map(k=>`<i style="background:${v[k]||"transparent"}"></i>`).join("")+`</span>`;}
function renderThemeList(){
  const host=document.getElementById("themeList");if(!host)return;
  const cur=lsGet(THEME_KEY,"mocha"),list=allThemes(),groups=[...new Set(list.map(t=>t[3]))];
  const opt=(id,label,sw,extra="")=>`<button type="button" class="themeopt${cur===id?" on":""}" role="radio" aria-checked="${cur===id}" data-theme-id="${id}">`+
    `<span class="thname">${escapeHtml(label)}</span>${sw}${extra}</button>`;
  const sysSw=`<span class="thsys">${themeSwatchesHtml(lsGet(THEME_LIGHT_KEY,"light"))}${themeSwatchesHtml(lsGet(THEME_DARK_KEY,"dark"))}</span>`;
  host.innerHTML=`<div class="thgroup"><div class="thglabel">Automatic</div>${opt("system","Match system",sysSw)}</div>`+
    groups.map(g=>`<div class="thgroup"><div class="thglabel">${g}</div>`+list.filter(t=>t[3]===g).map(t=>
      opt(t[0],t[1],themeSwatchesHtml(t[0]),g==="Custom"?`<span class="thedit" data-theme-edit="${t[0]}" role="button" tabindex="0" title="Edit or delete this theme" aria-label="Edit ${escapeHtml(t[1])}">Edit</span>`:"")).join("")+`</div>`).join("");
}
function themeOpts(list){const groups=[...new Set(list.map(t=>t[3]))];
  return groups.map(g=>`<optgroup label="${g}">`+list.filter(t=>t[3]===g).map(t=>`<option value="${t[0]}">${t[1]}</option>`).join("")+`</optgroup>`).join("");}
function lsGet(k,d){try{return localStorage.getItem(k)||d;}catch(e){return d;}}
// "system" follows the device's light/dark appearance, using the light and dark themes chosen for it.
function resolveTheme(name){
  const all=allThemes();
  if(name!=="system")return all.some(t=>t[0]===name)?name:"mocha";
  const n=SYS_DARK.matches?lsGet(THEME_DARK_KEY,"dark"):lsGet(THEME_LIGHT_KEY,"light");
  return all.some(t=>t[0]===n)?n:(SYS_DARK.matches?"dark":"light");
}
function setThemeAttr(){
  const name=lsGet(THEME_KEY,"mocha"),real=resolveTheme(name),t=allThemes().find(x=>x[0]===real);
  document.documentElement.dataset.theme=real;
  document.documentElement.style.colorScheme=t&&t[2]?"light":"dark";   // native scrollbars and controls match
  document.documentElement.classList.toggle("theme-light",!!(t&&t[2]));   // light themes get softer outlines (charts, grid)
  renderThemeList();
  document.getElementById("themeSysRow").hidden=name!=="system";
  document.getElementById("themeLightSel").value=lsGet(THEME_LIGHT_KEY,"light");
  document.getElementById("themeDarkSel").value=lsGet(THEME_DARK_KEY,"dark");
}
function applyTheme(name){
  try{localStorage.setItem(THEME_KEY,name);}catch(e){}
  setThemeAttr();
  if(currentView==="dashboard"||currentView==="model")render(); // recolor charts
}
function initTheme(){
  injectCustomThemes();fillSysThemeSelects();
  setThemeAttr();
  SYS_DARK.addEventListener("change",()=>{if(lsGet(THEME_KEY,"")==="system")applyTheme("system");});
}
function fillSysThemeSelects(){const all=allThemes();
  document.getElementById("themeLightSel").innerHTML=themeOpts(all.filter(t=>t[2]));
  document.getElementById("themeDarkSel").innerHTML=themeOpts(all.filter(t=>!t[2]));}
function cssVar(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim();}
// Mix two #rrggbb colors (t = share of b). Anything else comes back as a.
function mixHex(a,b,t){const p=h=>/^#[0-9a-f]{6}$/i.test(h)?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null,x=p(a),y=p(b);
  if(!x||!y)return a;return "#"+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,"0")).join("");}
// The thin line between chart segments: the text color in dark themes (light lines), a light grey in light themes
// (near-black outlines there look heavy).
function segLine(){return document.documentElement.classList.contains("theme-light")?mixHex(cssVar("--panel"),cssVar("--ink"),0.16):cssVar("--ink");}
function themeColors(){
  const v=n=>cssVar("--"+n);
  const C={blue:v("blue"),mauve:v("mauve"),green:v("green"),peach:v("peach"),yellow:v("yellow"),
    teal:v("teal"),sapphire:v("sapphire"),pink:v("pink"),maroon:v("maroon"),red:v("red"),lav:v("lavender")};
  return {C, palette:[C.blue,C.mauve,C.green,C.peach,C.teal,C.yellow,C.pink,C.sapphire,C.maroon,C.red]};
}


/* ----- New theme / edit theme (Settings › Theme) ----- */
const THEME_ED_BASE=[["base","Background"],["mantle","Panels"],["text","Text"],["subtext0","Muted text"]];
const THEME_ED_COLORS=[["blue","Accent (blue)"],["lavender","Lavender"],["sapphire","Sapphire"],["sky","Sky"],["teal","Teal"],["green","Green"],
  ["yellow","Yellow"],["peach","Peach"],["maroon","Maroon"],["red","Red"],["mauve","Mauve"],["pink","Pink"]];
let THEME_ED=null;   // {id (null when new), vars}
function hexLum(h){const p=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4));
  return .2126*p[0]+.7152*p[1]+.0722*p[2];}
function toHex(c){if(/^#[0-9a-f]{6}$/i.test(c))return c.toLowerCase();
  const m=String(c).match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);return m?("#"+m[1]+m[1]+m[2]+m[2]+m[3]+m[3]).toLowerCase():"#888888";}
// The full set of theme colors from the ones the editor shows; borders and in-between shades come from the page colors.
function deriveThemeVars(v){const light=hexLum(v.base)>.4,o={...v};
  o.crust=mixHex(v.mantle,"#000000",light?.07:.3);
  [["surface0",.10],["surface1",.18],["surface2",.27],["overlay0",.42],["overlay1",.52]].forEach(([k,t])=>o[k]=mixHex(v.base,v.text,t));
  o.subtext1=mixHex(v.text,v.base,.12);return {vars:o,light};}
function themeEdFields(){const f=([k,l])=>`<label class="themeed-f"><input type="color" data-tv="${k}" value="${THEME_ED.vars[k]}"><span>${l}</span></label>`;
  document.getElementById("themeEdBase").innerHTML=THEME_ED_BASE.map(f).join("");
  document.getElementById("themeEdColors").innerHTML=THEME_ED_COLORS.map(f).join("");}
function themeEdPreview(){const {vars}=deriveThemeVars(THEME_ED.vars);injectCustomThemes(vars);
  const r=document.documentElement;r.dataset.theme="custom-draft";const light=hexLum(vars.base)>.4;
  r.style.colorScheme=light?"light":"dark";r.classList.toggle("theme-light",light);
  if(currentView==="dashboard"||currentView==="model")render();}
function openThemeEditor(id){
  const c=id?customThemes().find(t=>t.id===id):null;
  const from=c?null:resolveTheme(lsGet(THEME_KEY,"mocha"));
  const src=c?c.vars:themeVars(from);
  THEME_ED={id:c?c.id:null,vars:Object.fromEntries(THEME_ED_BASE.concat(THEME_ED_COLORS).map(([k])=>[k,toHex(src[k]||"#888888")]))};
  document.getElementById("themeEdTitle").textContent=c?"Edit theme":"New theme";
  document.getElementById("themeEdName").value=c?c.name:"";
  const fromSel=document.getElementById("themeEdFrom");
  fromSel.innerHTML=(c?'<option value="">Keep these colors</option>':"")+themeOpts(allThemes());fromSel.value=c?"":from;
  document.getElementById("themeEdDelete").hidden=!c;
  themeEdFields();
  closeSettings();document.getElementById("themeEdOverlay").classList.add("open");
  themeEdPreview();setTimeout(()=>document.getElementById("themeEdName").focus(),0);
}
function closeThemeEditor(){document.getElementById("themeEdOverlay").classList.remove("open");THEME_ED=null;
  injectCustomThemes();setThemeAttr();if(currentView==="dashboard"||currentView==="model")render();
  openSettings();}
function saveThemeEditor(){if(!THEME_ED)return;
  const name=document.getElementById("themeEdName").value.replace(/\s+/g," ").trim().slice(0,40)||"My theme";
  const {vars,light}=deriveThemeVars(THEME_ED.vars),list=customThemes();
  const id=THEME_ED.id||("custom-"+Date.now().toString(36));
  const t={id,name,light,vars},i=list.findIndex(x=>x.id===id);
  if(i>=0)list[i]=t;else list.push(t);
  saveCustomThemes(list);fillSysThemeSelects();
  try{localStorage.setItem(THEME_KEY,id);}catch(e){}
  THEME_ED=null;document.getElementById("themeEdOverlay").classList.remove("open");
  setThemeAttr();if(currentView==="dashboard"||currentView==="model")render();
  openSettings();toast(i>=0?`Saved “${name}”`:`Added “${name}”`);}
function deleteThemeEditor(){if(!THEME_ED||!THEME_ED.id)return;
  const list=customThemes(),t=list.find(x=>x.id===THEME_ED.id);if(!t)return;
  saveCustomThemes(list.filter(x=>x.id!==t.id));fillSysThemeSelects();
  const wasCur=lsGet(THEME_KEY,"")===t.id;if(wasCur){try{localStorage.setItem(THEME_KEY,"mocha");}catch(e){}}
  THEME_ED=null;document.getElementById("themeEdOverlay").classList.remove("open");
  setThemeAttr();openSettings();
  toastUndo(`Deleted “${t.name}”`,()=>{const l=customThemes();if(!l.some(x=>x.id===t.id))l.push(t);saveCustomThemes(l);fillSysThemeSelects();
    if(wasCur){try{localStorage.setItem(THEME_KEY,t.id);}catch(e){}}setThemeAttr();});}
