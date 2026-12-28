// Accounts, friends and synced collections.
// Needs a Postgres address in DATABASE_URL (added by the host when a database is connected).
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { Pool } = require("pg");
const scrypt = promisify(crypto.scrypt);

const SITE = "https://davidcodemafia.github.io"; // the only other site allowed to use this
const SESSION_DAYS = 60, MAX_COMICS = 50000, PAGE = 5000, MAX_FRIENDS = 200;
const fail = (status, message) => Object.assign(new Error(message), { status });
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

/* ---------- database ---------- */
let pool, ready;
function db() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw fail(503, "Accounts aren't switched on yet.");
  if (!pool) { pool = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 15000 }); pool.on("error", () => {}); }
  return pool;
}
async function tx(work) {
  const c = await db().connect();
  try { await c.query("begin"); const r = await work((q, p) => c.query(q, p).then(x => x.rows)); await c.query("commit"); return r; }
  catch (e) { await c.query("rollback").catch(() => {}); throw e; }
  finally { c.release(); }
}
const sql = (q, p) => db().query(q, p).then(r => r.rows);
const setup = () => ready ||= tx(async q => {
  await q("select pg_advisory_xact_lock(7201)");
  await q(`create table if not exists users(id uuid primary key default gen_random_uuid(), name text not null, name_key text not null unique, pass text not null, recovery text not null, created timestamptz not null default now())`);
  await q(`alter table users add column if not exists profile jsonb not null default '{}'`);
  await q(`alter table users add column if not exists reading jsonb not null default '{}'`);
  await q(`create table if not exists sessions(token text primary key, user_id uuid not null references users on delete cascade, expires timestamptz not null)`);
  await q(`create table if not exists comics(user_id uuid not null references users on delete cascade, id text not null, data jsonb not null, primary key(user_id, id))`);
  await q(`create table if not exists friends(a uuid not null references users on delete cascade, b uuid not null references users on delete cascade, sender uuid not null, ok boolean not null default false, primary key(a, b), check(a < b))`);
  await q(`create index if not exists friends_b on friends(b)`);
  await q(`create table if not exists attempts(key text not null, at timestamptz not null default now())`);
  await q(`create index if not exists attempts_key on attempts(key, at)`);
}).catch(e => { ready = null; throw e; });

/* ---------- passwords, sessions, limits ---------- */
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
async function hash(secret, salt = crypto.randomBytes(16).toString("hex")) { return salt + ":" + (await scrypt(secret, salt, 32, COST)).toString("hex"); }
async function matches(secret, stored) {
  // A missing user costs the same time as a wrong password, so timing reveals nothing.
  const real = stored || "00".repeat(16) + ":" + "00".repeat(32), got = await hash(secret, real.split(":")[0]);
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(real)) && !!stored;
}
async function limit(key, max, minutes) {
  const [{ n }] = await sql(`select count(*)::int n from attempts where key=$1 and at > now() - make_interval(mins => $2)`, [key, minutes]);
  if (n >= max) throw fail(429, "Too many tries. Wait a while, then try again.");
}
const note = key => sql(`insert into attempts(key) values($1)`, [key]);
async function newSession(q, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  await q(`insert into sessions values($1,$2, now() + make_interval(days => $3))`, [sha(token), userId, SESSION_DAYS]);
  return token;
}
function newRecovery() { const s = crypto.randomBytes(10).toString("hex").toUpperCase(); return s.match(/.{4}/g).join("-"); }
const cleanCode = c => String(c ?? "").toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, 40);
function username(v) { if (typeof v !== "string" || !/^[A-Za-z0-9_]{3,20}$/.test(v)) throw fail(400, "Usernames are 3 to 20 letters, numbers or underscores."); return v; }
function password(v) { if (typeof v !== "string" || v.length < 8 || v.length > 200) throw fail(400, "Passwords need at least 8 characters."); return v; }
async function guard(ctx, name) { // sign-in style checks: per address, and per username
  await limit("in:" + ctx.ip, 30, 15); await limit("in:" + ctx.ip + name, 8, 15); await limit("in:" + name, 60, 60);
}
const noteBad = (ctx, name) => Promise.all(["in:" + ctx.ip, "in:" + ctx.ip + name, "in:" + name].map(note));

