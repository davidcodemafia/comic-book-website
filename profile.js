"use strict";
// Profile pages: photo, favourites, badges and the wall of covers. Used by accounts.js.
hooks.profile = (() => {
const MAX_FAVS = 5, clip = (s, n) => String(s ?? "").slice(0, n);
const okPhoto = p => /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p || "") ? p : "";
const clean = p => ({ photo: okPhoto(p?.photo), hero: clip(p?.hero, 40), villain: clip(p?.villain, 40), favs: Array.isArray(p?.favs) ? p.favs.map(String).slice(0, MAX_FAVS) : [] });

/* ---------- badges, worked out from the lists ---------- */
function badges(list) {
  const own = list.filter(c => c.owned), read = list.filter(c => c.read).length, year = c => +(/^\d{4}/.exec(c.date)?.[0] || 0);
  const pub = p => own.filter(c => c.pub === p).length, series = [...grouped([...own]).values()];
  const inARow = Math.max(0, ...series.map(g => { const n = [...new Set(g.map(c => /^\d+$/.test(c.num) ? +c.num : -9))].filter(x => x >= 0).sort((a, b) => a - b); let best = 0, run = 0; n.forEach((x, i) => { run = i && x === n[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }); return best; }));
  return [
    ["First find", "1st", "Own a comic", own.length, 1, "b"], ["Box filler", "10", "Own 10 comics", own.length, 10, "b"], ["Shelf buster", "50", "Own 50 comics", own.length, 50, "b"], ["Vault keeper", "100", "Own 100 comics", own.length, 100, "b"], ["Living legend", "500", "Own 500 comics", own.length, 500, "b"],
    ["Page turner", "10", "Read 10 comics", read, 10, "o"], ["Bookworm", "50", "Read 50 comics", read, 50, "o"], ["Speed reader", "100", "Read 100 comics", read, 100, "o"],
    ["The critic", "★", "Rate 10 comics", list.filter(c => c.rating).length, 10, "r"], ["Both worlds", "VS", "Own 5 Marvel and 5 DC comics", Math.min(pub("marvel"), pub("dc")), 5, "r"],
    ["On a run", "Run", "Own 10 issues in a row", inARow, 10, "g"], ["Superfan", "25", "Own 25 issues of one series", Math.max(0, ...series.map(g => g.length)), 25, "g"], ["Number ones", "#1", "Own five #1 issues", own.filter(c => c.num === "1").length, 5, "g"],
    ["Time traveller", "5", "Own comics from 5 decades", new Set(own.map(year).filter(Boolean).map(y => Math.floor(y / 10))).size, 5, "y"], ["Silver Age", "60s", "Own a comic from 1956 to 1969", own.filter(c => year(c) >= 1956 && year(c) <= 1969).length, 1, "y"], ["Golden Age", "40s", "Own a comic from before 1956", own.filter(c => year(c) && year(c) < 1956).length, 1, "y"]
  ].map(([name, mark, how, have, need, colour]) => ({ name, mark, how, have, need, colour, won: have >= need }));
}
function badgesHTML(list, mine) {
  const all = badges(list), won = all.filter(b => b.won), next = mine ? all.filter(b => !b.won).sort((a, b) => b.have / b.need - a.have / a.need) : [];
  const one = b => `<li class="${b.won ? "won " + b.colour : "locked"}"><span class="burst" aria-hidden="true"><b>${b.mark}</b></span><strong>${b.name}</strong><small>${b.how}${b.won ? "" : ` (${b.have} of ${b.need})`}</small></li>`;
  return `<section class="group"><header><h2>Badges</h2><p>${won.length} of ${all.length}</p></header>${won.length ? `<ul class="badges">${won.map(one).join("")}</ul>` : `<p class="note">No badges yet.</p>`}${next.length ? `<details><summary>Badges still to earn</summary><ul class="badges">${next.map(one).join("")}</ul></details>` : ""}</section>`;
}

/* ---------- the top of the page ---------- */
const face = (name, photo) => `<div class="face">${photo ? `<img src="${photo}" alt="${esc(name)}'s picture">` : `<b aria-hidden="true">${esc(name[0].toUpperCase())}</b>`}</div>`;
function topHTML(name, p, list, since, mine) {
  const n = f => list.filter(f).length, favs = p.favs.map(id => list.find(c => c.id === id)).filter(Boolean), when_ = since ? new Date(since).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "";
  return `<section class="hero">${face(name, p.photo)}<div class="who"><h2>${esc(name)}</h2><p>${n(c => c.owned)} owned, ${n(c => c.read)} read${when_ ? `. Collecting here since ${when_}` : ""}</p>${p.hero || p.villain ? `<p>${[p.hero && `<b>Favourite hero:</b> ${esc(p.hero)}`, p.villain && `<b>Favourite villain:</b> ${esc(p.villain)}`].filter(Boolean).join("<br>")}</p>` : ""}${mine ? '<button class="btn main" id="editProfile">Edit profile</button>' : ""}</div></section>
    ${favs.length ? `<section class="group sheet"><header><h2>Favourites</h2></header><ul class="favs">${favs.map(c => `<li>${(shown.set(c.id, c), "")}<button class="cover ${c.pub}" data-view="${esc(c.id)}" aria-label="Look at ${esc(c.vol)} #${esc(c.num)} in 3D">${coverHTML(c.vol, c.num, c.pub, c.img)}</button><p>${esc(c.vol)} #${esc(c.num)}</p></li>`).join("")}</ul></section>` : mine ? '<section class="group sheet"><header><h2>Favourites</h2></header><p class="note">Pick up to 5 comics to show off. Press Edit profile to choose them.</p></section>' : ""}
    <div class="sheet">${badgesHTML(list, mine)}</div>`;
}

/* ---------- the wall of covers ---------- */
function wall(list) {
  clearWall(); let own = list.filter(c => c.owned && c.img); if (!own.length) own = list.filter(c => c.img); if (!own.length) return;
  for (let i = own.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [own[i], own[j]] = [own[j], own[i]]; }
  const cols = Math.ceil(innerWidth / (innerWidth < 600 ? 78 : 118)), count = Math.min(240, cols * (Math.ceil(innerHeight / (innerWidth / cols * 1.5)) + 1)), w = document.createElement("div");
  w.id = "wall"; w.setAttribute("aria-hidden", "true"); w.style.setProperty("--cols", cols);
  w.innerHTML = Array.from({ length: count }, (_, i) => { const c = own[i % own.length]; return `<i class="${c.pub}"><img src="${esc(c.img.replace("/scale_medium/", "/scale_small/"))}" alt="" referrerpolicy="no-referrer"></i>`; }).join("");
  $(".box").prepend(w); document.body.classList.add("walled");
}
function clearWall() { $("#wall")?.remove(); document.body.classList.remove("walled"); }

/* ---------- editing ---------- */
async function shrink(file) { // a small square JPEG; redrawing it also drops hidden details such as where a photo was taken
  let b; try { b = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { throw new Error("That file couldn't be opened as a picture. Try a JPEG or PNG."); }
  const side = Math.min(b.width, b.height), c = document.createElement("canvas"); c.width = c.height = 320; const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, 320, 320); x.drawImage(b, (b.width - side) / 2, (b.height - side) / 2, side, side, 0, 0, 320, 320); b.close();
  return c.toDataURL("image/jpeg", .82);
}
function edit(name, start, list, saveIt) {
  const f = $("#profileForm"), p = structuredClone(start), err = $("#profileError"); f.reset(); err.textContent = ""; f.elements.hero.value = p.hero; f.elements.villain.value = p.villain;
  p.favs = p.favs.filter(id => list.some(c => c.id === id));
  const photo = () => { $("#photoNow").innerHTML = face(name, p.photo); $("#photoGone").hidden = !p.photo; };
  const label = c => `${esc(c.vol)}${c.year ? ` (${esc(c.year)})` : ""} #${esc(c.num)}`;
  const favs = () => {
    $("#favNow").innerHTML = p.favs.map(id => { const c = list.find(x => x.id === id); return `<li><span>${label(c)}</span><button type="button" class="btn" data-drop="${esc(id)}" aria-label="Remove ${label(c)}">Remove</button></li>`; }).join("");
    const w = norm(f.elements.find.value).split(" ").filter(Boolean), full = p.favs.length >= MAX_FAVS, hits = w.length && !full ? sortComics(list.filter(c => !p.favs.includes(c.id) && w.every(x => norm(`${c.vol} ${c.num} ${c.title}`).includes(x))), "series").slice(0, 6) : [];
    f.elements.find.disabled = full; f.elements.find.placeholder = full ? "That's all 5 picked" : "Search your comics";
    $("#favFound").innerHTML = hits.map(c => `<li><span>${label(c)}</span><button type="button" class="btn" data-pick="${esc(c.id)}" aria-label="Add ${label(c)}">Add</button></li>`).join("") || (w.length && !full ? "<li>Nothing in your lists matches.</li>" : "");
  };
  photo(); favs();
  $("#photoPick").onclick = () => f.elements.file.click();
  $("#photoGone").onclick = () => { p.photo = ""; photo(); };
  f.elements.file.onchange = async e => { const x = e.target.files[0]; e.target.value = ""; if (!x) return; err.textContent = ""; try { p.photo = await shrink(x); photo(); } catch (q) { err.textContent = q.message; } };
  f.elements.find.oninput = favs; f.elements.find.onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  $("#favNow").onclick = e => { const id = e.target.dataset?.drop; if (id) { p.favs = p.favs.filter(x => x !== id); favs(); } };
  $("#favFound").onclick = e => { const id = e.target.dataset?.pick; if (id) { p.favs.push(id); f.elements.find.value = ""; favs(); } };
  $("#profileCancel").onclick = () => $("#profile").close();
  f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector(".main"); b.disabled = true; err.textContent = ""; p.hero = f.elements.hero.value.trim(); p.villain = f.elements.villain.value.trim();
    try { await saveIt(p); $("#profile").close(); } catch (q) { err.textContent = q.message; } b.disabled = false; };
  $("#profile").showModal();
}
return { clean, topHTML, wall, clearWall, edit, badges };
})();
