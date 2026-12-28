// Shared connection to Comic Vine, so visitors don't need their own API key.
// The key is read from the COMIC_VINE_KEY setting on the host. Never write it in this file.
const SITE = "https://davidcodemafia.github.io"; // the only other site allowed to use this
const API = "https://comicvine.gamespot.com/api/";
const PUBLISHERS = { marvel: 31, dc: 10 };
const DAY = 86400;

const cover = i => i?.medium_url || i?.small_url || i?.original_url || "";
const fail = (status, message) => Object.assign(new Error(message), { status });

async function comicVine(path, params) {
  const key = (process.env.COMIC_VINE_KEY || "").trim();
  if (!key) throw fail(500, "The shared connection isn't set up yet: COMIC_VINE_KEY is missing.");
  let r, d;
  try {
    r = await fetch(API + path + "/?" + new URLSearchParams({ api_key: key, format: "json", ...params }), {
      headers: { "User-Agent": "comic-book-website (personal, non-commercial)" }, signal: AbortSignal.timeout(45000)
    });
    d = await r.json().catch(() => null);
  } catch { throw fail(504, "Comic Vine isn't answering right now. Try again in a few minutes."); }
  if (r.status === 420 || r.status === 429 || d?.status_code === 107) throw fail(429, "The shared connection has reached Comic Vine's hourly limit. Try again later, or use your own key.");
  if (r.status === 401 || d?.status_code === 100) throw fail(500, "Comic Vine didn't accept the site's shared key.");
  if (!r.ok || d?.status_code !== 1) throw fail(502, `Comic Vine returned an error (${r.status}).`);
  return d;
}

// Each request type accepts exactly these parameters, so nobody can use this as a general Comic Vine proxy.
const REQUESTS = {
  series: { params: ["publisher"], days: 7, async run(q) {
    if (!Object.hasOwn(PUBLISHERS, q.publisher)) throw fail(400, "Unknown publisher.");
    const d = await comicVine("publisher/4010-" + PUBLISHERS[q.publisher], { field_list: "id,name,volumes" });
    if (!d.results?.volumes?.length) throw fail(502, "Comic Vine returned an empty series list.");
    return d.results.volumes.filter(v => v.name).map(v => [v.id, v.name]);
  } },
  details: { params: ["ids"], days: 7, async run(q) {
    if (!/^\d{1,9}(,\d{1,9}){0,39}$/.test(q.ids)) throw fail(400, "Bad series list.");
    const d = await comicVine("volumes", { filter: "id:" + q.ids.split(",").join("|"), field_list: "id,start_year,count_of_issues,image", limit: 100 });
    return Object.fromEntries(d.results.map(v => [v.id, { year: v.start_year, count: v.count_of_issues, img: cover(v.image) }]));
  } },
  // Who and what turns up most in a series, for recommendations.
  profile: { params: ["series"], days: 30, async run(q) {
    if (!/^\d{1,9}$/.test(q.series)) throw fail(400, "Bad series.");
    const d = await comicVine("volume/4050-" + q.series, { field_list: "characters,people" });
    const top = (list, n) => (list || []).map(x => [x.id, x.name, +x.count || 1]).filter(x => x[1]).sort((a, b) => b[2] - a[2]).slice(0, n);
    return { characters: top(d.results?.characters, 15), people: top(d.results?.people, 12) };
  } },
  person: { params: ["person"], days: 30, async run(q) {
    if (!/^\d{1,9}$/.test(q.person)) throw fail(400, "Bad person.");
    const d = await comicVine("person/4040-" + q.person, { field_list: "volume_credits" });
    return (d.results?.volume_credits || []).map(v => v.id);
  } },
  issues: { params: ["offset", "series"], days: 1, async run(q) {
    if (!/^\d{1,9}$/.test(q.series) || !/^(0|[1-9]\d?00)$/.test(q.offset)) throw fail(400, "Bad issue request.");
    const d = await comicVine("issues", { filter: "volume:" + q.series, sort: "cover_date:asc", limit: 100, offset: q.offset, field_list: "id,name,issue_number,cover_date,image,site_detail_url" });
    return { total: d.number_of_total_results, items: d.results.map(i => ({ id: String(i.id), num: i.issue_number || "", title: i.name || "", date: i.cover_date || "", img: cover(i.image), url: i.site_detail_url || "" })) };
  } }
};

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", SITE);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    if (req.method !== "GET") throw fail(405, "Only GET is supported.");
    const all = [...new URL(req.url, "http://x").searchParams], { get, ...q } = Object.fromEntries(all);
    const kind = Object.hasOwn(REQUESTS, get || "") ? REQUESTS[get] : null;
    if (!kind || all.length !== kind.params.length + 1 || kind.params.some(p => q[p] === undefined)) throw fail(400, "Unknown request.");
    const body = JSON.stringify(await kind.run(q));
    // Shared cache: one visitor's request serves everyone after them.
    res.setHeader("Cache-Control", `public, max-age=3600, s-maxage=${kind.days * DAY}, stale-while-revalidate=${DAY}`);
    res.statusCode = 200; res.end(body);
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = e.status || 500; res.end(JSON.stringify({ error: e.status ? e.message : "Something went wrong." }));
  }
};