/* ---------- comics ---------- */
const CV = /^https:\/\/comicvine\.gamespot\.com\//;
function comic(c) {
  if (!c || typeof c !== "object" || !/^\d{1,12}$/.test(String(c.id))) return null;
  const t = (v, n = 300) => String(v ?? "").replace(/\u0000/g, "").slice(0, n).toWellFormed(), link = v => CV.test(v) ? t(v) : "";
  const o = { id: String(c.id), num: t(c.num, 40), title: t(c.title), volId: t(c.volId, 12).replace(/\D/g, ""), vol: t(c.vol), year: t(c.year, 8), pub: ["marvel", "dc"].includes(c.pub) ? c.pub : "",
    date: t(c.date, 12), img: link(c.img), url: link(c.url), owned: !!c.owned, want: !!c.want && !c.owned, read: !!c.read, at: Number.isFinite(+c.at) ? +c.at : 0,
    rating: [1, 2, 3, 4, 5].includes(c.rating) ? c.rating : 0, note: t(c.note, 1000), share: !!c.share && !!c.note };
  return o.owned || o.want || o.read ? o : null;
}
const find = async name => (await sql(`select id, name from users where name_key=$1`, [username(name).toLowerCase()]))[0];
const pair = (x, y) => x < y ? [x, y] : [y, x];

async function friendOf(me, name) {
  const u = await find(name), ok = u && (await sql(`select 1 from friends where a=$1 and b=$2 and ok`, pair(me.id, u.id))).length;
  if (!ok) throw fail(403, "You can only see the collections of people you're friends with.");
  return u.id;
}
function profile(p) {
  const t = v => typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 40).toWellFormed() : "", photo = typeof p?.photo === "string" ? p.photo : "";
  if (photo && (photo.length > 150000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))) throw fail(400, "That picture can't be used. Try another one.");
  return { photo, hero: t(p?.hero), villain: t(p?.villain), favs: (Array.isArray(p?.favs) ? p.favs : []).map(String).filter(i => /^\d{1,12}$/.test(i)).slice(0, 5) };
}

