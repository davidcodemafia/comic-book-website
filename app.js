"use strict";
// Comics come from api/comics.js, which holds the Comic Vine key. The GitHub copy of the site borrows it.
const SHARED = location.hostname.endsWith(".github.io") ? "https://comic-book-website-olive.vercel.app/api/comics" : "/api/comics";
// Accounts and friends (accounts.js and api/account.js). Needs a database connected on the host.
const ACCOUNTS = true;
const PUBS = { marvel:{name:"Marvel"}, dc:{name:"DC"} };
const PAGE = 40, DAY = 864e5;
// Well-known series shown first when the search box is empty.
const FIRST = ["The Amazing Spider-Man","Batman","The Uncanny X-Men","Superman","Detective Comics","Fantastic Four","Action Comics","The Avengers","Wonder Woman","Daredevil","The Flash","The Incredible Hulk","Green Lantern","Iron Man","Justice League of America","The Mighty Thor","Captain America","Nightwing","Wolverine","Teen Titans"];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const safeUrl = u => /^https:\/\//.test(u || "") ? u : "";
const norm = s => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const bare = s => norm(s).replace(/^the /,"");
const main = $("#main");

/* ---------- storage ---------- */
const memory = {};
let storageOK = true;
const store = {
  get(k){ try{ return localStorage.getItem(k) ?? memory[k] ?? null }catch{ return memory[k] ?? null } },
  set(k,v){ memory[k]=v; try{ localStorage.setItem(k,v); storageOK=true }catch{ storageOK=false } },
  del(k){ delete memory[k]; try{ localStorage.removeItem(k) }catch{} }
};
// API responses are cached in IndexedDB so repeat visits make few requests.
const cache = {
  mem:new Map(), db:null,
  open(){ return this.db ||= new Promise(res=>{
    setTimeout(()=>res(null),4000); // some phones never answer
    try{
      const r=indexedDB.open("longbox-cache",1);
      r.onupgradeneeded=()=>r.result.createObjectStore("kv");
      r.onsuccess=()=>{ const d=r.result; d.onclose=()=>{ this.db=null }; d.onversionchange=()=>{ d.close(); this.db=null }; res(d) };
      r.onerror=r.onblocked=()=>res(null);
    }catch{ res(null) }
  }) },
  // Phones close the database when the page is in the background. Reopen once, then do without:
  // a lost cache only means asking for the data again.
  async run(mode,work){
    for(let i=0;i<2;i++){
      const db=await this.open(); if(!db) return null;
      try{ return await new Promise((res,rej)=>{ const t=db.transaction("kv",mode), r=work(t.objectStore("kv")); r.onsuccess=()=>res(r.result); r.onerror=t.onabort=t.onerror=()=>rej(r.error||t.error); setTimeout(()=>res(null),4000) }) }
      catch{ this.db=null }
    }
    return null;
  },
  async get(k,maxAge){ const hit=this.mem.get(k)||await this.run("readonly",s=>s.get(k)); return hit&&Date.now()-hit.t<maxAge?hit.v:null },
  async set(k,v){ const e={t:Date.now(),v}; this.mem.set(k,e); await this.run("readwrite",s=>s.put(e,k)) },
  async clear(){ this.mem.clear(); await this.run("readwrite",s=>s.clear()) }
};

for(const k of ["longbox-demo","longbox-sample","longbox-key"]) store.del(k); // no longer used
let comics = {};
let account = null; // {name, token} when signed in
if(ACCOUNTS) try{ const a=JSON.parse(store.get("longbox-account")); if(a?.name&&a?.token) account=a }catch{}
const hooks = {};   // filled in by accounts.js
const shelf = () => account ? "longbox-comics-"+account.name.toLowerCase() : "longbox-comics";
function loadComics(){ comics={}; try{ for(const c of Object.values(JSON.parse(store.get(shelf()))||{})) addClean(c) }catch{} }
function cleanComic(c){
  if(!c || !/^[\w-]{1,40}$/.test(String(c.id)) || !(c.owned||c.want||c.read)) return null;
  const t=v=>String(v??"").slice(0,300);
  return {id:String(c.id),num:t(c.num),title:t(c.title),volId:t(c.volId).replace(/[^\w-]/g,""),vol:t(c.vol),year:t(c.year),pub:Object.hasOwn(PUBS,c.pub)?c.pub:"",
    date:t(c.date),img:safeUrl(t(c.img)),url:safeUrl(t(c.url)),owned:!!c.owned,want:!!c.want&&!c.owned,read:!!c.read,at:+c.at||Date.now(),
    rating:[1,2,3,4,5].includes(+c.rating)?+c.rating:0,note:String(c.note??"").slice(0,1000),share:!!c.share};
}
function addClean(c){ const x=cleanComic(c); if(x) comics[x.id]=x; return !!x }
function save(){ store.set(shelf(),JSON.stringify(comics)); counts(); hooks.saved?.(); if(!storageOK) toast("This browser isn't letting the site save. Download a backup in Settings before you leave.") }
function counts(){ for(const t of ["owned","want","read"]) $(`.tabs [data-tab=${t}] span`).textContent=Object.values(comics).filter(c=>c[t]).length }

