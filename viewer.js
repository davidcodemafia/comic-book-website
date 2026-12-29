"use strict";
// The 3D comic: pick a cover to hold it, turn it round, flip it and open it. Built with CSS, so there's nothing to download.
hooks.view = (() => {
const box = $("#viewer"), stage = $("#stage"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
let c = null, book, rx = 0, ry = 0, zoom = 1, vx = 0, vy = 0, open = false, goal = null, raf = 0, idle = 0, back = null, last = 0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Single issues are thin; collected books get a proper spine.
const thickness = c => /omnibus|compendium/i.test(c.vol) ? .24 : /premier collection|epic collection|masterworks|collection|tpb|deluxe|absolute/i.test(c.vol + " " + c.title) ? .085 : .026;

function build() {
  const art = coverHTML(c.vol, c.num, c.pub, c.img), t = thickness(c), who = account?.name;
  stage.innerHTML = `<div class="book ${c.pub}" style="--t:${t}">
    <div class="side rear"><div class="cover ${c.pub}"><b>${esc(c.vol)}</b></div><p><strong>#${esc(c.num)}</strong>${when(c.date) ? `<br>${when(c.date)}` : ""}${c.pub ? `<br>${PUBS[c.pub].name}` : ""}</p></div>
    <div class="side edge right"></div><div class="side edge top"></div><div class="side edge bottom"></div>
    <div class="side spine">${t > .05 ? `<span>${esc(c.vol)}</span>` : ""}</div>
    <div class="side inner"><h3>${esc(c.title || c.vol)}</h3><p>${esc(c.vol)} #${esc(c.num)}</p>${when(c.date) ? `<p>${when(c.date)}</p>` : ""}<p class="lists"></p></div>
    <div class="side lid"><div class="face front"><div class="cover ${c.pub}">${art}</div></div><div class="face within"><p>This comic belongs in the collection of</p><strong>${esc(who || "a true fan")}</strong></div></div>
  </div><div class="shadow"></div>`;
  book = stage.querySelector(".book");
  const big = c.img.replace("/scale_medium/", "/scale_large/"); // sharper picture once it arrives
  if (big !== c.img) { const i = new Image(); i.referrerPolicy = "no-referrer"; i.alt = ""; i.onload = () => { if (book?.isConnected) book.querySelector(".front .cover").append(i); }; i.src = big; }
}
function paint() {
  if (!c) return; const m = comics[c.id];
  $("#viewMarks").innerHTML = marks(c); $("#viewRate").innerHTML = rateHTML(c);
  const l = book.querySelector(".lists"); l.textContent = m ? "On your " + [["owned", "Own"], ["want", "Want"], ["read", "Read"]].filter(([k]) => m[k]).map(x => x[1]).join(" and ") + " list" : "Not on your lists yet";
}
function draw() { // the shine moves as it turns
  book.style.transform = `translateX(${open ? "var(--shift)" : "0px"}) scale(${zoom * (open ? .78 : 1)}) rotateX(${rx}deg) rotateY(${ry}deg)`; book.style.setProperty("--shine", clamp(50 + ry * 1.4 - rx, -40, 140) + "%");
}
function tick(now) {
  const dt = Math.min(40, now - last || 16) / 16; last = now; raf = 0;
  if (goal) { const k = 1 - Math.pow(.84, dt); rx += (goal.rx - rx) * k; ry += (goal.ry - ry) * k; if (Math.abs(goal.rx - rx) + Math.abs(goal.ry - ry) < .15) { ({ rx, ry } = goal); goal = null; } }
  else if (!hands.size) { if (Math.abs(vx) + Math.abs(vy) > .03) { ry += vx * dt; rx = clamp(rx + vy * dt, -75, 75); const f = Math.pow(.94, dt); vx *= f; vy *= f; } else if (idle) { ry = idle.ry + Math.sin((now - idle.t) / 1400) * 9; } }
  draw(); if (box.open && (goal || hands.size || Math.abs(vx) + Math.abs(vy) > .03 || idle)) raf = requestAnimationFrame(tick);
}
const go = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
const turnTo = (x, y) => { idle = 0; vx = vy = 0; ry = ((ry + 180) % 360 + 360) % 360 - 180; if (Math.abs(y - ry) > 180) ry += y > ry ? 360 : -360; goal = { rx: x, ry: y }; if (calm) { rx = x; ry = y; goal = null; draw(); } else go(); };
const facingBack = () => Math.cos((goal ? goal.ry : ry) * Math.PI / 180) < 0;
function setOpen(v) { open = v; book.classList.toggle("open", v); $("#viewOpen").textContent = v ? "Close it" : "Open it"; turnTo(v ? 8 : 4, v ? -6 : -24); }

/* ---------- hands ---------- */
const hands = new Map(); let pinch = 0;
const gap = () => { const [a, b] = [...hands.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
stage.onpointerdown = e => { if (e.button) return; stage.setPointerCapture(e.pointerId); hands.set(e.pointerId, { x: e.clientX, y: e.clientY }); goal = null; idle = 0; vx = vy = 0; if (hands.size === 2) pinch = gap() / zoom; go(); };
stage.onpointermove = e => { const h = hands.get(e.pointerId); if (!h) return; const dx = e.clientX - h.x, dy = e.clientY - h.y; h.x = e.clientX; h.y = e.clientY; h.t = performance.now();
  if (hands.size === 2) { zoom = clamp(gap() / pinch, .6, 2.4); return; } vx = dx * .45; vy = -dy * .35; ry += vx; rx = clamp(rx + vy, -75, 75); };
stage.onpointerup = stage.onpointercancel = e => { const h = hands.get(e.pointerId); hands.delete(e.pointerId); if (calm || !h?.t || performance.now() - h.t > 60) vx = vy = 0; go(); };
stage.addEventListener("wheel", e => { e.preventDefault(); zoom = clamp(zoom * Math.exp(-e.deltaY / 700), .6, 2.4); draw(); }, { passive: false });
stage.onkeydown = e => { const k = { ArrowLeft: [0, -20], ArrowRight: [0, 20], ArrowUp: [12, 0], ArrowDown: [-12, 0] }[e.key]; if (k) { e.preventDefault(); const at = goal || { rx, ry }; goal = null; idle = 0; vx = vy = 0; goal = { rx: clamp(at.rx + k[0], -75, 75), ry: at.ry + k[1] }; if (calm) { ({ rx, ry } = goal); goal = null; draw(); } else go(); } else if (e.key === "+" || e.key === "=" || e.key === "-") { zoom = clamp(zoom * (e.key === "-" ? .87 : 1.15), .6, 2.4); draw(); } };
stage.ondragstart = e => e.preventDefault();

/* ---------- buttons ---------- */
$("#viewFlip").onclick = () => { if (open) setOpen(false); turnTo(4, facingBack() ? -24 : 156); };
$("#viewOpen").onclick = () => setOpen(!open);
$("#viewReset").onclick = () => { zoom = 1; setOpen(false); };
$("#viewClose").onclick = () => box.close();
$("#viewFind").onclick = () => openFind(c);
$("#viewRate").onclick = e => { if (e.target.closest("[data-rate]")) openRate(c); };
$("#viewMarks").onclick = e => { const b = e.target.closest("[data-m]"); if (!b) return; const k = b.dataset.m, on = b.getAttribute("aria-pressed") !== "true"; if (on) pow(b, k); setMark(c, k, on); save(); changed(); paint(); $("#viewMarks").querySelector(`[data-m=${k}]`).focus({ preventScroll: true }); };
function changed() { tab === "browse" ? refreshMarks() : drawList(); hooks.changed?.(); }

/* ---------- opening and closing ---------- */
box.addEventListener("close", () => { cancelAnimationFrame(raf); raf = 0; hands.clear(); stage.innerHTML = ""; const id = c?.id; c = null; if (history.state?.comic) history.back(); (main.querySelector(`[data-view="${CSS.escape(id || "")}"]`) || back)?.focus?.({ preventScroll: true }); });
addEventListener("popstate", () => { if (box.open && !history.state?.comic) { $("#find").close(); $("#rate").close(); box.close(); } }); // the phone's back button puts the comic down
function show(comic, from) {
  c = comic; back = from; zoom = 1; open = false; vx = vy = 0; goal = null; $("#viewTitle").textContent = `${c.vol} #${c.num}`;
  $("#viewInfo").textContent = [c.title, when(c.date), c.pub && PUBS[c.pub].name].filter(Boolean).join(". "); $("#viewOpen").textContent = "Open it";
  const l = $("#viewLink"); l.hidden = !c.url; if (c.url) l.href = c.url; else l.removeAttribute("href");
  build(); paint(); rx = 4; ry = calm ? -24 : -150; draw(); box.showModal(); stage.focus({ preventScroll: true }); if (!history.state?.comic) history.pushState({ comic: 1 }, "");
  if (!calm) { goal = { rx: 4, ry: -24 }; go(); setTimeout(() => { if (box.open && c === comic && !goal && !hands.size && Math.abs(vx) < .03 && ry === -24) { idle = { ry: -24, t: performance.now() }; go(); } }, 1100); }
}
main.addEventListener("click", e => { const b = e.target.closest("[data-view]"); if (!b) return; const comic = shown.get(b.dataset.view); if (comic) show(comic, b); });
return { paint: () => { if (box.open) paint(); } };
})();
