"use strict";
/* ============ CONFIG ============ */
// Built-in category lists. A library can keep its own lists (library.json `categories`); see catList().
const BASE_CATS={genre:["Fiction","Nonfiction"],
  subgenre:["Fantasy","Sci-Fi","Literary Fiction","Satire","Horror","Thriller","Biography","History","Long Form","Policy","Politics & Society","Science"],
  region:["North America","Western Europe","Eastern Europe","Asia Pacific","Latin America","Middle East","Africa"],
  gender:["Men","Women","Other"]};
const CAT_LOCKED=new Set(["genre:Fiction","genre:Nonfiction"]);   // the stats ribbon and year table count these two
let CATS=null;   // this library's lists, or null for the built-in ones
function catReg(k){return (CATS&&Array.isArray(CATS[k]))?CATS[k]:BASE_CATS[k];}
// The list for pickers, filters and charts: this library's list, then any other value a title already uses.
function catList(k){const out=catReg(k).slice(),seen=new Set(out);
  [...(BOOKS||[]),...(QUEUE||[])].forEach(b=>{(k in AUTHOR_FLAT?valsOf(b,k):[b&&b[k]]).forEach(v=>{if(v&&!seen.has(v)){seen.add(v);out.push(v);}});});return out;}
function catUses(k,v){return [...(BOOKS||[]),...(QUEUE||[])].filter(b=>b&&(k in AUTHOR_FLAT?hasVal(b,k,v):b[k]===v)).length;}
function readCats(c){if(!c||typeof c!=="object"||Array.isArray(c))return null;const out={};
  Object.keys(BASE_CATS).forEach(k=>{if(Array.isArray(c[k]))out[k]=[...new Set(c[k].filter(v=>typeof v==="string"&&v.trim()).map(v=>v.trim().slice(0,40)))];});
  ["Fiction","Nonfiction"].forEach(g=>{if(out.genre&&!out.genre.includes(g))out.genre.unshift(g);});
  return Object.keys(out).length?out:null;}
// Country -> region (seeded from your data, plus common extras)
const COUNTRY_REGION={
 "United States":"North America","Canada":"North America","Mexico":"Latin America",
 "United Kingdom":"Western Europe","Ireland":"Western Europe","France":"Western Europe","Germany":"Western Europe",
 "Spain":"Western Europe","Italy":"Western Europe","Portugal":"Western Europe","Netherlands":"Western Europe",
 "Belgium":"Western Europe","Switzerland":"Western Europe","Austria":"Western Europe","Sweden":"Western Europe",
 "Norway":"Western Europe","Denmark":"Western Europe","Finland":"Western Europe","Iceland":"Western Europe","Greece":"Western Europe",
 "Russia":"Eastern Europe","Poland":"Eastern Europe","Hungary":"Eastern Europe","Czech Republic":"Eastern Europe","Czechia":"Eastern Europe",
 "Ukraine":"Eastern Europe","Romania":"Eastern Europe","Bulgaria":"Eastern Europe","Serbia":"Eastern Europe","Croatia":"Eastern Europe",
 "China":"Asia Pacific","Japan":"Asia Pacific","India":"Asia Pacific","Australia":"Asia Pacific","New Zealand":"Asia Pacific",
 "Bangladesh":"Asia Pacific","Pakistan":"Asia Pacific","South Korea":"Asia Pacific","Korea":"Asia Pacific","Vietnam":"Asia Pacific",
 "Indonesia":"Asia Pacific","Thailand":"Asia Pacific","Philippines":"Asia Pacific","Taiwan":"Asia Pacific","Singapore":"Asia Pacific",
 "Israel":"Middle East","Lebanon":"Middle East","Palestine":"Middle East","Iran":"Middle East","Turkey":"Middle East",
 "Egypt":"Middle East","Saudi Arabia":"Middle East","Iraq":"Middle East","Syria":"Middle East",
 "Nigeria":"Africa","Somalia":"Africa","Kenya":"Africa","South Africa":"Africa","Ghana":"Africa","Zimbabwe":"Africa","Ethiopia":"Africa",
 "Chile":"Latin America","Colombia":"Latin America","Argentina":"Latin America","Brazil":"Latin America","Peru":"Latin America",
 "Cuba":"Latin America","Venezuela":"Latin America","Guatemala":"Latin America"
};
// Wikidata label normalization
const COUNTRY_ALIAS={"United States of America":"United States","People's Republic of China":"China",
 "Kingdom of the Netherlands":"Netherlands","Czech Republic":"Czechia"};
// Word-count model — log-log regression on PAGES, trained on exact word counts from
// Project Gutenberg full texts (ground truth), with page counts from Open Library
// (the same source the app auto-fills, so train & inference match).
//   words = exp(c) * pages^a
// 5-fold CV: median error ~18%, MAPE ~27%, R² ~0.75 (n=200).
// Notes: fiction vs nonfiction made no real difference on true data, so no genre term.
// The relationship is genuinely scattered (real variation in words/page + edition-level
// page-count noise). The user's own "actual" counts are audiobook-derived estimates that
// run ~13% lower, so they are treated as estimates, not ground truth.
const WORD_MODEL={a:1.056781, c:5.448192, mape:26.5, medape:17.6, r2:0.746, n:200,
  // other factors tried (Dec 2026, 50× repeated 5-fold CV): change in median error vs pages only. None helped.
  tested:[["Fiction or nonfiction",0.6],["Topic (history, science…)",1.4],["Author region",0.2],["Publication year",0.4],["All of these",1.7]],
  est(pages,genre){if(!pages||pages<=0)return null;
    return Math.round(Math.exp(this.a*Math.log(pages)+this.c));}};