/* ---------- comic data ---------- */
async function ask(params){
  let r; try{ r=await fetch(SHARED+"?"+new URLSearchParams(params)) }catch{ throw new Error("Couldn't reach the comic service. Check you're online and try again.") }
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d) throw new Error(d?.error||"The comic service isn't working right now. Try again later.");
  return d;
}
const shared = {
  async catalogue(){
    return (await Promise.all(Object.keys(PUBS).map(async pub=>{
      let list=await cache.get("cat-"+pub,7*DAY);
      if(!list){ list=await ask({get:"series",publisher:pub}); await cache.set("cat-"+pub,list) }
      return list.map(([id,name])=>({id:String(id),name,pub}));
    }))).flat();
  },
  async details(ids){
    const out={}, need=[];
    for(const id of ids){ const c=await cache.get("vol-"+id,30*DAY); c?out[id]=c:need.push(id) }
    if(need.length) for(const [id,x] of Object.entries(await ask({get:"details",ids:need.sort((a,b)=>a-b).join(",")}))){ out[id]=x; cache.set("vol-"+id,x) }
    return out;
  },
  async issues(vol,offset){
    const k=`iss-${vol.id}-${offset}`; let r=await cache.get(k,2*DAY);
    if(!r){ r=await ask({get:"issues",series:vol.id,offset}); r.items.forEach(i=>i.url=safeUrl(i.url)); cache.set(k,r) }
    return r;
  }
};

/* ---------- pieces ---------- */
const coverHTML=(name,num,pub,img)=>`<b>${esc(name)}</b>${num?`<i>#${esc(num)}</i>`:""}${img?`<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:""}`;
// A cover that fails to load falls back to the lettered one beneath it.
document.addEventListener("error",e=>{ if(e.target.tagName==="IMG") e.target.remove() },true);
const when=d=>{ const m=/^(\d{4})-(\d\d)/.exec(d||""); return m?new Date(+m[1],m[2]-1).toLocaleDateString(undefined,{month:"short",year:"numeric"}):"" };
const shown=new Map(); // issues on screen, by id
function marks(c){
  const m=comics[c.id]||{}, label=`${c.vol} #${c.num}`;
  return [["owned","Own"],["want","Want"],["read","Read"]].map(([k,t])=>`<button data-m="${k}" aria-pressed="${!!m[k]}" aria-label="${t}: ${esc(label)}"${k==="want"&&m.owned?' disabled title="You own this one"':""}>${t}</button>`).join("");
}
function issueCard(c,extra){
  shown.set(c.id,c);
  const art=coverHTML(c.vol,c.num,c.pub,c.img);
  const sub=when(c.date);
  return `<li class="card" data-id="${esc(c.id)}"><button class="cover ${c.pub}" data-view="${esc(c.id)}" aria-label="Look at ${esc(c.vol)} #${esc(c.num)} in 3D">${art}</button>
    <h3>#${esc(c.num)}</h3><p>${c.title?esc(c.title)+"<br>":""}${sub}</p>${extra?.(c)||""}<div class="rate">${rateHTML(c)}</div><div class="marks">${marks(c)}</div></li>`;
}
const stars=n=>"★".repeat(n)+"☆".repeat(5-n);
// My own rating and note, whoever's list the comic is being shown in.
function rateHTML(c){
  const m=comics[c.id], n=m?.rating||0;
  return `<button data-rate aria-label="${n?`Rated ${n} out of 5. Change rating or note`:"Rate or add a note"}: ${esc(c.vol)} #${esc(c.num)}">${n?`<span class="stars">${stars(n)}</span>`:m?.note?"Edit note":"Rate it"}</button>${m?.note?`<p class="mynote">${esc(m.note)}</p>`:""}`;
}
let toastTimer, undoFn;
function toast(msg,undo){
  const t=$("#toast"); t.firstElementChild.textContent=msg; undoFn=undo; t.lastElementChild.hidden=!undo; t.hidden=false;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.hidden=true,undo?7000:6000);
}
$("#toast button").onclick=()=>{ $("#toast").hidden=true; undoFn?.() };

