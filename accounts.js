"use strict";
// Sign-in, friends and syncing. Loaded by index.html, whose variables and helpers it shares.
(() => {
const URL_ = SHARED.replace(/comics$/, "account");
const people = { friends: [], incoming: [], outgoing: [] };
let loaded = false, loading = null, busy = false, timer, trouble = "", newCode = "", pending = new Set(), seen = new Map(), loadedAt = 0, friendsAt = 0;
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
const pendKey = () => "longbox-pending-" + account.name.toLowerCase();
const snap = () => new Map(Object.values(comics).map(c => [c.id, JSON.stringify(c)]));
const onPage = p => (location.hash.slice(1) || "browse").startsWith(p);

async function call(action, data = {}) {
  let r; const who = account;
  try { r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json", ...(who ? { Authorization: "Bearer " + who.token } : {}) }, body: JSON.stringify({ ...data, do: action }) }); }
  catch { $("#offline").hidden = false; throw new Error("Couldn't reach the account service. Check you're online and try again."); }
  $("#offline").hidden = true;
  const d = await r.json().catch(() => null);
  if (r.status === 401 && who && account === who) { leave(); toast("You've been signed out. Sign in again to see your collection."); }
  if (!r.ok || !d) throw Object.assign(new Error(d?.error || "The account service isn't working right now. Try again later."), { status: r.status });
  return d;
}

hooks.call = call;

/* ---------- syncing ---------- */
function start() { pending = new Set(); try { pending = new Set(JSON.parse(store.get(pendKey())) || []); } catch {} seen = snap(); loaded = false; loading = null; }
hooks.saved = () => {
  if (!account) return;
  const now = snap();
  for (const [id, v] of now) if (seen.get(id) !== v) pending.add(id);
  for (const id of seen.keys()) if (!now.has(id)) pending.add(id);
  seen = now; store.set(pendKey(), JSON.stringify([...pending]));
  clearTimeout(timer); timer = setTimeout(() => loaded ? flush() : reconnect(), 900);
};
async function flush() {
  if (!account || !loaded || busy || !pending.size) return !pending.size;
  busy = true; const who = account;
  try {
    while (pending.size && account === who) {
      const ids = [...pending].slice(0, 400), sent = new Map(ids.map(id => [id, seen.get(id)]));
      await call("sync", { changed: ids.map(id => comics[id]).filter(Boolean), removed: ids.filter(id => !comics[id]) });
      if (account !== who) return false;
      for (const id of ids) if (seen.get(id) === sent.get(id)) pending.delete(id);
      store.set(pendKey(), JSON.stringify([...pending]));
    }
    trouble = "";
  } catch (e) { trouble = e.message; clearTimeout(timer); timer = setTimeout(flush, 10000); }
  finally { busy = false; }
  return !pending.size;
}
async function pull(name) {
  const out = {}; let after = "";
  do { const d = await call("list", { ...(name ? { name } : {}), after }); for (const c of d.comics) { const x = cleanComic(c); if (x) out[x.id] = x; } after = d.next; } while (after);
  return out;
}
function load() {
  return loading ||= (async () => {
    const who = account;
    const [cloud, f] = await Promise.all([pull(), call("friends")]);
    if (account !== who) return;
    Object.assign(people, f); friendsAt = Date.now(); badge();
    {
      for (const id of pending) comics[id] ? cloud[id] = comics[id] : delete cloud[id]; // changes not sent yet win
      comics = cloud; seen = snap(); store.set(shelf(), JSON.stringify(comics)); counts();
      tab === "browse" ? refreshMarks() : drawList(); drawShop(); if (onPage("stats")) route();
    }
    loaded = true; loadedAt = Date.now(); trouble = ""; flush();
  })().catch(e => { loading = null; trouble = e.message; clearTimeout(retry); retry = setTimeout(reconnect, 10000); throw e; });
}
function badge() { const n = people.incoming.length, b = $("#friendsBtn"); b.textContent = account ? (n ? `Friends (${n} new)` : "Friends") : "Sign in"; b.hidden = false; }

/* ---------- signing in and out ---------- */
async function enter(d) {
  account = { name: d.name, token: d.token }; store.set("longbox-account", JSON.stringify(account));
  loadComics(); counts();
  start(); newCode = d.recovery || ""; badge(); route();
  await load();
  let guest = []; try { guest = Object.values(JSON.parse(store.get("longbox-comics")) || {}).map(cleanComic).filter(Boolean); } catch {}
  if (guest.length && confirm(`This browser has ${plural(guest.length, "comic")} saved from before you signed in. Move ${guest.length === 1 ? "it" : "them"} into your account?`)) {
    for (const g of guest) { const m = comics[g.id]; comics[g.id] = m ? { ...m, owned: m.owned || g.owned, read: m.read || g.read, want: (m.want || g.want) && !(m.owned || g.owned) } : g; if (m) Object.assign(comics[g.id], m.rating || m.note ? {} : { rating: g.rating, note: g.note, share: g.share }); }
    save(); clearTimeout(timer);
    if (await flush()) store.del("longbox-comics"); // only once they are safely in the account
    toast(`${plural(guest.length, "comic")} moved into your account`);
  }
  if (onPage("friends")) route();
}
function leave() {
  if (!account) return; clearTimeout(timer); clearTimeout(retry); store.del(shelf()); store.del(shelf() + "-reading"); store.del(shelf() + "-reading-unsent"); store.del("longbox-profile-" + account.name.toLowerCase()); store.del(pendKey()); store.del("longbox-account");
  account = null; pending.clear(); loaded = false; loading = null; newCode = ""; Object.assign(people, { friends: [], incoming: [], outgoing: [] });
  loadComics(); counts(); badge(); route();
}

/* ---------- pages ---------- */
hooks.page = (h, my) => {
  if (h === "friends") return account ? friendsPage(my) : signInPage("login");
  if (h === "me") return account ? myPage(my) : signInPage("login");
  const m = /^friend\/([A-Za-z0-9_]{3,20})$/.exec(h);
  if (m) { if (account) friendPage(m[1], my); else signInPage("login"); return; }
  return false;
};
function signInPage(mode, msg = "") {
  const T = { login: ["Sign in", "Sign in"], signup: ["Create an account", "Create account"], reset: ["Reset your password", "Set new password"] }[mode];
  main.innerHTML = `<div class="empty"><h2>${T[0]}</h2>
    <p>${mode === "reset" ? "Use the recovery code you were given when you created your account." : "Save your collection to your account, use it on any device, and share it with friends."}</p>
    <form class="stack"><label>Username<input name="name" type="text" ${mode === "signup" ? 'aria-describedby="nameWarn"' : ""} autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" title="Letters, numbers and underscores"></label>
    ${mode === "signup" ? '<p class="warn" id="nameWarn"><b>Don\'t use your real name.</b> Pick a made-up username, because other people can see it.</p>' : ""}
    ${mode === "reset" ? '<label>Recovery code<input name="code" type="text" autocomplete="off" spellcheck="false" required></label>' : ""}
    <label>${mode === "reset" ? "New password" : "Password"}<input name="password" type="password" autocomplete="${mode === "login" ? "current-password" : "new-password"}" required ${mode === "login" ? "" : 'minlength="8"'} maxlength="200"></label>
    ${mode === "login" ? "" : '<p class="note">At least 8 characters. Don\'t reuse one from another site.</p>'}
    ${mode === "signup" ? '<p class="note">Friends you accept can see your Own, Want and Read lists and your ratings.</p>' : ""}
    <button class="btn main">${T[1]}</button></form>
    <p class="error" role="alert">${esc(msg)}</p>
    <div class="row">${mode !== "login" ? '<button class="btn" data-go="login">Sign in instead</button>' : '<button class="btn" data-go="signup">Create an account</button><button class="btn" data-go="reset">Forgot password</button>'}</div></div>`;
  main.querySelectorAll("[data-go]").forEach(b => b.onclick = () => signInPage(b.dataset.go));
  main.querySelector("form").onsubmit = async e => {
    e.preventDefault(); const f = e.target, btn = f.querySelector(".main"), err = main.querySelector(".error"), data = Object.fromEntries(new FormData(f));
    btn.disabled = true; err.textContent = "";
    let d; try { d = await call(mode, data); } catch (x) { btn.disabled = false; err.textContent = x.message; return; }
    try { await enter(d); } catch (x) { if (onPage("friend")) route(); }
  };
}
const person = (n, buttons, link) => `<li><b>${link ? `<a href="#friend/${esc(n)}">${esc(n)}</a>` : esc(n)}</b><span class="row">${buttons.map(([a, t, c]) => `<button class="btn ${c || ""}" data-act="${a}" data-name="${esc(n)}" aria-label="${t}: ${esc(n)}">${t}</button>`).join("")}</span></li>`;
function friendsPage(my) {
  const { friends, incoming, outgoing } = people, sec = (t, l) => l.length ? `<section class="group"><header><h2>${t}</h2></header><ul class="people">${l.join("")}</ul></section>` : "";
  main.innerHTML = `${newCode ? `<div class="empty"><h2>Save your recovery code</h2><p>If you forget your password, this is the only way back into your account. It won't be shown again.</p><p class="code">${esc(newCode)}</p><div class="row"><button class="btn" id="copyCode">Copy</button><button class="btn main" id="gotCode">I've saved it</button></div></div>` : ""}
    <p class="note" role="status">Signed in as <b>${esc(account.name)}</b>. ${trouble ? `<span class="error">${esc(trouble)}</span>` : pending.size && loaded ? "Saving your latest changes…" : loaded ? "Your collection is saved to your account." : "Loading your account…"}</p>
    <p><a class="btn main" href="#me">My profile</a></p>
    <form class="row tools" id="add"><input type="search" name="name" aria-label="Friend's username" placeholder="Friend's username" autocapitalize="none" autocomplete="off" required minlength="3" maxlength="20"><button class="btn main">Add friend</button></form>
    ${sec("Friend requests", incoming.map(n => person(n, [["accept", "Accept", "main"], ["remove", "Decline"]])))}
    ${sec("Your friends", friends.map(n => person(n, [["open", "See collection", "main"], ["remove", "Remove"]], true)))}
    ${sec("Waiting for a reply", outgoing.map(n => person(n, [["remove", "Cancel request"]])))}
    ${loaded && !friends.length && !incoming.length && !outgoing.length ? '<div class="empty"><h2>No friends added yet</h2><p>Add someone by their username. Once they accept, you can see each other\'s collections.</p></div>' : ""}
    <section class="group"><header><h2>Your account</h2></header><div class="row"><button class="btn" id="out">Sign out</button></div>
    <details><summary>Delete my account</summary><p>This permanently deletes your account, your saved collection and your friends list. It can't be undone.</p><form class="row" id="close"><input type="password" name="password" aria-label="Your password" placeholder="Your password" autocomplete="current-password" required><button class="btn main">Delete account</button></form></details></section>`;
  if (newCode) {
    $("#gotCode").onclick = () => { newCode = ""; route(); };
    $("#copyCode").onclick = async e => { try { await navigator.clipboard.writeText(newCode); e.target.textContent = "Copied"; } catch { e.target.textContent = "Select it and copy"; } };
  }
  const redo = async () => { Object.assign(people, await call("friends")); badge(); if (onPage("friends") && my === view) route(); };
  $("#add").onsubmit = async e => { e.preventDefault(); const i = e.target.elements.name, b = e.target.querySelector("button"); b.disabled = true;
    try { const d = await call("add", { name: i.value.trim() }); toast(d.ok ? `You and ${d.name} are friends` : `Request sent to ${d.name}`); await redo(); } catch (x) { b.disabled = false; toast(x.message); } };
  main.querySelectorAll("[data-act]").forEach(b => b.onclick = async () => {
    const { act, name } = b.dataset; if (act === "open") { location.hash = "friend/" + name; return; }
    if (b.textContent === "Remove" && !confirm(`Remove ${name}? You won't be able to see each other's collections.`)) return;
    b.disabled = true; try { await call(act, { name }); await redo(); } catch (x) { b.disabled = false; toast(x.message); redo().catch(() => {}); }
  });
  $("#out").onclick = async e => { e.target.disabled = true; clearTimeout(timer); await flush();
    if (pending.size && !confirm("Your latest changes haven't been saved to your account yet. Sign out and lose them?")) { e.target.disabled = false; return; }
    await call("logout").catch(() => {}); leave(); };
  $("#close").onsubmit = async e => { e.preventDefault(); if (!confirm("Delete your account and everything in it? This can't be undone.")) return;
    try { await call("close", { password: e.target.elements.password.value }); leave(); toast("Your account has been deleted"); } catch (x) { toast(x.message); } };
  if (!loaded) load().then(() => { if (my === view && onPage("friends")) route(); }, () => { if (my === view && !main.querySelector(".error")) route(); });
  else if (Date.now() - friendsAt > 3000) { // someone may have replied since the last visit
    friendsAt = Date.now(); const before = JSON.stringify(people);
    call("friends").then(f => { Object.assign(people, f); badge(); if (JSON.stringify(people) !== before && my === view && onPage("friends") && !$("#add input").value) route(); }).catch(() => {});
  }
}

async function friendPage(name, my) {
  scrollTo(0, 0);
  main.innerHTML = '<p><a href="#friends">Back to friends</a></p><p class="note" role="status">Loading their collection…</p>';
  let theirs, about; try { [theirs, about] = await Promise.all([pull(name), call("profile", { name }), loaded ? 0 : load()]); }
  catch (e) { if (my === view) { main.lastChild.className = "error"; main.lastChild.textContent = e.message; } return; }
  if (my !== view) return;
  const all = Object.values(theirs), shownName = people.friends.find(n => n.toLowerCase() === name.toLowerCase()) || name;
  const V = [["owned", "Own", c => c.owned], ["want", "Want", c => c.want], ["read", "Read", c => c.read], ["top", "Top rated", c => c.rating >= 4], ["stats", "Stats"],
    ["both", "You both own", c => c.owned && comics[c.id]?.owned], ["forme", "They have, you want", c => c.owned && comics[c.id]?.want], ["forthem", "You have, they want", c => c.want && comics[c.id]?.owned]];
  const said = c => c.rating || c.note ? `<p class="theirs"><b>${esc(shownName)}:</b> ${c.rating ? `<span class="stars" role="img" aria-label="${c.rating} out of 5">${stars(c.rating)}</span>` : ""}${c.note ? `<br>“${esc(c.note)}”` : ""}</p>` : "";
  let now = "owned", max = 100;
  main.innerHTML = `<p class="back"><a class="btn" href="#friends">Back to friends</a></p>${P.topHTML(shownName, P.clean(about.profile), all, about.since, false)}<div class="sheet"><div class="row tools views" role="group" aria-label="Show"></div><p class="note" id="status" role="status"></p><div class="groups"></div><div class="more"></div></div>`;
  P.wall(all);
  const bar = main.querySelector(".views"), box = main.querySelector(".groups"), more = main.querySelector(".more");
  function draw() {
    bar.innerHTML = V.map(([k, t, f]) => `<button class="btn" data-v="${k}" aria-pressed="${k === now}">${t}${f ? ` (${all.filter(f).length})` : ""}</button>`).join("");
    shown.clear(); more.innerHTML = ""; const f = V.find(v => v[0] === now)[2];
    if (!f) { $("#status").textContent = ""; box.innerHTML = statsHTML(all, "", said); return; }
    const g = grouped(sortComics(all.filter(f), now === "top" ? "top" : "series")), n = all.filter(f).length;
    $("#status").textContent = n ? `${plural(n, "comic")} in ${g.size} series. The buttons under each comic change your own lists.` : "No comics here.";
    box.innerHTML = groupsHTML(g, max, now === "want" ? c => said(c) + findButton() : said);
    if (n > max) { more.innerHTML = '<button class="btn">Show more comics</button>'; more.firstChild.onclick = () => { max += 100; draw(); }; }
  }
  bar.onclick = e => { const b = e.target.closest("[data-v]"); if (!b) return; now = b.dataset.v; max = 100; draw(); bar.querySelector(`[data-v=${now}]`).focus(); };
  draw();
}

// Friends' collections for recommendations, kept for ten minutes.
let shelves = null, shelvesAt = 0;
hooks.friendShelves = async () => {
  if (!account) return []; const who = account; if (!loaded) await load();
  if (!shelves || shelves.who !== who || Date.now() - shelvesAt > 6e5) { const got = await Promise.allSettled(people.friends.slice(0, 12).map(async name => ({ name, comics: await pull(name) }))); shelves = { who, list: got.filter(r => r.status === "fulfilled").map(r => r.value) }; shelvesAt = Date.now(); }
  return account === who ? shelves.list.filter(f => people.friends.includes(f.name)) : [];
};

// After no signal: load what was missed, then send what changed.
let retry;
function reconnect() { if (!account) return; if (loaded) flush(); else load().then(() => { if (onPage("friends")) route(); }).catch(() => {}); }
addEventListener("online", reconnect);

/* ---------- my profile ---------- */
const P = hooks.profile, meKey = () => "longbox-profile-" + account.name.toLowerCase();
async function myPage(my) {
  let me = null; try { me = JSON.parse(store.get(meKey())); } catch {}
  const draw = () => {
    const list = Object.values(comics), p = P.clean(me?.profile); P.wall(list);
    main.innerHTML = `<p class="back"><a class="btn" href="#friends">Friends and account</a></p>${P.topHTML(account.name, p, list, me?.since, true)}`;
    $("#editProfile").onclick = () => P.edit(account.name, p, list, async next => { me = await call("saveprofile", { profile: next }); store.set(meKey(), JSON.stringify(me)); if (my === view) draw(); toast("Profile saved"); });
  };
  const had = me && loaded; if (had) draw(); else main.innerHTML = '<p class="note" role="status">Loading your profile…</p>';
  try {
    const [now] = await Promise.all([call("profile"), loaded ? 0 : load()]); if (my !== view) return;
    const same = had && JSON.stringify(now) === JSON.stringify(me); me = now; store.set(meKey(), JSON.stringify(me)); if (!same && !$("#profile").open) draw();
  } catch { if (my === view && !had) draw(); } // no signal: show what's saved
}

/* ---------- go ---------- */
badge();
if (account) { start(); load().catch(() => {}); }
if (onPage("friend") || onPage("me")) route();
document.addEventListener("visibilitychange", () => {
  if (!account) return;
  if (document.hidden) { clearTimeout(timer); flush(); }
  else if (!loaded || pending.size) reconnect();
  else if (loaded && !pending.size && Date.now() - loadedAt > 3e5) { loading = null; load().catch(() => {}); } // pick up changes from other devices
});
addEventListener("storage", e => { if (e.key === "longbox-account") location.reload(); else if (account && e.key === shelf()) seen = snap(); });
})();
