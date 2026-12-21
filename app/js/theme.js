/* ============ THEME ============ */
const THEME_KEY="rlTheme",THEME_LIGHT_KEY="rlThemeLight",THEME_DARK_KEY="rlThemeDark";
// [value, label, light?, group]
const THEMES=[
  ["light","☀️ Light",true,"Simple"],["dark","🌑 Dark",false,"Simple"],
  ["latte","☕ Catppuccin Latte",true,"Light"],["paper","📜 Paper",true,"Light"],["solarized-light","🌅 Solarized Light",true,"Light"],
  ["gruvbox-light","🌾 Gruvbox Light",true,"Light"],["rose-pine-dawn","🌸 Rosé Pine Dawn",true,"Light"],["high-contrast","◐ High Contrast",true,"Light"],
  ["mocha","🌿 Catppuccin Mocha",false,"Dark"],["macchiato","🌙 Catppuccin Macchiato",false,"Dark"],["frappe","🪻 Catppuccin Frappé",false,"Dark"],
  ["nord","❄️ Nord",false,"Dark"],["gruvbox","🍂 Gruvbox",false,"Dark"],["dracula","🧛 Dracula",false,"Dark"],
  ["solarized-dark","🌌 Solarized Dark",false,"Dark"],["tokyo-night","🌃 Tokyo Night",false,"Dark"],["rose-pine","🌹 Rosé Pine",false,"Dark"],
  ["everforest","🌲 Everforest",false,"Dark"],["kanagawa","🌊 Kanagawa",false,"Dark"],["one-dark","🌘 One Dark",false,"Dark"]];
const SYS_DARK=matchMedia("(prefers-color-scheme: dark)");
function themeOpts(list){const groups=[...new Set(list.map(t=>t[3]))];
  return groups.map(g=>`<optgroup label="${g}">`+list.filter(t=>t[3]===g).map(t=>`<option value="${t[0]}">${t[1]}</option>`).join("")+`</optgroup>`).join("");}
function lsGet(k,d){try{return localStorage.getItem(k)||d;}catch(e){return d;}}
// "system" follows the device's light/dark appearance, using the light and dark themes chosen for it.
function resolveTheme(name){
  if(name!=="system")return THEMES.some(t=>t[0]===name)?name:"mocha";
  const n=SYS_DARK.matches?lsGet(THEME_DARK_KEY,"dark"):lsGet(THEME_LIGHT_KEY,"light");
  return THEMES.some(t=>t[0]===n)?n:(SYS_DARK.matches?"dark":"light");
}
function setThemeAttr(){
  const name=lsGet(THEME_KEY,"mocha"),real=resolveTheme(name),t=THEMES.find(x=>x[0]===real);
  document.documentElement.dataset.theme=real;
  document.documentElement.style.colorScheme=t&&t[2]?"light":"dark";   // native scrollbars and controls match
  document.documentElement.classList.toggle("theme-light",!!(t&&t[2]));   // light themes get softer outlines (charts, grid)
  document.getElementById("themeSel").value=name;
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
  document.getElementById("themeSel").innerHTML=`<optgroup label="Automatic"><option value="system">🌓 Match system</option></optgroup>`+themeOpts(THEMES);
  document.getElementById("themeLightSel").innerHTML=themeOpts(THEMES.filter(t=>t[2]));
  document.getElementById("themeDarkSel").innerHTML=themeOpts(THEMES.filter(t=>!t[2]));
  setThemeAttr();
  SYS_DARK.addEventListener("change",()=>{if(lsGet(THEME_KEY,"")==="system")applyTheme("system");});
}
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