function pow(b,k){
  const r=b.getBoundingClientRect(), d=document.createElement("div"); d.className="pow"; d.setAttribute("aria-hidden","true");
  d.innerHTML=`<b>${ {owned:"Got it!",want:"Want!",read:"Done!"}[k] }</b>`; d.style.left=Math.min(Math.max(r.left+r.width/2,80),innerWidth-80)+"px"; d.style.top=r.top+"px";
  (document.querySelector("dialog[open]")||document.body).append(d); setTimeout(()=>d.remove(),800);
}
function setMark(c,k,on){
  const m=comics[c.id]||{...c,owned:false,want:false,read:false,at:Date.now(),rating:0,note:"",share:false}; // never copy a friend's rating or note
  m[k]=on; if(k==="owned"&&on) m.want=false;
  if(m.owned||m.want||m.read) comics[c.id]=m; else delete comics[c.id];
}
function snapshot(){ const s=JSON.stringify(comics), where=shelf(); return ()=>{ if(shelf()!==where) return; comics=JSON.parse(s); save(); tab==="browse"?refreshMarks():drawList() } }
const paint=(li,c)=>{ li.querySelector(".marks").innerHTML=marks(c); li.querySelector(".rate").innerHTML=rateHTML(c) };
const refreshMarks=()=>main.querySelectorAll(".card[data-id]").forEach(li=>{ const c=shown.get(li.dataset.id); if(c) paint(li,c) });

main.addEventListener("click",e=>{
  const b=e.target.closest("[data-m]"); if(!b) return;
  const li=b.closest(".card"), c=shown.get(li.dataset.id), k=b.dataset.m, on=b.getAttribute("aria-pressed")!=="true", undo=snapshot(), had=comics[c.id]?.rating||comics[c.id]?.note;
  if(on) pow(b,k);
  setMark(c,k,on); save();
  if(tab!=="browse" && !comics[c.id]?.[tab]){
    drawList(); (main.querySelector(".marks button")||$(".tabs [aria-current]")).focus({preventScroll:true});
    if(storageOK) toast(`${c.vol} #${c.num} ${k==="owned"&&on?"moved to Own":"removed from this list"}`,undo);
  }else{
    paint(li,c); li.querySelector(`[data-m=${k}]`).focus({preventScroll:true});
    if(had&&!comics[c.id]&&storageOK) toast(`${c.vol} #${c.num} is off all your lists, so its rating and note were removed`,undo);
  }
});

/* ---------- places to buy ---------- */
const SHOPS=[
  ["eBay UK","Buy It Now, cheapest first including postage","https://www.ebay.co.uk/sch/259104/i.html?_sop=15&LH_BIN=1&LH_PrefLoc=1&_nkw=",q=>q+["facsimile","reprint","homage","magnet","dollar","bundle","lot","set","tpb","trade"].filter(w=>!norm(q).split(" ").includes(w)).map(w=>" -"+w).join("")],
  ["Comicish","UK back issues","https://comicish.co.uk/search?type=product&q="],
  ["The Unreality Store","UK back issues","https://theunrealitystore.co.uk/search?type=product&q="],
  ["ComicRox","New comics and back issues","https://comicrox.co.uk/search?type=product&q="],
  ["Forbidden Planet","New comics and collections","https://forbiddenplanet.com/catalog/?q="],
  ["Amazon UK","Mostly collections and newer comics","https://www.amazon.co.uk/s?k=",q=>q+" comic"]
];
const findButton=()=>'<button class="btn find" data-find>Find it cheap</button>';
main.addEventListener("click",e=>{
  const b=e.target.closest("[data-find]"); if(b) openFind(shown.get(b.closest(".card").dataset.id));
});
function openFind(c){
  const q=`${c.vol.replace(/^the /i,"").replace(/["()]/g," ")} ${c.num}`.replace(/\s+/g," ").trim();
  $("#findTitle").textContent=`${c.vol} #${c.num}`;
  $("#findCheck").textContent=["Check before you buy:",when(c.date)&&`this issue is from ${when(c.date)}`,c.year&&`${when(c.date)?"in":"it's from"} the series that began in ${c.year}`].filter(Boolean).join(" ")+(when(c.date)||c.year?".":" make sure it's the right series and issue.");
  $("#shops").innerHTML=SHOPS.map(([name,what,url,make])=>`<li><a class="btn" href="${esc(url+encodeURIComponent(make?make(q):q))}" target="_blank" rel="noopener noreferrer">${name}</a><span>${what}</span></li>`).join("");
  $("#find").showModal();
}
$("#findClose").onclick=()=>$("#find").close();