/* ============ STATE ============ */
let BOOKS=[];                 // array of book objects
let HL=[];                    // highlights: {id,key,title,author,type,text,page,location,added,source,fav}
let HL_SELECTED=null;         // Highlights view: selected title key (null = all titles)
let FAV=[];                   // durable favorite archive: [{sig,title,author,text,type,location,page,added,source,favedAt}] — survives Kindle re-imports & overwrites
let SUPPRESSED=[];            // hlSig() signatures of highlights the user removed as duplicates — skipped on future Kindle imports
let VOCAB_SELECTED=null;      // Vocabulary view: selected title key (null = all)
let NOTES=[];                 // book notes: [{id,key,title,author,text,added}], keyed by title like highlights
let EXTRA={};                 // top-level keys this version doesn't know, written back unchanged
let QUEUE=[];                 // reading list: books to read next (not in the library until started)
let ALIASES={};               // Kindle title → library title (normalized key → title), for books Kindle names differently
let DEFS={};                  // cached word definitions {wordLower:{ok,def,pos,src,senses,roots…, note}} (see views.js) — persisted so they're offline after first fetch
let HL_UPDATED=null;          // ISO timestamp highlights were last changed (any source)
let DATA_UPDATED=null;        // ISO timestamp shown in the "Updated …" pill (= last DATA edit, not import/open)
let LIB_UPDATED=null;         // canonical "data last modified" — only bumped on real edits, round-trips in the file
function touchData(){LIB_UPDATED=DATA_UPDATED=new Date().toISOString();}  // call whenever book/highlight data changes
let LIB_NAME=null;            // active library's display name (shown as the app title)
// This library's settings, saved in library.json `settings`: Page order and names, category colors, hidden columns
// and features turned off. They live only here (theme and the Tab on screen are per device, in localStorage).
// Older versions kept a copy of each in localStorage; those copies seed this once, then are removed on the next save.
const LEGACY_SET_KEYS={tabOrder:"readingListTabOrder",catColors:"rlCatColors",hiddenColumns:"readingListHiddenCols",featuresOff:"readingListFeaturesOff"};
let LIB_SET=readSettings(Object.fromEntries(Object.entries(LEGACY_SET_KEYS).map(([k,ls])=>{try{return [k,JSON.parse(localStorage.getItem(ls))];}catch(e){return [k,null];}})));
function readSettings(s){const o={},obj=v=>v&&typeof v==="object"&&!Array.isArray(v);if(!obj(s))return o;
  if(Array.isArray(s.tabOrder))o.tabOrder=s.tabOrder.filter(v=>typeof v==="string");
  if(obj(s.catColors))o.catColors=s.catColors;
  if(obj(s.hiddenColumns))o.hiddenColumns=s.hiddenColumns;
  if(Array.isArray(s.featuresOff))o.featuresOff=s.featuresOff.filter(v=>typeof v==="string");
  if(obj(s.pageNames)){const n=Object.entries(s.pageNames).filter(([,v])=>typeof v==="string"&&v.trim()).map(([k,v])=>[k,v.trim().slice(0,40)]);
    if(n.length)o.pageNames=Object.fromEntries(n);}
  if(typeof s.startPage==="string"&&s.startPage)o.startPage=s.startPage;
  if(obj(s.perennialStyle)){const p={};
    if(["accent","none"].includes(s.perennialStyle.highlight))p.highlight=s.perennialStyle.highlight;
    if(s.perennialStyle.bold===true)p.bold=true;
    if(Object.keys(p).length)o.perennialStyle=p;}
  return o;}
function setLibSet(k,v){if(v==null)delete LIB_SET[k];else LIB_SET[k]=v;}
let DATA_LOADED=false;        // true once a real library is in memory — Mac app never saves before this
let fileHandle=null;          // FileSystemFileHandle when connected
let sortKey="id", sortDir=-1; // default newest first
let currentView="library";
const supportsFS = "showOpenFilePicker" in window;
const LS_KEY="readingListData", IDB_DB="readingListDB";
// Native (Tauri) shell detection — dormant in normal browsers
const isNative = !!(window.__TAURI__ && window.__TAURI__.core);
function tauriInvoke(cmd,args){return window.__TAURI__.core.invoke(cmd,args);}

/* ============ IndexedDB for file handle persistence ============ */
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open(IDB_DB,1);
  r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function idbSet(k,v){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction("kv","readwrite");
  t.objectStore("kv").put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});}
async function idbGet(k){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction("kv","readonly");
  const rq=t.objectStore("kv").get(k);rq.onsuccess=()=>res(rq.result);rq.onerror=()=>rej(rq.error);});}

