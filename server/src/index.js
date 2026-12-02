// IronLog API — Cloudflare Worker + D1
// Вход только из Telegram Mini App: каждый запрос несёт initData, подпись проверяется токеном бота.

const ORIGINS = ["https://mrgamefun.github.io"];
const MAX_AGE = 7 * 86400; // initData живёт неделю
const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_GROUPS = 5, MAX_MEMBERS = 30;
const PTS = { workout: 10, record: 5, tonne: 1 };

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? origin : ORIGINS[0],
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
    try {
      const url = new URL(req.url);
      if (url.pathname === "/" || url.pathname === "/health") return json({ ok: true, app: "ironlog-api" });
      const user = await auth(req, env);
      if (!user) return json({ error: "auth" }, 401);
      const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
      const h = ROUTES[req.method + " " + url.pathname];
      if (!h) return json({ error: "not_found" }, 404);
      return json(await h({ env, user, url, body, db: env.DB }));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "server" }, 500);
    }
  },
};

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = msg => { throw new HttpError(400, msg); };

// ---------- Telegram initData ----------
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? new TextEncoder().encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");

export async function checkInitData(initData, botToken, now = Date.now() / 1000) {
  if (!initData || !botToken) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash) return null;
  p.delete("hash");
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + "=" + v).join("\n");
  const secret = await hmac("WebAppData", botToken);
  const calc = hex(await hmac(secret, dcs));
  if (calc.length !== hash.length) return null;
  let diff = 0;
  for (let i = 0; i < calc.length; i++) diff |= calc.charCodeAt(i) ^ hash.charCodeAt(i);
  if (diff) return null;
  const date = +p.get("auth_date");
  if (!date || now - date > MAX_AGE) return null;
  try {
    const u = JSON.parse(p.get("user") || "null");
    if (!u || !u.id) return null;
    return u;
  } catch (e) { return null; }
}

async function auth(req, env) {
  const a = req.headers.get("Authorization") || "";
  if (!a.startsWith("tma ")) return null;
  const u = await checkInitData(a.slice(4), env.BOT_TOKEN);
  if (!u) return null;
  const name = clean([u.first_name, u.last_name ? u.last_name[0] + "." : ""].filter(Boolean).join(" "), 40) || "Атлет";
  return { id: u.id, name, username: u.username || null };
}

const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);
const num = (v, lo, hi) => { const x = +v; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo; };

async function touch(db, user) {
  const now = Date.now();
  await db.prepare("INSERT INTO users (id, name, username, created, seen) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(id) DO UPDATE SET name = ?2, username = ?3, seen = ?4")
    .bind(user.id, user.name, user.username, now).run();
}

async function memberOf(db, userId, groupId) {
  const r = await db.prepare("SELECT g.id, g.name, g.code FROM groups g JOIN members m ON m.group_id = g.id WHERE g.id = ? AND m.user_id = ?").bind(groupId, userId).first();
  if (!r) throw new HttpError(403, "not_member");
  return r;
}

function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map(x => CODE_ABC[x % CODE_ABC.length]).join("");
}

async function myGroups(db, userId) {
  const { results } = await db.prepare(
    "SELECT g.id, g.name, g.code, g.owner, (SELECT COUNT(*) FROM members x WHERE x.group_id = g.id) AS n FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY m.joined"
  ).bind(userId).all();
  return results;
}

async function join(db, user, code) {
  const g = await db.prepare("SELECT id FROM groups WHERE code = ?").bind(code).first();
  if (!g) bad("no_group");
  const c = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE group_id = ?").bind(g.id).first();
  if (c.n >= MAX_MEMBERS) bad("group_full");
  const mine = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE user_id = ?").bind(user.id).first();
  const already = await db.prepare("SELECT 1 FROM members WHERE group_id = ? AND user_id = ?").bind(g.id, user.id).first();
  if (!already && mine.n >= MAX_GROUPS) bad("too_many_groups");
  await db.prepare("INSERT OR IGNORE INTO members (group_id, user_id, joined) VALUES (?, ?, ?)").bind(g.id, user.id, Date.now()).run();
  return g.id;
}

function range(url) {
  const from = +url.searchParams.get("from"), to = +url.searchParams.get("to");
  if (!isFinite(from) || !isFinite(to) || to <= from || to - from > 32 * 864e5) bad("range");
  return [from, to];
}