/* ---------- ratings and notes ---------- */
let rating=null; // the comic being rated
main.addEventListener("click",e=>{
  const b=e.target.closest("[data-rate]"); if(b) openRate(shown.get(b.closest(".card").dataset.id));
});
function openRate(c){
  rating=c; const m=comics[rating.id], f=$("#rateForm");
  $("#rateTitle").textContent=`${rating.vol} #${rating.num}`; f.reset();
  if(m?.rating) f.elements.stars.value=m.rating; f.elements.note.value=m?.note||""; f.elements.share.checked=!!m?.share;
  $("#rateHint").hidden=!!m; $("#rateClear").hidden=!(m?.rating||m?.note); $("#shareRow").hidden=!account; $("#rate").showModal();
}
function saveRating(n,note,share){
  const c=rating, undo=snapshot(), isNew=!comics[c.id]; $("#rate").close();
  if(isNew){ if(!n&&!note) return; setMark(c,"read",true) } // rating a comic means you've read it
  Object.assign(comics[c.id],{rating:n,note,share:!!note&&share}); save();
  if(tab==="browse") refreshMarks(); else drawList();
  hooks.changed?.(); hooks.view?.paint();
  if(!$("#viewer").open) main.querySelector(`.card[data-id="${c.id}"] [data-rate]`)?.focus({preventScroll:true});
  if(storageOK) toast(!n&&!note?"Rating and note removed":isNew?"Saved, and marked as Read":"Saved",undo);
}
$("#rateForm").onsubmit=e=>{ e.preventDefault(); const f=e.target.elements; saveRating(+f.stars.value||0,f.note.value.trim(),f.share.checked) };
$("#rateClear").onclick=()=>saveRating(0,"",false);
$("#rateCancel").onclick=()=>$("#rate").close();

/* ---------- views ---------- */
let tab="browse", view=0, catalogue=null, catLoad=null, q="", pub="", sort="series";
function getCatalogue(){ return catLoad ||= shared.catalogue().then(c=>catalogue=c).catch(e=>{ catLoad=null; throw e }) }
const pubSelect=()=>`<select id="pub" aria-label="Publisher"><option value="">Marvel and DC</option><option value="marvel"${pub==="marvel"?" selected":""}>Marvel</option><option value="dc"${pub==="dc"?" selected":""}>DC</option></select>`;