// A person's own reading orders, and which books they have.
function reading(r) {
  const t = (v, n) => typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n).toWellFormed() : "", list = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
  return { at: Number.isFinite(r?.at) ? Math.min(r.at, Date.now() + 60000) : 0, books: list(r?.books, 200).filter(b => /^[a-z]{1,12}$/.test(b)),
    orders: list(r?.orders, 20).filter(o => /^my-[a-z0-9]{1,20}$/.test(o?.id)).map(o => ({ id: o.id, name: t(o.name, 80) || "Untitled", about: "", chapters: list(o.chapters, 60).map(c => ({ title: t(c?.title, 120),
      parts: list(c?.parts, 5).filter(p => /^\d{1,9}$/.test(p?.vol) && /^[\d, #to-]{1,80}$/i.test(p?.range)).map(p => ({ vol: p.vol, range: p.range, name: t(p.name, 200), year: t(p.year, 6), pub: p.pub === "dc" ? "dc" : "marvel" })) })).filter(c => c.parts.length) })) };
}

/* ---------- actions ---------- */
const open = {
  async signup(b, ctx) {
    const name = username(b.name), pass = password(b.password), recovery = newRecovery();
    await limit("up:" + ctx.ip, 6, 60);
    if (await find(name)) throw fail(409, "That username is taken. Try another.");
    const [p, r] = [await hash(pass), await hash(cleanCode(recovery))];
    await note("up:" + ctx.ip);
    return tx(async q => {
      const [u] = await q(`insert into users(name,name_key,pass,recovery) values($1,$2,$3,$4) on conflict do nothing returning id`, [name, name.toLowerCase(), p, r]);
      if (!u) throw fail(409, "That username is taken. Try another.");
      return { name, recovery, token: await newSession(q, u.id) };
    });
  },
  async login(b, ctx) {
    const key = username(b.name).toLowerCase(), pass = String(b.password ?? "").slice(0, 200);
    await guard(ctx, key);
    const [u] = await sql(`select id,name,pass from users where name_key=$1`, [key]);
    if (!await matches(pass, u?.pass)) { await noteBad(ctx, key); throw fail(403, "That username and password don't match."); }
    return { name: u.name, token: await newSession(sql, u.id) };
  },
  async reset(b, ctx) {
    const key = username(b.name).toLowerCase(), pass = password(b.password), recovery = newRecovery();
    await guard(ctx, key);
    const [u] = await sql(`select id,name,recovery from users where name_key=$1`, [key]);
    if (!await matches(cleanCode(b.code), u?.recovery)) { await noteBad(ctx, key); throw fail(403, "That username and recovery code don't match."); }
    const [p, r] = [await hash(pass), await hash(cleanCode(recovery))];
    return tx(async q => {
      const done = await q(`update users set pass=$2, recovery=$3 where id=$1 and recovery=$4 returning id`, [u.id, p, r, u.recovery]);
      if (!done.length) throw fail(403, "That recovery code has already been used.");
      await q(`delete from sessions where user_id=$1`, [u.id]); // signs out every device
      return { name: u.name, recovery, token: await newSession(q, u.id) };
    });
  }
};
const signedIn = {
  async logout(b, ctx) { await sql(`delete from sessions where token=$1`, [ctx.token]); return {}; },
  async friends(b, { me }) {
    const rows = await sql(`select u.name, f.ok, f.sender=$1 as sent from friends f join users u on u.id = case when f.a=$1 then f.b else f.a end where f.a=$1 or f.b=$1 order by u.name_key`, [me.id]);
    const names = f => rows.filter(f).map(r => r.name);
    return { name: me.name, friends: names(r => r.ok), incoming: names(r => !r.ok && !r.sent), outgoing: names(r => !r.ok && r.sent) };
  },
  // My own comics, or an accepted friend's.
  async list(b, { me }) {
    let owner = me.id;
    if (b.name !== undefined) {
      owner = await friendOf(me, b.name);
    }
    const after = /^\d{1,12}$/.test(b.after || "") ? b.after : "";
    const rows = await sql(`select id, data from comics where user_id=$1 and id collate "C" > $2 order by id collate "C" limit $3`, [owner, after, PAGE]);
    // Friends see ratings, but a note only if its owner chose to share it.
    const seen = owner === me.id ? c => c : ({ share, ...c }) => ({ ...c, note: share ? c.note : "" });
    return { comics: rows.map(r => seen(r.data)), next: rows.length === PAGE ? rows.at(-1).id : null };
  },
  async profile(b, { me }) {
    const [u] = await sql(`select profile, created as since from users where id=$1`, [b.name === undefined ? me.id : await friendOf(me, b.name)]);
    return u;
  },
  async reading(b, { me }) { return (await sql(`select reading from users where id=$1`, [me.id]))[0]; },
  async savereading(b, { me }) { await sql(`update users set reading=$2 where id=$1`, [me.id, JSON.stringify(reading(b.reading))]); return {}; },
  async saveprofile(b, { me }) {
    const [u] = await sql(`update users set profile=$2 where id=$1 returning profile, created as since`, [me.id, JSON.stringify(profile(b.profile))]);
    return u;
  },
  async sync(b, { me }) {
    if (!Array.isArray(b.changed) || !Array.isArray(b.removed) || b.changed.length + b.removed.length > 500) throw fail(400, "Bad update.");
    const changed = [...new Map(b.changed.map(comic).filter(Boolean).map(c => [c.id, c])).values()], removed = b.removed.map(String).filter(i => /^\d{1,12}$/.test(i));
    return tx(async q => {
      await q(`select 1 from users where id=$1 for update`, [me.id]);
      if (removed.length) await q(`delete from comics where user_id=$1 and id = any($2)`, [me.id, removed]);
      if (changed.length) {
        await q(`insert into comics(user_id,id,data) select $1, x->>'id', x from jsonb_array_elements($2::jsonb) x on conflict(user_id,id) do update set data=excluded.data`, [me.id, JSON.stringify(changed)]);
        const [{ n }] = await q(`select count(*)::int n from comics where user_id=$1`, [me.id]);
        if (n > MAX_COMICS) throw fail(413, "Your collection is too big to save online.");
      }
      return {};
    });
  },
  async add(b, { me }) {
    await limit("add:" + me.id, 40, 60); await note("add:" + me.id);
    const u = await find(b.name);
    if (!u) throw fail(404, "Nobody has that username. Check the spelling.");
    if (u.id === me.id) throw fail(400, "That's you!");
    const [{ n }] = await sql(`select count(*)::int n from friends where a=$1 or b=$1`, [me.id]);
    if (n >= MAX_FRIENDS) throw fail(400, "You've reached the limit of " + MAX_FRIENDS + " friends and requests.");
    // Adding someone who already asked you accepts their request.
    const [f] = await sql(`insert into friends as f(a,b,sender) values($1,$2,$3) on conflict(a,b) do update set ok = f.ok or f.sender <> $3 returning ok`, [...pair(me.id, u.id), me.id]);
    return { name: u.name, ok: f.ok };
  },
  async accept(b, { me }) {
    const u = await find(b.name), r = u ? await sql(`update friends set ok=true where a=$1 and b=$2 and sender=$3 returning ok`, [...pair(me.id, u.id), u.id]) : [];
    if (!r.length) throw fail(404, "That request is no longer there.");
    return {};
  },
  async remove(b, { me }) { const u = await find(b.name); if (u) await sql(`delete from friends where a=$1 and b=$2`, pair(me.id, u.id)); return {}; },
  async close(b, ctx) {
    const key = ctx.me.name.toLowerCase(); await guard(ctx, key);
    const [u] = await sql(`select pass from users where id=$1`, [ctx.me.id]);
    if (!await matches(String(b.password ?? "").slice(0, 200), u?.pass)) { await noteBad(ctx, key); throw fail(403, "That password isn't right."); }
    await sql(`delete from users where id=$1`, [ctx.me.id]); return {}; // sessions, comics and friendships go with it
  }
};

module.exports = async (req, res) => {
  const send = (status, body) => { res.statusCode = status; res.end(body === undefined ? "" : JSON.stringify(body)); };
  res.setHeader("Access-Control-Allow-Origin", SITE);
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    if (req.method === "OPTIONS") return send(204);
    if (req.method !== "POST") throw fail(405, "Only POST is supported.");
    let b; try { b = req.body; } catch { throw fail(400, "Bad request."); }
    if (!b || typeof b !== "object" || Array.isArray(b)) throw fail(400, "Bad request.");
    const isOpen = Object.hasOwn(open, b.do), run = isOpen ? open[b.do] : Object.hasOwn(signedIn, b.do) ? signedIn[b.do] : null;
    if (!run) throw fail(400, "Unknown request.");
    await setup();
    // Keyed with a secret, so a stored address can't be worked out from the database alone.
    const ctx = { ip: crypto.createHmac("sha256", process.env.DATABASE_URL || process.env.POSTGRES_URL).update(String(req.headers["x-real-ip"] || "local")).digest("hex").slice(0, 32) };
    if (!isOpen) {
      const m = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || ""); ctx.token = m && sha(m[1]);
      ctx.me = m && (await sql(`select u.id, u.name from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires > now()`, [ctx.token]))[0];
      if (!ctx.me) throw fail(401, "You've been signed out. Sign in again.");
    } else { await sql(`delete from attempts where at < now() - interval '1 day'`); await sql(`delete from sessions where expires < now()`); }
    send(200, await run(b, ctx));
  } catch (e) {
    if (!e.status) console.error("account error:", e.code || "", e.message);
    send(e.status || 500, { error: e.status ? e.message : "Something went wrong. Try again in a moment." });
  }
};