// ---------- routes ----------
const ROUTES = {
  "GET /me": async ({ db, user }) => {
    await touch(db, user);
    return { user, groups: await myGroups(db, user.id) };
  },

  "POST /groups": async ({ db, user, body }) => {
    await touch(db, user);
    const name = clean(body.name, 32) || "Команда";
    const mine = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE user_id = ?").bind(user.id).first();
    if (mine.n >= MAX_GROUPS) bad("too_many_groups");
    let id = null;
    for (let i = 0; i < 5 && !id; i++) {
      const r = await db.prepare("INSERT OR IGNORE INTO groups (code, name, owner, created) VALUES (?, ?, ?, ?) RETURNING id").bind(newCode(), name, user.id, Date.now()).first();
      if (r) id = r.id;
    }
    if (!id) throw new Error("code collision");
    await db.prepare("INSERT INTO members (group_id, user_id, joined) VALUES (?, ?, ?)").bind(id, user.id, Date.now()).run();
    return { id, groups: await myGroups(db, user.id) };
  },

  "POST /groups/join": async ({ db, user, body }) => {
    await touch(db, user);
    const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 6) bad("no_group");
    const id = await join(db, user, code);
    return { id, groups: await myGroups(db, user.id) };
  },

  "POST /groups/leave": async ({ db, user, body }) => {
    const id = +body.id;
    await db.prepare("DELETE FROM members WHERE group_id = ? AND user_id = ?").bind(id, user.id).run();
    const left = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE group_id = ?").bind(id).first();
    if (!left.n) await db.prepare("DELETE FROM groups WHERE id = ?").bind(id).run();
    return { groups: await myGroups(db, user.id) };
  },

  // Клиент присылает свои тренировки и рекорды начиная с `from` — сервер заменяет всё, что у него есть с этого момента.
  "POST /sync": async ({ db, user, body }) => {
    await touch(db, user);
    const from = num(body.from, 0, Date.now() + 864e5);
    if (Date.now() - from > 100 * 864e5) bad("from_too_old");
    const ws = Array.isArray(body.workouts) ? body.workouts.slice(0, 300) : [];
    const rs = Array.isArray(body.records) ? body.records.slice(0, 500) : [];
    const st = [
      db.prepare("DELETE FROM workouts WHERE user_id = ? AND t >= ?").bind(user.id, from),
      db.prepare("DELETE FROM records WHERE user_id = ? AND t >= ?").bind(user.id, from),
    ];
    const wIns = db.prepare("INSERT OR REPLACE INTO workouts (user_id, t, name, sets, vol, dur, prs) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const w of ws) {
      const t = Math.round(num(w.t, 0, Date.now() + 864e5));
      if (t < from) continue;
      st.push(wIns.bind(user.id, t, clean(w.n, 40) || "Тренировка", Math.round(num(w.sets, 0, 200)), Math.round(num(w.vol, 0, 200000)), w.dur ? Math.round(num(w.dur, 0, 600)) : null, Math.round(num(w.prs, 0, 50))));
    }
    const rIns = db.prepare("INSERT OR REPLACE INTO records (user_id, t, ex, w, r, e, d) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const r of rs) {
      const t = Math.round(num(r.t, 0, Date.now() + 864e5));
      const ex = clean(r.ex, 60);
      if (t < from || !ex) continue;
      st.push(rIns.bind(user.id, t, ex, num(r.w, 0, 1000), Math.round(num(r.r, 0, 1000)), num(r.e, 0, 2000), num(r.d, 0, 1000)));
    }
    await db.batch(st);
    return { ok: true, workouts: st.length };
  },

  // Таблица месяца: все участники, даже без тренировок.
  "GET /board": async ({ db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group"));
    const [from, to] = range(url);
    const { results } = await db.prepare(`
      SELECT u.id, u.name,
        (SELECT COUNT(*) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS workouts,
        (SELECT COALESCE(SUM(vol), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS vol,
        (SELECT COALESCE(SUM(sets), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS sets,
        (SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.t >= ?2 AND r.t < ?3) AS records,
        (SELECT MAX(t) FROM workouts w WHERE w.user_id = u.id) AS last
      FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?1`).bind(g.id, from, to).all();
    const rows = results.map(r => ({ ...r, vol: Math.round(r.vol), me: r.id === user.id, pts: r.workouts * PTS.workout + r.records * PTS.record + Math.floor(r.vol / 1000) * PTS.tonne }));
    rows.sort((a, b) => b.pts - a.pts || b.workouts - a.workouts || b.vol - a.vol);
    rows.forEach(r => delete r.id);
    return { group: g, from, to, pts: PTS, rows };
  },

  // Лента рекордов команды.
  "GET /feed": async ({ db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group"));
    const since = Date.now() - 60 * 864e5;
    const { results } = await db.prepare(`
      SELECT u.name, r.user_id = ?3 AS me, r.t, r.ex, r.w, r.r, r.d
      FROM records r JOIN members m ON m.user_id = r.user_id AND m.group_id = ?1 JOIN users u ON u.id = r.user_id
      WHERE r.t >= ?2 ORDER BY r.t DESC, r.e DESC LIMIT 60`).bind(g.id, since, user.id).all();
    return { group: g, items: results.map(x => ({ ...x, me: !!x.me })) };
  },
};