function route(){
  const h=location.hash.slice(1)||"browse", my=++view; shown.clear(); hooks.changed=null; hooks.profile?.clearWall();
  const series=/^series\/([\w-]+)$/.exec(h);
  tab=["owned","want","read"].includes(h)?h:"browse";
  document.body.dataset.tab=tab;
  document.querySelectorAll(".tabs a").forEach(a=>a.dataset.tab===tab&&!/^(stats|shop|orders?$|order\/|friend|me$)/.test(h)?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
  document.querySelectorAll(".top a").forEach(a=>a.hash.slice(1)===h?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
  if(h==="stats") return statsPage();
  if(h==="shop") return shopPage();
  if(/^orders?($|\/)/.test(h)){ if(hooks.reading) hooks.reading(h,my); else main.innerHTML='<p class="note">Loading…</p>'; return }
  if(h==="friends"||h==="me"||h.startsWith("friend/")){ if(hooks.page?.(h,my)===false||!hooks.page) main.innerHTML='<p class="note">Loading…</p>'; return }
  if(tab!=="browse") return collection();
  series?seriesView(series[1],my):browse(my);
}
function failed(err,retry){
  const d=document.createElement("div"); d.className="empty"; d.innerHTML=`<p class="error">${esc(err.message)}</p><button class="btn main">Try again</button>`;
  d.querySelector("button").onclick=retry; return d;
}

async function browse(my){
  main.innerHTML=`<div class="row tools"><input type="search" id="q" aria-label="Search series" placeholder="Search series, e.g. Batman" value="${esc(q)}">${pubSelect()}</div><p class="note" id="status" role="status">Loading the full Marvel and DC series list. The first time can take a minute…</p><ul class="grid"></ul><div class="more"></div>`;
  let timer; $("#q").oninput=e=>{ q=e.target.value; clearTimeout(timer); timer=setTimeout(draw,250) };
  $("#pub").onchange=e=>{ pub=e.target.value; draw() };
  const status=$("#status"), grid=main.querySelector(".grid"), more=main.querySelector(".more"); let run=0;
  try{ await getCatalogue() }catch(err){ if(my===view){ status.remove(); more.before(failed(err,route)) } return }
  draw();

  function matches(){
    const n=bare(q), words=n.split(" ").filter(Boolean), first=new Map(FIRST.map((t,i)=>[bare(t),i]));
    for(const v of catalogue) v.key??=bare(v.name);
    // With no search, show one of each famous series before any others of the same name.
    const seen=new Set(), famous=v=>{ const i=first.get(v.key); if(i===undefined) return 999; if(seen.has(v.key)) return 500+i; seen.add(v.key); return i };
    return catalogue.filter(v=>(!pub||v.pub===pub)&&words.every(w=>v.key.includes(w)))
      .map(v=>[n?(v.key===n?0:v.key.startsWith(n)?1:2):famous(v),v])
      .sort((a,b)=>a[0]-b[0]||(a[1].key<b[1].key?-1:a[1].key>b[1].key?1:0)).map(x=>x[1]);
  }
  function draw(){
    if(!catalogue||my!==view) return; const mine=++run, list=matches(); let n=0;
    grid.innerHTML=""; status.className="note";
    status.textContent=list.length?`${list.length.toLocaleString()} series`:"No series match. Try fewer words or check the spelling.";
    page();
    async function page(){
      const part=list.slice(n,n+PAGE); n+=part.length;
      grid.insertAdjacentHTML("beforeend",part.map(v=>`<li class="card" data-v="${v.id}"><a class="cover ${v.pub}" href="#series/${v.id}" tabindex="-1" aria-hidden="true">${coverHTML(v.name,"",v.pub)}</a><h3><a href="#series/${v.id}">${esc(v.name)}</a></h3><p>${PUBS[v.pub].name}</p></li>`).join(""));
      more.innerHTML=n<list.length?'<button class="btn">Show more series</button>':"";
      if(more.firstChild) more.firstChild.onclick=page;
      if(!part.length) return;
      if(q){ await new Promise(r=>setTimeout(r,500)); if(mine!==run||my!==view) return } // wait for typing to settle
      let d; try{ d=await shared.details(part.map(v=>v.id)) }catch(err){ if(mine===run&&my===view){ status.className="error"; status.textContent=err.message } return }
      if(mine!==run||my!==view) return;
      for(const v of part){
        const x=d[v.id], li=grid.querySelector(`[data-v="${v.id}"]`); if(!x||!li) continue; Object.assign(v,{year:x.year,count:x.count});
        li.querySelector("p").textContent=[PUBS[v.pub].name,x.year,x.count?`${x.count} issue${x.count===1?"":"s"}`:""].filter(Boolean).join(", ");
        if(x.img) li.querySelector(".cover").innerHTML=coverHTML(v.name,"",v.pub,x.img);
      }
    }
  }
}

async function seriesView(id,my){
  scrollTo(0,0);
  main.innerHTML='<p><a href="#browse">Back to all series</a></p><p class="note" role="status">Loading…</p>';
  let vol; try{ vol=(await getCatalogue()).find(v=>v.id===id) }catch(err){ if(my===view){ main.lastChild.remove(); main.append(failed(err,route)) } return }
  if(my!==view) return;
  if(!vol){ main.lastChild.textContent="That series isn't in the Marvel or DC list."; return }
  if(!vol.year){ try{ vol.year=(await shared.details([vol.id]))[vol.id]?.year }catch{} if(my!==view) return }
  main.innerHTML=`<p><a href="#browse">Back to all series</a></p><div class="volhead"><div><h2>${esc(vol.name)}</h2><p>${[PUBS[vol.pub].name,vol.year].filter(Boolean).join(", ")}</p></div>
    <div class="row" id="bulk" hidden><span>Mark all shown:</span><button class="btn" data-b="owned">Own</button><button class="btn" data-b="want">Want</button><button class="btn" data-b="read">Read</button></div></div>
    <p class="note" role="status">Loading issues…</p><ul class="grid"></ul><div class="more"></div>`;
  const status=main.querySelector("[role=status]"), grid=main.querySelector(".grid"), more=main.querySelector(".more"); let n=0;
  $("#bulk").onclick=e=>{ const k=e.target.dataset?.b; if(!k) return; const undo=snapshot(); let changed=0;
    for(const c of shown.values()){ const m=comics[c.id]; if(m?.[k]||(k==="want"&&m?.owned)) continue; setMark(c,k,true); changed++ }
    save(); refreshMarks(); if(storageOK) toast(changed?`${changed} issue${changed===1?"":"s"} marked ${ {owned:"Own",want:"Want",read:"Read"}[k] }`:"Nothing to change",changed?undo:null) };
  load();
  async function load(){
    if(more.firstChild) more.firstChild.disabled=true;
    try{
      const r=await shared.issues(vol,n); if(my!==view) return; n+=r.items.length;
      grid.insertAdjacentHTML("beforeend",r.items.map(i=>issueCard({...i,vol:vol.name,volId:vol.id,year:vol.year||"",pub:vol.pub})).join(""));
      status.className="note"; status.textContent=r.total?(n<r.total?`Showing ${n} of ${r.total} issues`:`${r.total} issue${r.total===1?"":"s"}`):"Comic Vine has no issues listed for this series.";
      $("#bulk").hidden=!n; more.innerHTML=n<r.total&&r.items.length?'<button class="btn">Show more issues</button>':""; if(more.firstChild) more.firstChild.onclick=load;
    }catch(err){ if(my!==view) return; status.className="error"; status.textContent=err.message; more.innerHTML='<button class="btn">Try again</button>'; more.firstChild.onclick=load }
  }
}

let cq="", limit=100;
const EMPTY={owned:["No comics here yet","Find a series in Browse and press Own on each issue you have."],want:["Your want list is empty","Press Want on any issue you're hunting for. It leaves this list when you mark it as owned."],read:["No comics marked as read","Press Read on anything you've finished, whether you own it or not."]};
function collection(){
  limit=100; cq="";
  main.innerHTML=`${tab==="read"?'<p class="back"><a class="btn" href="#orders">Reading orders</a></p>':""}<div class="row tools"><input type="search" id="cq" aria-label="Search this list" placeholder="Search this list">${pubSelect()}<select id="sort" aria-label="Sort by"><option value="series">Series A to Z</option><option value="added">Newest added</option><option value="old">Oldest comic first</option><option value="top">Highest rated</option></select></div><p class="note" id="status" role="status"></p><div class="groups"></div><div class="more"></div>`;
  $("#sort").value=sort;
  $("#cq").oninput=e=>{ cq=e.target.value; drawList() }; $("#pub").onchange=e=>{ pub=e.target.value; drawList() }; $("#sort").onchange=e=>{ sort=e.target.value; drawList() };
  drawList();
}
const bySeries=(a,b)=>bare(a.vol).localeCompare(bare(b.vol))||a.year.localeCompare(b.year)||a.volId.localeCompare(b.volId)||a.num.localeCompare(b.num,undefined,{numeric:true});
const sortComics=(list,how)=>list.sort(how==="top"?(a,b)=>b.rating-a.rating||bySeries(a,b):how==="added"?(a,b)=>b.at-a.at||bySeries(a,b):how==="old"?(a,b)=>(a.date||"9").localeCompare(b.date||"9")||bySeries(a,b):bySeries);
// Groups follow the chosen sort: a series sits where its first comic falls.
function grouped(list){ const g=new Map(); for(const c of list){ const k=c.volId||c.vol; g.has(k)?g.get(k).push(c):g.set(k,[c]) } return g }
function groupsHTML(groups,left,extra){
  let html="";
  for(const g of groups.values()){
    if(left<=0) break; const c=g[0], year=g.find(x=>x.year)?.year, name=esc(c.vol);
    html+=`<section class="group"><header><h2>${c.volId?`<a href="#series/${esc(c.volId)}">${name}</a>`:name}</h2><p>${[c.pub?PUBS[c.pub].name:"",esc(year),`${g.length} comic${g.length===1?"":"s"}`].filter(Boolean).join(", ")}</p></header><ul class="grid">${g.slice(0,left).map(c=>issueCard(c,extra)).join("")}</ul></section>`;
    left-=g.length;
  }
  return html;
}
function statsHTML(list,middle="",extra){
  const rated=list.filter(c=>c.rating), best=sortComics(rated.filter(c=>c.rating>=4),"top").slice(0,6), own=list.filter(c=>c.owned), n=f=>list.filter(f).length, num=(v,t,c)=>`<li style="--c:${c}"><b>${v}</b><span>${t}</span></li>`;
  if(!list.length) return '<div class="empty"><h2>No stats yet</h2><p>They appear once there are comics marked as Own, Want or Read.</p></div>';
  const tally=f=>{ const m=new Map(); for(const c of own){ const k=f(c); if(k) m.set(k,(m.get(k)||0)+1) } return [...m] };
  const bars=(title,rows)=>{ const max=Math.max(...rows.map(r=>r[1])); return rows.length?`<section class="group"><header><h2>${title}</h2></header><ul class="bars">${rows.map(([k,v])=>`<li><span>${esc(k)}</span><i style="width:${v/max*100}%"></i><b>${v}</b></li>`).join("")}</ul></section>`:"" };
  return `<ul class="nums">${num(own.length,"owned","#9fd0ff")}${num(n(c=>c.want),"wanted","#ffb3b5")}${num(n(c=>c.read),"read","#ffd199")}${num(own.length?Math.round(own.filter(c=>c.read).length/own.length*100)+"%":"0%","of owned read","#ffec80")}${num(grouped(own).size,"series owned","#a9e3bf")}${rated.length?num((rated.reduce((t,c)=>t+c.rating,0)/rated.length).toFixed(1)+" ★","average rating","#ffd6f0"):""}</ul>${middle}`
    +(best.length?`<section class="group"><header><h2>Top rated</h2></header><ul class="grid">${best.map(c=>issueCard(c,x=>`<p class="why">${esc(x.vol)}</p>${extra?.(x)||""}`)).join("")}</ul></section>`:"")
    +bars("Owned by publisher",tally(c=>c.pub&&PUBS[c.pub].name).sort((a,b)=>b[1]-a[1]))
    +bars("Owned by decade",tally(c=>/^\d{4}/.test(c.date)?c.date.slice(0,3)+"0s":"").sort((a,b)=>a[0].localeCompare(b[0])))
    +bars("Biggest series",[...grouped(own).values()].sort((a,b)=>b.length-a.length).slice(0,8).map(g=>[g[0].vol+(g[0].year?` (${g[0].year})`:""),g.length]));
}
function statsPage(){ main.innerHTML=`<div class="volhead"><h2>Your stats</h2></div>${statsHTML(Object.values(comics),'<div id="recs"></div>')}`; const box=$("#recs"); if(box) hooks.recommend?.(box,view) }
/* ---------- shopping mode ---------- */
let shopQ="", got=new Map(); // comics ticked off this visit, kept on screen so a mistake is easy to fix
function shopPage(){
  got=new Map();
  main.innerHTML=`<div class="volhead"><h2>Shopping mode</h2></div><div class="row tools"><input type="search" id="sq" aria-label="Search your comics" placeholder="Do I have it? Try Batman" value="${esc(shopQ)}"></div><p class="note" id="status" role="status"></p><div id="shop"></div>`;
  $("#sq").oninput=e=>{ shopQ=e.target.value; drawShop() }; drawShop();
}
// #1, #2, #3, #7 becomes "#1 to #3, #7". Anything that isn't a plain number is listed as it is.
function shortRuns(list){
  const plain=n=>/^\d{1,6}$/.test(n), n=[...new Set(list.map(c=>c.num).filter(plain).map(Number))].sort((a,b)=>a-b), out=[];
  for(let i=0;i<n.length;i++){ const a=n[i]; while(n[i+1]===n[i]+1) i++; out.push(a===n[i]?"#"+a:n[i]===a+1?`#${a}, #${n[i]}`:`#${a} to #${n[i]}`) }
  return [...out,...new Set(list.map(c=>c.num).filter(x=>!plain(x)).map(x=>"#"+x))].join(", ");
}
function drawShop(){
  const box=$("#shop"); if(!box) return;
  const words=bare(shopQ).split(" ").filter(Boolean), hit=c=>words.every(w=>` ${norm(c.vol)} ${norm(c.num)} ${norm(c.title)}`.includes(" "+w)||norm(c.vol).includes(w));
  const buy=c=>c.want||got.has(c.id), all=Object.values(comics), left=all.filter(c=>c.want).length;
  const list=sortComics(all.filter(c=>words.length?hit(c):buy(c)),"series"), groups=grouped(list);
  $("#status").textContent=words.length?(list.length?"":"None of your comics match, so you don't have it on any list."):left?`${left} comic${left===1?"":"s"} to find${got.size?`, ${got.size} got so far`:""}`:got.size?"That's everything on your Want list. Nice one!":"";
  if(!list.length&&!words.length){ box.innerHTML='<div class="empty"><h2>Nothing to shop for</h2><p>Comics you mark as Want appear here. You can still search above to check what you own.</p></div>'; return }
  box.innerHTML=[...groups.values()].map(g=>{
    const c=g[0], year=g.find(x=>x.year)?.year, own=(words.length?g:all.filter(x=>x.volId===c.volId&&x.vol===c.vol)).filter(x=>x.owned&&!got.has(x.id)), want=g.filter(buy);
    return `<section class="shop"><h3>${esc(c.vol)}${year?` <span>(${esc(year)})</span>`:""}</h3>${own.length?`<p class="have"><b>You own</b> ${esc(shortRuns(own))}</p>`:words.length?'<p class="have"><b>You don\'t own any of these.</b></p>':""}
      ${want.length?`<ul>${want.map(x=>`<li class="${got.has(x.id)?"done":""}"><span><b>#${esc(x.num)}</b> ${when(x.date)}</span><button class="btn${got.has(x.id)?"":" main"}" data-got="${esc(x.id)}" aria-label="${got.has(x.id)?"Undo":"Got it"}: ${esc(x.vol)} #${esc(x.num)}">${got.has(x.id)?"Undo":"Got it"}</button></li>`).join("")}</ul>`:""}</section>`;
  }).join("");
}
main.addEventListener("click",e=>{
  const b=e.target.closest("[data-got]"); if(!b) return; const id=b.dataset.got, c=comics[id]; if(!c) return;
  if(got.has(id)){ got.delete(id); c.owned=false; c.want=true } else { pow(b,"owned"); got.set(id,1); setMark(c,"owned",true) }
  save(); drawShop(); main.querySelector(`[data-got="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
});

function drawList(){
  const all=Object.values(comics).filter(c=>c[tab]), box=main.querySelector(".groups"), more=main.querySelector(".more"), words=norm(cq).split(" ").filter(Boolean);
  main.querySelector(".tools").hidden=!all.length; shown.clear();
  if(!all.length){ $("#status").textContent=""; box.innerHTML=""; more.innerHTML=`<div class="empty" style="text-align:left"><h2>${EMPTY[tab][0]}</h2><p>${EMPTY[tab][1]}</p><a class="btn main" style="display:inline-block;text-decoration:none" href="#browse">Browse series</a></div>`; return }
  const list=sortComics(all.filter(c=>(!pub||c.pub===pub)&&words.every(w=>norm(`${c.vol} ${c.num} ${c.title}`).includes(w))),sort);
  const groups=grouped(list);
  const unread=list.filter(c=>!c.read).length;
  $("#status").textContent=!list.length?"Nothing in this list matches.":`${list.length} comic${list.length===1?"":"s"} in ${groups.size} series`+(tab==="owned"?(unread?`, ${unread} still to read`:", all read"):"");
  box.innerHTML=groupsHTML(groups,limit,tab==="want"?findButton:null);
  more.innerHTML=list.length>limit?'<button class="btn">Show more comics</button>':""; if(more.firstChild) more.firstChild.onclick=()=>{ limit+=100; drawList() };
}

/* ---------- settings ---------- */
$("#openSettings").onclick=()=>{ $("#savedWhere").textContent=account?"Your lists are saved to your account. You can also download a copy.":"Your lists are saved in this browser only. Download a backup to keep them safe or move them to another device."; $("#settings").showModal() };
$("#refresh").onclick=async()=>{ await cache.clear(); catalogue=catLoad=null; $("#settings").close(); route() };
$("#export").onclick=()=>{
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([JSON.stringify({app:"longbox",version:1,comics:Object.values(comics)},null,1)],{type:"application/json"}));
  a.download=`comics-backup-${new Date().toISOString().slice(0,10)}.json`; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
$("#importBtn").onclick=()=>$("#import").click();
$("#import").onchange=async e=>{
  const f=e.target.files[0]; e.target.value=""; if(!f) return; $("#settings").close(); const undo=snapshot();
  try{ const d=JSON.parse(await f.text()); if(d.app!=="longbox"||!Array.isArray(d.comics)) throw 0; const n=d.comics.filter(addClean).length; save(); route(); if(storageOK) toast(`${n} comic${n===1?"":"s"} restored`,undo) }
  catch{ toast("That file isn't a backup from this site. Nothing was changed.") }
};
// Keep two open windows of the site in step.
addEventListener("storage",e=>{ if(e.key===shelf()){ loadComics(); counts(); tab==="browse"?refreshMarks():drawList(); drawShop() } });
addEventListener("hashchange",route);
loadComics(); counts(); route();

/* ---------- home screen app ---------- */
const signal=()=>{ $("#offline").hidden=navigator.onLine }; addEventListener("online",signal); addEventListener("offline",signal); signal();
if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
let installer=null;
if(matchMedia("(display-mode: standalone)").matches||navigator.standalone){ $("#install").hidden=true; navigator.storage?.persist?.().catch(()=>{}) } // ask the phone not to clear our data
addEventListener("beforeinstallprompt",e=>{ e.preventDefault(); installer=e; $("#installBtn").hidden=false; $("#installHow").hidden=true });
$("#installBtn").onclick=async()=>{ if(!installer) return; installer.prompt(); const {outcome}=await installer.userChoice; installer=null; $("#installBtn").hidden=true; if(outcome==="accepted") $("#install").hidden=true; else $("#installHow").hidden=false };
