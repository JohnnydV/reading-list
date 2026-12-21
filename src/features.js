/* ============ FEATURES ============
   Settings → Features turns tabs and parts of the app off, down to a plain Library list.
   Off only hides things: no data is removed, and turning a feature back on brings it all back.
   The list of what's off travels in library.json's settings, like the tab order. */
const FEAT_KEY="readingListFeaturesOff";
// tab: the tab it shows or hides. needs: only available while that feature is on.
const FEATURE_DEFS=[
  {k:"dashboard",tab:"dashboard",label:"Dashboard",desc:"Charts and summary tiles"},
  {k:"reading",tab:"reading",label:"Currently Reading",desc:"The books you're in the middle of"},
  {k:"queue",tab:"queue",label:"Reading List",desc:"Books you plan to read next"},
  {k:"perennial",tab:"perennial",label:"Perennial Shelf",desc:"Books you re-read, and the ★ Perennial button"},
  {k:"highlights",tab:"highlights",label:"Highlights",desc:"Kindle and hand-entered passages, favorites, and highlight tiles"},
  {k:"vocab",tab:"vocab",label:"Vocabulary",desc:"Single-word highlights, with definitions",needs:"highlights"},
  {k:"model",tab:"model",label:"Model",desc:"How word counts are estimated from pages"},
  {k:"stats",label:"Library summary",desc:"The yearly and all-time numbers above the Library"},
  {k:"tags",label:"Tags",desc:"Tags on books, in the profile, search and the Tags column"},
  {k:"notes",label:"Notes",desc:"Notes on books, in the profile and search"},
];
function featuresOff(){try{const a=JSON.parse(localStorage.getItem(FEAT_KEY));return Array.isArray(a)?a:[];}catch(e){return [];}}
function featureOn(k){
  const d=FEATURE_DEFS.find(x=>x.k===k);if(!d)return true;          // Library and anything unknown: always on
  return !featuresOff().includes(k)&&(!d.needs||featureOn(d.needs));
}
function tabOn(view){const d=FEATURE_DEFS.find(x=>x.tab===view);return !d||featureOn(d.k);}
// Show or hide everything that depends on a feature. Safe to call any time.
function applyFeatures(){
  const root=document.documentElement;
  FEATURE_DEFS.forEach(d=>root.classList.toggle("off-"+d.k,!featureOn(d.k)));
  document.querySelectorAll(".tabs .tab[data-view]").forEach(t=>{t.hidden=!tabOn(t.dataset.view);});
  const q=document.getElementById("search");
  if(q)q.placeholder="Search title, author"+(featureOn("tags")?", tag":"")+(featureOn("notes")?", notes":"")+"…";
  if(!tabOn(currentView)){currentView="library";
    document.querySelectorAll(".tabs .tab").forEach(x=>x.classList.toggle("active",x.dataset.view==="library"));}
}
function setFeature(k,on){
  const off=new Set(featuresOff());if(on)off.delete(k);else off.add(k);
  try{localStorage.setItem(FEAT_KEY,JSON.stringify([...off]));}catch(e){}
  applyFeatures();renderFeatureSettings();render();saveDash();   // saveDash: the choice is saved with the library
}
function renderFeatureSettings(){
  const host=document.getElementById("featureList");if(!host)return;
  const off=new Set(featuresOff());
  const row=d=>{const blocked=d.needs&&!featureOn(d.needs),on=!off.has(d.k)&&!blocked;
    return `<label class="featrow${blocked?" blocked":""}"><input type="checkbox" data-feat="${d.k}"${on?" checked":""}${blocked?" disabled":""}>`+
      `<span><b>${d.label}</b><span class="muted">${blocked?`Needs ${FEATURE_DEFS.find(x=>x.k===d.needs).label}`:d.desc}</span></span></label>`;};
  host.innerHTML=`<div class="setlabel">Tabs</div>`+
    `<label class="featrow"><input type="checkbox" checked disabled><span><b>Library</b><span class="muted">Always on</span></span></label>`+
    FEATURE_DEFS.filter(d=>d.tab).map(row).join("")+
    `<div class="setlabel" style="margin-top:14px">Details</div>`+FEATURE_DEFS.filter(d=>!d.tab).map(row).join("");
  host.querySelectorAll("[data-feat]").forEach(x=>x.onchange=()=>setFeature(x.dataset.feat,x.checked));
}
// Dashboard tiles that belong to a feature that's off are hidden (and left out of the tile gallery).
// The model's own charts go with the Model tab; "your reading vs training sample" is about your reading, so it stays.
const TILE_FEATURE={hlBooks:"highlights",randomHl:"highlights"};
function tileFeatureOn(type){const def=type&&WIDGETS[type];
  if(TILE_FEATURE[type])return featureOn(TILE_FEATURE[type]);
  return !(def&&def.group==="model")||featureOn("model");}
