"use strict";
// Reading orders: ready-made ones, and ones people make themselves. Progress comes from the Read list.
(() => {
/* ---------- the ready-made orders ---------- */
const S = { // short name: Comic Vine series, title, first year, publisher
  av: [54428, "Avengers", 2013, "marvel"], nv: [55330, "New Avengers", 2013, "marvel"], inf: [66319, "Infinity", 2013, "marvel"], sw: [81833, "Secret Wars", 2015, "marvel"],
  dd: [2190, "Daredevil", 1964, "marvel"], web: [3519, "Web of Spider-Man", 1985, "marvel"], asm: [2127, "The Amazing Spider-Man", 1963, "marvel"], spec: [139754, "Peter Parker, the Spectacular Spider-Man", 1980, "marvel"],
  pun: [6586, "The Punisher", 2000, "marvel"], nxm: [9121, "New X-Men", 2001, "marvel"], cap: [11499, "Captain America", 2005, "marvel"], im: [18220, "Iron Man", 2005, "marvel"], im2: [53725, "Iron Man", 2013, "marvel"], hulk: [6558, "Incredible Hulk", 2000, "marvel"],
  cw: [18023, "Civil War", 2006, "marvel"], wk: [18125, "Winter Soldier: Winter Kills", 2007, "marvel"], wol: [10809, "Wolverine", 2003, "marvel"], ff: [6211, "Fantastic Four", 1998, "marvel"], sm: [49395, "Spider-Men", 2012, "marvel"], sm2: [102777, "Spider-Men II", 2017, "marvel"],
  hawk: [50941, "Hawkeye", 2012, "marvel"], anx: [53919, "All-New X-Men", 2013, "marvel"], thor: [53920, "Thor: God of Thunder", 2013, "marvel"], vis: [85793, "Vision", 2016, "marvel"], bp: [89350, "Black Panther", 2016, "marvel"],
  bat: [796, "Batman", 1940, "dc"], b11: [42721, "Batman", 2011, "dc"], lh: [6822, "Batman: The Long Halloween", 1996, "dc"], dv: [6312, "Batman: Dark Victory", 1999, "dc"], kj: [19967, "Batman: The Killing Joke", 1988, "dc"], mwl: [22099, "Batman: The Man Who Laughs", 2005, "dc"]
};
const TRO = "av:35 nv:24 av:36 nv:25 av:37 nv:26 av:38 nv:27 av:39 nv:28 av:40 nv:29 av:41 nv:30 av:42 nv:31-32 av:43 nv:33 av:44";
const GUIDES = [
  ["countdown", "Countdown to Secret Wars", "The short way in: the last stretch of Jonathan Hickman's Avengers, then Secret Wars itself.", [
    ["Time Runs Out", TRO, "tro"], ["Secret Wars", "sw:1-9", "sw", "The Premier Collection also has the Free Comic Book Day #0, an optional introduction."]]],
  ["hickman", "The full road to Secret Wars", "All of Jonathan Hickman's Avengers in story order. It's long, but it's the complete build-up.", [
    ["Everything dies", "nv:1-3 av:1-5 nv:4-6 av:6-13 nv:7 av:14-17"], ["Infinity", "inf:1 nv:8-9 av:18 inf:2 nv:10 av:19 inf:3 av:20 inf:4 av:21 nv:11 inf:5 av:22-23 inf:6 nv:12"], ["The worlds collide", "av:24 nv:13-15 av:25-28 nv:16-23 av:29-34"], ["Time Runs Out", TRO, "tro"], ["Secret Wars", "sw:1-9", "sw"]]],
  ["premier", "Marvel Premier Collection", "Every book in the line, from the oldest story to the newest. Each is a complete story, so you can also pick any one you like.", [
    ["Daredevil: Born Again", "dd:226-233", "ba"], ["Spider-Man: Kraven's Last Hunt", "web:31 asm:293 spec:131 web:32 asm:294 spec:132", "klh", "Due February 2027. The main story only; the book has a few extras."], ["Punisher: Welcome Back, Frank", "pun:1-12", "wbf"], ["X-Men: E Is for Extinction", "nxm:114-126", "eie", "Due April 2027."],
    ["Captain America: The Winter Soldier", "cap:1-9,11-14", "ws"], ["Iron Man: Extremis", "im:1-6 im2:1-5", "ext", "Due January 2027."], ["Planet Hulk", "hulk:92-105", "ph"], ["Civil War", "cw:1-7", "cw"], ["The Death of Captain America", "cap:22-24 wk:1 cap:25-30", "dca"], ["Wolverine: Old Man Logan", "wol:66-72", "oml", "Ends in a separate giant-size special, which is in the book."],
    ["Fantastic Four: Solve Everything", "ff:570-588", "se", "The book has selected parts of these issues."], ["Spider-Men: Worlds Collide", "sm:1-5 sm2:1-5", "wc"], ["Hawkeye: My Life as a Weapon", "hawk:1-11", "mlw"], ["All-New X-Men: Yesterday's X-Men", "anx:1-10", "yx"], ["Thor: Gorr the God Butcher", "thor:1-11", "ggb", "Due March 2027."],
    ["Avengers: Time Runs Out", TRO, "tro"], ["Secret Wars", "sw:1-9", "sw"], ["The Visions", "vis:1-12", "vis"], ["Black Panther: A Nation Under Our Feet", "bp:1-12", "nuf"]]],
  ["cap", "Captain America: Winter Soldier to Civil War", "Ed Brubaker's Captain America, with Civil War where it fits.", [["The Winter Soldier", "cap:1-9,11-14", "ws"], ["Civil War", "cw:1-7", "cw"], ["The Death of Captain America", "cap:22-24 wk:1 cap:25-30", "dca"]]],
  ["batman", "Batman: where to start", "The best-known modern stories, roughly in the order they happen.", [["Year One", "bat:404-407"], ["The Man Who Laughs", "mwl:1"], ["The Long Halloween", "lh:1-13"], ["Dark Victory", "dv:0-13"], ["The Killing Joke", "kj:1"], ["A Death in the Family", "bat:426-429"], ["Hush", "bat:608-619"], ["Under the Red Hood", "bat:635-641,645-650"]]],
  ["owls", "Batman by Snyder and Capullo", "A fresh start from 2011, so you don't need to know anything first.", [["The Court of Owls", "b11:1-11"], ["Death of the Family", "b11:13-17"], ["Zero Year", "b11:21-27,29-33"], ["Endgame", "b11:35-40"], ["Superheavy", "b11:41-50"], ["One last night", "b11:51"]]]
].map(([id, name, about, ch]) => ({ id, name, about, chapters: ch.map(([title, parts, book, note]) => ({ title, book, note, parts: parts.split(" ").map(p => { const [k, r] = p.split(":"), [v, n, y, pub] = S[k]; return { vol: String(v), range: r, name: n, year: String(y), pub }; }) })) }));
const isPremier = g => g.id === "premier", BOOKS = new Map(GUIDES.find(isPremier).chapters.map(c => [c.book, c.title]));

/* ---------- numbers and progress ---------- */
function numbers(range) { // "1-9, 11" becomes [1..9, 11]
  const out = []; for (const p of String(range).split(",")) { const m = /^\s*#?(\d{1,5})\s*(?:-|to)?\s*#?(\d{1,5})?\s*$/i.exec(p); if (!m) return null; const a = +m[1], b = m[2] === undefined ? a : +m[2]; if (b < a || b - a > 400) return null; for (let n = a; n <= b; n++) out.push(n); }
  return out.length && out.length <= 500 ? out : null;
}
const flat = ch => ch.parts.flatMap(p => (numbers(p.range) || []).map(n => ({ ...p, n })));
let readSet; const scan = () => { readSet = new Set(Object.values(comics).filter(c => c.read && /^\d+$/.test(c.num)).map(c => c.volId + "|" + +c.num)); };
const isRead = i => readSet.has(i.vol + "|" + i.n), tally = list => [list.filter(isRead).length, list.length];
const bar = ([a, b]) => `<div class="prog"><i style="width:${b ? a / b * 100 : 0}%"></i></div><p class="count">${a === b && b ? "All read!" : `${a} of ${b} read`}</p>`;
function summary(ch) { // the same series is named once, however often it alternates
  const m = new Map(); for (const p of ch.parts) { const k = p.vol; m.has(k) ? m.get(k).nums.push(...numbers(p.range) || []) : m.set(k, { p, nums: [...numbers(p.range) || []] }); }
  return [...m.values()].map(({ p, nums }) => `${esc(p.name)}${p.year ? ` (${esc(p.year)})` : ""} ${shortRuns(nums.map(n => ({ num: String(n) })))}`).join("<br>");
}

/* ---------- saved data: own orders and owned books ---------- */
const key = () => shelf() + "-reading"; let mine = null, mineKey = "", fetched = "";
function data() { if (mine && mineKey === key()) return mine; mineKey = key(); let d = null; try { d = JSON.parse(store.get(mineKey)); } catch {} mine = { at: +d?.at || 0, orders: Array.isArray(d?.orders) ? d.orders : [], books: Array.isArray(d?.books) ? d.books : [] }; return mine; }
async function keep() { const d = data(); d.at = Date.now(); store.set(key(), JSON.stringify(d)); await push(); }
async function push() { if (!account || !hooks.call) return; const d = data(), k = key(); try { await hooks.call("savereading", { reading: d }); if (k === key()) store.del(k + "-unsent"); } catch { store.set(k + "-unsent", "1"); } }
async function pullMine() { // newest copy wins
  if (!account || !hooks.call || fetched === key()) return false; const k = key();
  try { const { reading } = await hooks.call("reading"); if (k !== key()) return false; fetched = k; if (+reading?.at > data().at) { store.set(k, JSON.stringify(reading)); mine = null; return true; } if (data().at > (+reading?.at || 0)) push(); } catch {}
  return false;
}
const find = id => GUIDES.find(g => g.id === id) || data().orders.find(o => o.id === id);
const have = book => book && data().books.includes(book);

/* ---------- pages ---------- */
hooks.reading = (h, my) => {
  scan(); const m = /^order\/([\w-]+)(\/edit)?$/.exec(h);
  if (h === "orders") listPage(); else if (m?.[1] === "new") editPage(null, my); else if (m && find(m[1])) m[2] && !GUIDES.some(g => g.id === m[1]) ? editPage(find(m[1]), my) : orderPage(find(m[1]), my); else main.innerHTML = '<p class="back"><a class="btn" href="#orders">All reading orders</a></p><p class="note">That reading order isn\'t here. It may have been deleted.</p>';
  pullMine().then(changed => { if (changed && my === view && !$("#orderForm")) route(); });
};
const card = o => `<li><a href="#order/${esc(o.id)}"><h3>${esc(o.name)}</h3>${o.about ? `<p>${esc(o.about)}</p>` : ""}${bar(tally(o.chapters.flatMap(flat)))}</a></li>`;
function listPage() {
  const own = data().orders;
  main.innerHTML = `<div class="volhead"><h2>Reading orders</h2><a class="btn main" href="#order/new">Make your own</a></div><p class="note">Follow a story across different series. Your progress comes from the comics you mark as Read.</p>
    ${own.length ? `<section class="group"><header><h2>Yours</h2></header><ul class="orders">${own.map(card).join("")}</ul></section>` : ""}<section class="group"><header><h2>Ready-made</h2></header><ul class="orders">${GUIDES.map(card).join("")}</ul></section>`;
}
async function issuesFor(list) { // the real issues, in this order
  const by = new Map(); for (const i of list) by.has(i.vol) ? by.get(i.vol).push(i.n) : by.set(i.vol, [i.n]);
  const d = await shared.details([...by.keys()]), got = new Map();
  for (const [vol, n] of by) for (const q of await hooks.findIssues(vol, [...new Set(n)], d[vol]?.count || 9999)) got.set(vol + "|" + +q.num, q);
  return list.map(i => { const q = got.get(i.vol + "|" + i.n); return q && { ...q, vol: i.name, volId: i.vol, year: i.year, pub: i.pub }; }).filter(Boolean);
}
const withName = c => issueCard(c, x => `<p class="why">${esc(x.vol)}</p>`);
function orderPage(o, my) {
  const own = !GUIDES.includes(o), alive = () => my === view; let opened = null;
  main.innerHTML = `<p class="back"><a class="btn" href="#orders">All reading orders</a></p><div class="volhead"><h2>${esc(o.name)}</h2>${own ? `<div class="row"><a class="btn" href="#order/${esc(o.id)}/edit">Edit</a><button class="btn" id="orderGone">Delete</button></div>` : ""}</div>${o.about ? `<p class="note">${esc(o.about)}</p>` : ""}<div id="orderProg"></div><div id="next"></div><ol class="steps">${o.chapters.map((c, i) => `<li data-step="${i}"><div class="step"><div><h3>${esc(c.title)}</h3><p>${summary(c)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ""}<div class="stepProg"></div></div><div class="stepBtns">${c.book ? `<button class="btn" data-book="${c.book}"></button>` : ""}<button class="btn" data-open aria-expanded="false">Show issues</button></div></div><div class="inside" hidden></div></li>`).join("")}</ol>`;
  let nextId = "";
  const paintAll = () => {
    scan(); const all = o.chapters.flatMap(flat); $("#orderProg").innerHTML = bar(tally(all));
    main.querySelectorAll("[data-step]").forEach(li => { const c = o.chapters[li.dataset.step], t = tally(flat(c)); li.classList.toggle("done", t[0] === t[1]); li.querySelector(".stepProg").innerHTML = bar(t);
      const b = li.querySelector("[data-book]"); if (b) { b.textContent = have(c.book) ? "✓ I have the book" : "I have the book"; b.setAttribute("aria-pressed", have(c.book)); } });
    const n = all.find(i => !isRead(i)), box = $("#next"); if (!n) { box.innerHTML = all.length ? '<div class="empty"><h2>The end!</h2><p>You\'ve read everything in this order.</p></div>' : ""; nextId = ""; return; }
    const id = n.vol + "|" + n.n; if (id === nextId) return; nextId = id; const ch = o.chapters.find(c => flat(c).some(i => i.vol === n.vol && i.n === n.n));
    box.innerHTML = `<section class="nextup"><div class="cover ${n.pub}">${coverHTML(n.name, String(n.n), n.pub)}</div><div><p class="kick">${tally(all)[0] ? "Next up" : "Start here"}</p><h3>${esc(n.name)} #${n.n}</h3><p>${esc(ch.title)}${ch.book && have(ch.book) ? ". It's in your Premier Collection book." : ""}</p><button class="btn main" id="readIt" disabled>I've read it</button></div></section>`;
    issuesFor([n]).then(([q]) => { if (!alive() || nextId !== id) return; const b = $("#readIt"); if (!q) { b.textContent = "Not on Comic Vine"; return; } box.querySelector(".cover").innerHTML = coverHTML(q.vol, q.num, q.pub, q.img); b.disabled = false; b.onclick = () => { pow(b, "read"); setMark(q, "read", true); save(); refreshMarks(); paintAll(); }; }).catch(e => { if (alive() && nextId === id) $("#readIt").textContent = "Needs internet"; });
  };
  paintAll(); hooks.changed = () => { if (alive()) paintAll(); };
  const list = main.querySelector(".steps");
  list.onclick = async e => {
    const li = e.target.closest("[data-step]"); if (!li) return; const c = o.chapters[li.dataset.step], inside = li.querySelector(".inside"), b = e.target.closest("[data-open]"), bk = e.target.closest("[data-book]"), every = e.target.closest("[data-every]");
    if (bk) { const d = data(); d.books = have(c.book) ? d.books.filter(x => x !== c.book) : [...d.books, c.book]; keep(); nextId = ""; paintAll(); return; }
    if (every) { const undo = snapshot(); let n = 0; for (const q of li.issues) if (!comics[q.id]?.read) { setMark(q, "read", true); n++; } save(); refreshMarks(); paintAll(); toast(n ? `${n} issue${n === 1 ? "" : "s"} marked Read` : "They're all read already", n ? () => { undo(); if (alive()) paintAll(); } : null); return; }
    if (e.target.closest("[data-m]")) { setTimeout(() => alive() && paintAll(), 0); return; }
    if (!b) return;
    if (!inside.hidden) { inside.hidden = true; b.textContent = "Show issues"; b.setAttribute("aria-expanded", "false"); return; }
    b.disabled = true; b.textContent = "Loading…";
    try { li.issues ||= await issuesFor(flat(c)); if (!alive()) return; inside.innerHTML = `<div class="row tools"><button class="btn" data-every>Mark all as Read</button></div><ul class="grid">${li.issues.map(withName).join("")}</ul>${li.issues.length < flat(c).length ? '<p class="note">Some issues aren\'t on Comic Vine under these numbers.</p>' : ""}`; inside.hidden = false; b.textContent = "Hide issues"; b.setAttribute("aria-expanded", "true"); }
    catch (x) { if (alive()) { b.textContent = "Show issues"; toast(x.message); } }
    b.disabled = false;
  };
  if (own) $("#orderGone").onclick = () => { const d = data(), was = [...d.orders]; d.orders = d.orders.filter(x => x.id !== o.id); keep(); location.hash = "orders"; toast(`${o.name} deleted`, () => { data().orders = was; keep(); if (location.hash === "#orders") route(); }); };
}

/* ---------- making your own ---------- */
function editPage(o, my) {
  const steps = o ? structuredClone(o.chapters) : []; let picked = null, timer, run = 0;
  main.innerHTML = `<p class="back"><a class="btn" href="#orders">All reading orders</a></p><div class="volhead"><h2>${o ? "Edit reading order" : "Make a reading order"}</h2></div><form id="orderForm" class="maker"><label>Name<input type="text" name="name" maxlength="80" required value="${esc(o?.name || "")}" placeholder="My Spider-Man marathon"></label>
    <fieldset><legend>Add comics</legend><label>Series<input type="search" name="series" autocomplete="off" placeholder="Search, e.g. Daredevil"></label><ul class="picks" id="found"></ul><div id="chosen" hidden><p></p><label>Issues<input type="text" name="range" autocomplete="off" placeholder="1-6 or 1-3, 5, 8"></label><button type="button" class="btn" id="addStep">Add to the list</button></div></fieldset>
    <p class="error" role="alert"></p><h3 id="orderHead">Your order</h3><ol class="picks" id="steps"></ol><div class="row"><button class="btn main">Save</button><a class="btn" href="#${o ? "order/" + esc(o.id) : "orders"}">Cancel</a></div></form>`;
  const f = $("#orderForm"), err = f.querySelector(".error"), found = $("#found"), chosen = $("#chosen");
  const draw = () => { $("#steps").innerHTML = steps.map((s, i) => `<li><span><b>${i + 1}.</b> ${summary(s)}</span><span class="row"><button type="button" class="btn" data-up="${i}" ${i ? "" : "disabled"} aria-label="Move step ${i + 1} up">↑</button><button type="button" class="btn" data-down="${i}" ${i < steps.length - 1 ? "" : "disabled"} aria-label="Move step ${i + 1} down">↓</button><button type="button" class="btn" data-cut="${i}" aria-label="Remove step ${i + 1}">Remove</button></span></li>`).join("") || "<li>Nothing added yet.</li>"; };
  draw();
  f.elements.series.oninput = e => { clearTimeout(timer); const mineRun = ++run, w = bare(e.target.value); chosen.hidden = true; picked = null; if (w.length < 2) { found.innerHTML = ""; return; } timer = setTimeout(async () => {
    try { const all = await getCatalogue(); if (my !== view || mineRun !== run) return; const words = w.split(" "), hits = all.filter(v => words.every(x => (v.key ??= bare(v.name)).includes(x))).sort((a, b) => (a.key === w ? 0 : a.key.startsWith(w) ? 1 : 2) - (b.key === w ? 0 : b.key.startsWith(w) ? 1 : 2) || a.key.length - b.key.length).slice(0, 12);
      const d = hits.length ? await shared.details(hits.map(v => v.id)) : {}; if (my !== view || mineRun !== run) return;
      found.innerHTML = hits.map(v => `<li><span>${esc(v.name)}${d[v.id]?.year ? ` (${esc(d[v.id].year)})` : ""}, ${PUBS[v.pub].name}${d[v.id]?.count ? `, ${d[v.id].count} issue${d[v.id].count === 1 ? "" : "s"}` : ""}</span><button type="button" class="btn" data-pick="${esc(v.id)}">Choose</button></li>`).join("") || "<li>No series match.</li>";
      found.onclick = q => { const id = q.target.dataset?.pick, v = hits.find(x => x.id === id); if (!v) return; picked = { vol: v.id, name: v.name, year: String(d[id]?.year || ""), pub: v.pub }; found.innerHTML = ""; chosen.hidden = false; chosen.querySelector("p").textContent = `${v.name}${picked.year ? ` (${picked.year})` : ""}`; f.elements.range.value = d[id]?.count === 1 ? "1" : ""; f.elements.range.focus(); };
    } catch (x) { if (my === view) err.textContent = x.message; } }, 350); };
  const add = () => { const r = f.elements.range.value.trim(); if (!picked) return false; if (!numbers(r)) { err.textContent = "Type issue numbers like 1-6, or 1-3, 5, 8."; return false; } if (steps.length >= 60) { err.textContent = "That's the most steps one order can have."; return false; } err.textContent = ""; steps.push({ title: picked.name.slice(0, 120), parts: [{ ...picked, range: r }] }); picked = null; chosen.hidden = true; f.elements.series.value = ""; draw(); f.elements.series.focus(); return true; };
  $("#addStep").onclick = add; f.elements.range.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } }; f.elements.series.onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  $("#steps").onclick = e => { const d = e.target.dataset || {}; const swap = (a, b) => { [steps[a], steps[b]] = [steps[b], steps[a]]; }; if (d.up) swap(+d.up, d.up - 1); else if (d.down) swap(+d.down, +d.down + 1); else if (d.cut) steps.splice(+d.cut, 1); else return; draw(); };
  f.onsubmit = e => { e.preventDefault(); if (picked && f.elements.range.value.trim() && !add()) return; const name = f.elements.name.value.trim(); if (!name || !steps.length) { err.textContent = name ? "Add at least one comic first." : "Give it a name."; return; }
    const d = data(); if (!o && d.orders.length >= 20) { err.textContent = "You've reached the limit of 20 orders."; return; } const now = { id: o?.id || "my-" + Date.now().toString(36), name, about: "", chapters: steps }; d.orders = o ? d.orders.map(x => x.id === o.id ? now : x) : [...d.orders, now]; keep(); location.hash = "order/" + now.id; toast("Saved"); };
}
if (/^#orders?($|\/)/.test(location.hash)) route();
})();
