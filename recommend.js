"use strict";
// Recommendations on the Stats page. Loaded by index.html, whose variables and helpers it shares.
(() => {
const DAYS30 = 30 * DAY, plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
async function saved(key, params) { let r = await cache.get(key, DAYS30); if (!r) { r = await ask(params); cache.set(key, r); } return r; }
const profile = id => saved("prof-" + id, { get: "profile", series: id });
const worksOf = id => saved("pers-" + id, { get: "person", person: id });
const skipKey = () => shelf() + "-skip";
const skipped = () => { try { return new Set(JSON.parse(store.get(skipKey())) || []); } catch { return new Set(); } };
const whole = c => /^\d{1,5}$/.test(c.num) ? +c.num : null;
const mine = () => { const g = new Map(); for (const c of Object.values(comics)) if (/^\d+$/.test(c.volId)) g.has(c.volId) ? g.get(c.volId).push(c) : g.set(c.volId, [c]); return g; };

/* ---------- finish your runs ---------- */
function ranges(n) { const out = []; for (let i = 0; i < n.length; i++) { const a = n[i]; while (n[i + 1] === n[i] + 1) i++; out.push(a === n[i] ? "#" + a : `#${a} to #${n[i]}`); } return out.length > 6 ? out.slice(0, 5).join(", ") + ` and ${out.length - 5} more gaps` : out.join(", "); }
async function runs(groups) {
  const list = [];
  for (const [id, g] of groups) {
    const have = new Set(g.map(whole).filter(n => n !== null)), own = g.filter(c => c.owned).map(whole).filter(n => n > 0);
    if (own.length < 2) continue; // one stray issue isn't a run
    const lo = Math.min(...own), hi = Math.max(...own), gaps = []; for (let n = lo; n < hi; n++) if (!have.has(n)) gaps.push(n);
    if (gaps.length <= own.length * 3) list.push({ id, c: g[0], own: own.length, hi, gaps, have }); // skip series that are mostly gap
  }
  list.sort((a, b) => (a.gaps.length ? a.gaps.length / a.own : 9) - (b.gaps.length ? b.gaps.length / b.own : 9) || b.own - a.own);
  const top = list.slice(0, 40); if (!top.length) return [];
  const d = await shared.details(top.map(x => x.id));
  return top.map(x => ({ ...x, info: d[x.id] || {}, want: x.gaps.length ? x.gaps.slice(0, 60) : x.hi < (d[x.id]?.count || 0) && !x.have.has(x.hi + 1) ? [x.hi + 1] : [] })).filter(x => x.want.length).slice(0, 8);
}
// Issues come in pages of 100 by date, so look where each number should be, then either side.
async function findIssues(id, numbers, total) {
  const left = new Set(numbers), found = [], tried = new Set(), pages = [];
  for (const n of numbers) { const p = Math.floor((n - 1) / 100); for (const q of [p, p + 1, p - 1]) pages.push([Math.abs(q - p), q]); }
  for (let p = 0; p * 100 < Math.min(total || 0, 1000); p++) pages.push([9, p]); // some series don't start at #1
  pages.sort((a, b) => a[0] - b[0]);
  for (const [, p] of pages) {
    if (!left.size || tried.size >= 5) break; if (p < 0 || tried.has(p) || p * 100 >= Math.max(total || 0, 1)) continue; tried.add(p);
    for (const i of (await shared.issues({ id }, p * 100)).items) { const n = whole(i); if (left.delete(n)) found.push(i); }
  }
  return found.sort((a, b) => a.num - b.num);
}

hooks.findIssues = findIssues;

/* ---------- because you own ---------- */
// Collected editions repeat comics that belong to another series.
const REPRINT = /\b(masterworks|epic collection|omnibus|essential|archives?|showcase presents|chronicles|complete collection|ultimate collection|compendium|treasury|facsimile|digest|the best of|greatest|reprint|deluxe|absolute|by .+ collection|tpb|hc|poster|handbook|sketchbook|true believers|gallery edition|artist s edition|milestone edition|modern era)\b/;
// How much a comic says about your taste: unrated counts as one, five stars as double, one star as nothing.
const LIKED = [1, 0, .3, 1, 1.5, 2];
async function picks(groups) {
  const likes = [...groups].map(([id, g]) => ({ id, c: g[0], n: g.reduce((t, c) => t + (c.owned || c.read ? LIKED[c.rating || 0] : 0), 0) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 4);
  if (!likes.length) return [];
  const got = (await Promise.allSettled(likes.map(x => profile(x.id)))), ok = got.map((r, i) => r.status === "fulfilled" && { ...likes[i], p: r.value }).filter(Boolean);
  if (!ok.length) throw got[0].reason;
  const chars = new Map(), staff = new Map();
  const add = (m, key, name, w, from) => { const o = m.get(key) || { name, w: 0, best: 0 }; o.w += w; if (w > o.best) { o.best = w; o.from = from; } m.set(key, o); };
  for (const x of ok) for (const [list, m] of [[x.p.characters, chars], [x.p.people, staff]]) { const most = list[0]?.[2] || 1; for (const [id, name, n] of list) add(m, id, name, Math.sqrt(x.n) * n / most, x.c.vol); }
  const rank = m => { const a = [...m].map(([id, o]) => ({ id, ...o })).sort((a, b) => b.w - a.w), t = a[0]?.w || 1; a.forEach(o => o.w /= t); return a; };
  const heroes = rank(chars).slice(0, 8).map(h => ({ ...h, key: " " + bare(h.name) + " " })).filter(h => h.key.length > 5), team = rank(staff).slice(0, 4);
  const works = (await Promise.allSettled(team.map(t => worksOf(t.id)))).map(r => new Set(r.status === "fulfilled" ? r.value.map(String) : []));
  // Someone credited on hundreds of series says less about your taste than someone credited on twenty.
  team.forEach((t, i) => t.w /= Math.max(1, Math.log2(works[i].size || 1) / 4));
  const skip = skipped(), famous = new Set(FIRST.map(bare)), pool = [];
  for (const v of await getCatalogue()) {
    if (groups.has(v.id) || skip.has(v.id)) continue; const key = v.key ??= bare(v.name), padded = " " + key + " ";
    if (REPRINT.test(key)) continue; const hero = heroes.find(h => padded.includes(h.key)), by = team.filter((t, i) => works[i].has(v.id)); if (!hero && !by.length) continue;
    pool.push({ v, hero, by, s: (hero ? hero.w : 0) + by.reduce((n, t) => n + t.w * .45, 0) + (famous.has(key) ? .35 : 0) - Math.min(key.length, 60) / 200 });
  }
  pool.sort((a, b) => b.s - a.s);
  // Take the best of each hero and creator, so one of them can't fill the whole list.
  const seen = {}, short = pool.filter(x => { const k = x.hero?.id ? "h" + x.hero.id : "p" + x.by[0].id; return (seen[k] = (seen[k] || 0) + 1) <= 20; }).slice(0, 80), d = {};
  for (let i = 0; i < short.length; i += 40) Object.assign(d, await shared.details(short.slice(i, i + 40).map(x => x.v.id)));
  const used = {}, out = [];
  for (const x of short.filter(x => (d[x.v.id]?.count || 0) >= 4).map(x => ({ ...x, info: d[x.v.id], s: x.s + Math.log2(Math.min(d[x.v.id].count, 256)) * .12 })).sort((a, b) => b.s - a.s)) {
    const k = x.hero?.id ? "h" + x.hero.id : "p" + x.by[0].id; if ((used[k] = (used[k] || 0) + 1) > 3) continue; out.push(x); if (out.length === 12) break;
  }
  return out;
}
const because = x => [x.hero && (bare(x.hero.from).includes(bare(x.hero.name)) ? `More ${x.hero.name}, like your ${x.hero.from} comics.` : `${x.hero.name} is a regular in ${x.hero.from}, which you have.`), !x.hero && x.by.length && `${x.by.slice(0, 2).map(t => t.name).join(" and ")} also worked on ${x.by[0].from}.`].filter(Boolean).join(" ");

/* ---------- your friends own ---------- */
async function fromFriends(groups) {
  const all = await hooks.friendShelves?.(); if (!all?.length) return null;
  const skip = skipped(), m = new Map();
  for (const f of all) for (const c of Object.values(f.comics)) {
    if (!c.owned || !/^\d+$/.test(c.volId) || groups.has(c.volId) || skip.has(c.volId)) continue;
    const o = m.get(c.volId) || { v: { id: c.volId, name: c.vol, pub: c.pub || "dc" }, who: new Set(), n: 0 }; o.who.add(f.name); o.n++; m.set(c.volId, o);
  }
  const top = [...m.values()].sort((a, b) => b.who.size - a.who.size || b.n - a.n).slice(0, 12); if (!top.length) return [];
  const d = await shared.details(top.map(x => x.v.id)); return top.map(x => ({ ...x, info: d[x.v.id] || {} }));
}
const whoOwns = x => { const w = [...x.who]; return `${w.length > 3 ? `${w.slice(0, 2).join(", ")} and ${w.length - 2} more` : w.join(" and ")} ${w.length === 1 ? "owns" : "own"} ${w.length === 1 ? plural(x.n, "issue") : "this"}.`; };

/* ---------- drawing ---------- */
const seriesCard = (x, why) => { const { v, info } = x; return `<li class="card" data-v="${esc(v.id)}"><a class="cover ${v.pub}" href="#series/${esc(v.id)}" tabindex="-1" aria-hidden="true">${coverHTML(v.name, "", v.pub, safeUrl(info.img))}</a><h3><a href="#series/${esc(v.id)}">${esc(v.name)}</a></h3>
  <p>${[PUBS[v.pub]?.name, esc(info.year), info.count ? plural(info.count, "issue") : ""].filter(Boolean).join(", ")}</p><p class="why">${esc(why)}</p><div class="marks two"><button data-r="want" aria-label="Want issue 1 of ${esc(v.name)}">Want #1</button><button data-r="skip" aria-label="Not for me: ${esc(v.name)}">Not for me</button></div></li>`; };
const section = (title, inner) => `<section class="group"><header><h2>${title}</h2></header>${inner}</section>`;

hooks.recommend = async (box, my) => {
  const alive = () => my === view && box.isConnected, groups = mine(), has = Object.values(comics).filter(c => c.owned || c.read).length;
  if (!groups.size) return;
  const parts = [["Finish your runs", runs], ["You might like", picks], ["Your friends own", fromFriends]].map(([title, find], i) => { const el = document.createElement("div"); box.append(el); if (i < 2) el.innerHTML = section(title, '<p class="note" role="status">Looking…</p>'); return { title, find, el }; });
  const lists = {};
  await Promise.all(parts.map(async ({ title, find, el }, i) => {
    let r; try { r = await find(groups); } catch (e) { if (alive()) el.innerHTML = i < 2 || people_() ? section(title, `<p class="error">${esc(e.message)}</p>`) : ""; return; }
    if (!alive()) return; if (!r?.length) { el.innerHTML = i === 1 && has ? section(title, '<p class="note">No suggestions yet. Add a few more comics and check back.</p>') : ""; return; }
    if (i === 0) {
      el.innerHTML = section(title, `<ul class="people runs">${r.map((x, n) => `<li><span><b><a href="#series/${x.id}">${esc(x.c.vol)}</a></b>${x.info.year ? ` (${esc(x.info.year)})` : ""}<br>${x.gaps.length ? `You're missing ${ranges(x.gaps)}` : `Next up: #${x.want[0]}`}</span><button class="btn" data-run="${n}" aria-expanded="false">Show ${x.want.length === 1 ? "it" : "them"}</button><ul class="grid" hidden></ul></li>`).join("")}</ul>`);
      el.onclick = async e => { const b = e.target.closest("[data-run]"); if (!b) return; const x = r[b.dataset.run], ul = b.nextElementSibling, open = ul.hidden, word = x.want.length === 1 ? "it" : "them";
        if (!open) { ul.hidden = true; b.textContent = "Show " + word; b.setAttribute("aria-expanded", "false"); return; }
        b.disabled = true; b.textContent = "Looking…";
        try { const f = await findIssues(x.id, x.want, x.info.count); if (!alive()) return; ul.innerHTML = f.map(q => issueCard({ ...q, vol: x.c.vol, volId: x.id, year: x.info.year || "", pub: x.c.pub })).join("") || '<li class="note">Comic Vine doesn\'t list these by number. Open the series to look for them.</li>'; ul.hidden = false; b.textContent = "Hide " + word; b.setAttribute("aria-expanded", "true"); }
        catch (x2) { b.textContent = "Show " + word; toast(x2.message); }
        b.disabled = false; };
      return;
    }
    let from = r; const draw = () => { el.innerHTML = from.length ? section(title, `${i === 1 && has < 10 ? '<p class="note">These get better once you\'ve added 10 or more comics.</p>' : ""}<ul class="grid">${from.slice(0, 6).map(x => seriesCard(x, i === 1 ? because(x) : whoOwns(x))).join("")}</ul>`) : ""; };
    lists[i] = { drop(id) { from = from.filter(x => x.v.id !== id); draw(); } }; draw();
    el.onclick = async e => {
      const b = e.target.closest("[data-r]"); if (!b) return; const id = b.closest("[data-v]").dataset.v, x = from.find(q => q.v.id === id);
      if (b.dataset.r === "skip") { const s = skipped(); s.add(id); store.set(skipKey(), JSON.stringify([...s])); Object.values(lists).forEach(l => l.drop(id)); toast(`${x.v.name} won't be suggested again`, () => { const s = skipped(); s.delete(id); store.set(skipKey(), JSON.stringify([...s])); if (onStats()) route(); }); return; }
      b.disabled = true; b.textContent = "Adding…";
      try { const { items } = await shared.issues({ id }, 0), first = items.find(q => q.num === "1") || items[0]; if (!first) throw new Error("Comic Vine has no issues listed for this series."); if (!alive()) return;
        const undo = snapshot(); pow(b, "want"); setMark({ ...first, vol: x.v.name, volId: id, year: x.info.year || "", pub: x.v.pub }, "want", true); save();
        Object.values(lists).forEach(l => l.drop(id)); toast(`${x.v.name} #${first.num} added to Want`, () => { undo(); if (onStats()) route(); }); }
      catch (q) { b.disabled = false; b.textContent = "Want #1"; toast(q.message); }
    };
  }));
};
const people_ = () => !!account, onStats = () => location.hash === "#stats";
if (onStats()) route();
})();
