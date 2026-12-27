// Hashmark API — Cloudflare Worker + D1
// 1) API для Mini App: вход по подписи Telegram initData, команды, таблица месяца, лента рекордов.
// 2) Бот @IronGymLog_bot: команды /start /top /records /me /remind (webhook /tg).
// 3) Уведомления: рекорды друзей сразу, напоминание в день зала, итоги месяца 1-го числа (cron каждый час).

const ORIGINS = ["https://mrgamefun.github.io"];
const APP_LINK = "https://t.me/IronGymLog_bot/app";
const MAX_AGE = 7 * 86400;
const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_GROUPS = 5, MAX_MEMBERS = 30;
// очки: новые приложения присылают pts за каждую тренировку (до PTS_MAX); у старых — прежняя формула по строке
const PTS = { workout: 10, record: 5, tonne: 1 };
const PTS_MAX = 40;
const PTS_SQL = `CASE WHEN w.pts IS NULL THEN ${PTS.workout} + w.prs * ${PTS.record} + w.vol / 1000.0 * ${PTS.tonne} ELSE MIN(w.pts, ${PTS_MAX}) END`;
const REACTS = ["🔥", "💪", "👏"];
const BACKUP_MAX = 1500000;
const FEEDBACK_MAX = 2000, FEEDBACK_PER_DAY = 5;
const SESSION_TTL = 5 * 3600e3;
// Сезоны = времена года (зима дек–фев …). Ранг — по очкам за сезон (та же формула, что в таблице месяца).
const RANKS = [
  { name: "Бронза", icon: "🥉", min: 0 }, { name: "Серебро", icon: "🥈", min: 120 }, { name: "Золото", icon: "🥇", min: 260 },
  { name: "Платина", icon: "💠", min: 420 }, { name: "Алмаз", icon: "💎", min: 600 },
];
const SEASON_NAMES = ["Зима", "Весна", "Лето", "Осень"];
// звания прокачки — те же, что в приложении (каждые 5 уровней)
const RPG_TITLES = ["Новичок", "Завсегдатай", "Атлет", "Железный", "Ветеран", "Легенда зала"];
const rpgTitle = l => RPG_TITLES[Math.min(RPG_TITLES.length - 1, Math.floor((l - 1) / 5))];
const rankOf = p => { let i = 0; RANKS.forEach((r, k) => { if (p >= r.min) i = k; }); return i; };
// сезон, в который попадает момент now (shift — сдвиг на N сезонов)
export function seasonOf(now, tz = DEF_TZ, shift = 0) {
  const l = new Date(now + tz * 60000), m = l.getUTCMonth();
  const startAbs = l.getUTCFullYear() * 12 + m - ((m + 1) % 3) + shift * 3;
  const sy = Math.floor(startAbs / 12), sm = startAbs - sy * 12;
  const qi = sm === 11 ? 0 : sm === 2 ? 1 : sm === 5 ? 2 : 3;
  const from = Date.UTC(sy, sm, 1) - tz * 60000, to = Date.UTC(sy, sm + 3, 1) - tz * 60000;
  const name = SEASON_NAMES[qi] + " " + (qi === 0 ? sy + "/" + String((sy + 1) % 100).padStart(2, "0") : sy);
  return { from, to, name, key: sy + "-" + (sm + 1) };
}
async function seasonPoints(db, from, to) {
  const { results } = await db.prepare(`
    SELECT u.id, u.name,
      (SELECT COUNT(*) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?1 AND w.t < ?2) AS workouts,
      (SELECT COALESCE(SUM(vol), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?1 AND w.t < ?2) AS vol,
      (SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.t >= ?1 AND r.t < ?2) AS records,
      (SELECT COALESCE(SUM(${PTS_SQL}), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?1 AND w.t < ?2) AS pts
    FROM users u`).bind(from, to).all();
  const m = new Map();
  results.forEach(r => { const pts = Math.round(r.pts); m.set(r.id, { ...r, pts, rank: rankOf(pts) }); });
  return m;
}
async function seasonView(db, gid, meId, tz, now = Date.now()) {
  const se = seasonOf(now, tz), pts = await seasonPoints(db, se.from, se.to);
  const { results: mem } = await db.prepare("SELECT user_id FROM members WHERE group_id = ?").bind(gid).all();
  const { results: past } = await db.prepare("SELECT s.user_id, s.rank, s.season FROM season_results s WHERE s.season = ?").bind(seasonOf(now, tz, -1).key).all();
  const pastBy = new Map(past.map(x => [x.user_id, x.rank]));
  const rows = mem.map(x => pts.get(x.user_id)).filter(Boolean).map(r => ({ name: r.name, pts: r.pts, workouts: r.workouts, vol: Math.round(r.vol), records: r.records, rank: r.rank, last: pastBy.has(r.id) ? pastBy.get(r.id) : null, me: r.id === meId, uid: r.id }));
  rows.sort((a, b) => b.pts - a.pts || b.workouts - a.workouts);
  const me = pts.get(meId) || { pts: 0, rank: 0 };
  const league = [...pts.values()].filter(r => r.rank === me.rank && r.pts > 0).sort((a, b) => b.pts - a.pts);
  const pos = league.findIndex(r => r.id === meId);
  const next = RANKS[me.rank + 1];
  return {
    season: { name: se.name, from: se.from, to: se.to, daysLeft: Math.max(0, Math.ceil((se.to - now) / 864e5)) },
    ranks: RANKS, rows,
    me: { pts: me.pts, rank: me.rank, next: next ? next.min : null, toNext: next ? next.min - me.pts : 0, leaguePos: pos >= 0 ? pos + 1 : null, leagueSize: league.length },
  };
}
const DEF_TZ = 300; // UTC+5, Павлодар
const dayKey = t => new Date(t + DEF_TZ * 60000).toISOString().slice(0, 10);
const REMIND_HOUR = 10, SUMMARY_HOUR = 10;
const LAPSE_DAYS = 5;
const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const MONTHS_G = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MONTHS_P = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];

export default {
  async fetch(req, env, ctx) {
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
      if (url.pathname === "/tg" && req.method === "POST") {
        if (req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== await hookSecret(env)) return json({ error: "auth" }, 401);
        const upd = await req.json().catch(() => null);
        if (upd) ctx.waitUntil(onUpdate(env, upd, url.origin).catch(e => console.error("update", e)));
        return json({ ok: true });
      }
      const cm = /^\/card\/([A-Za-z0-9]{16})\.jpg$/.exec(url.pathname);
      if (cm && req.method === "GET") {
        const r = await env.DB.prepare("SELECT data FROM cards WHERE id = ?").bind(cm[1]).first();
        if (!r) return new Response("not found", { status: 404, headers: cors });
        return new Response(new Uint8Array(r.data), { headers: { ...cors, "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
      }
      const am = /^\/av\/(\d{1,15})\/([0-9a-f]{16})\.jpg$/.exec(url.pathname);
      if (am && req.method === "GET") return await avatar(env, ctx, req, +am[1], am[2], cors);
      if (url.pathname === "/__cron" && env.DEV === "1") { await runCron(env, +url.searchParams.get("now") || Date.now()); return json({ ok: true }); }
      const user = await auth(req, env);
      if (!user) return json({ error: "auth" }, 401);
      const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
      const h = ROUTES[req.method + " " + url.pathname];
      if (!h) return json({ error: "not_found" }, 404);
      return json(await h({ env, ctx, user, url, body, db: env.DB }));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "server" }, 500);
    }
  },
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(runCron(env, ev.scheduledTime || Date.now()));
  },
};

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = msg => { throw new HttpError(400, msg); };

// ---------- crypto ----------
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? new TextEncoder().encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
// ---------- аватарки: фото профиля Telegram через сервер (токен бота наружу не уходит) ----------
// Ссылка подписана, чтобы нельзя было перебирать чужие id.
async function avSig(env, id) { return hex(await hmac("ironlog-avatar:" + (env.BOT_TOKEN || ""), String(id))).slice(0, 16); }
async function avUrl(env, origin, id) { return origin + "/av/" + id + "/" + await avSig(env, id) + ".jpg"; }
async function avatar(env, ctx, req, id, sig, cors) {
  if (sig !== await avSig(env, id)) return new Response("bad", { status: 403, headers: cors });
  const cache = caches.default, key = new Request(new URL(req.url).origin + "/av/" + id + "/" + sig + ".jpg");
  const hit = await cache.match(key);
  if (hit) return hit;
  const none = () => new Response("none", { status: 404, headers: { ...cors, "Cache-Control": "public, max-age=21600" } });
  const ph = await tg(env, "getUserProfilePhotos", { user_id: id, limit: 1 });
  const sizes = ph.ok && ph.result && ph.result.photos && ph.result.photos[0];
  if (!sizes || !sizes.length) { const r = none(); ctx.waitUntil(cache.put(key, r.clone())); return r; }
  const pick = sizes.find(x => x.width >= 160) || sizes[sizes.length - 1];
  const f = await tg(env, "getFile", { file_id: pick.file_id });
  if (!f.ok || !f.result || !f.result.file_path) return none();
  const img = await fetch((env.TG_API || "https://api.telegram.org") + "/file/bot" + env.BOT_TOKEN + "/" + f.result.file_path);
  if (!img.ok) return none();
  const r = new Response(await img.arrayBuffer(), { headers: { ...cors, "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
  ctx.waitUntil(cache.put(key, r.clone()));
  return r;
}

// Секрет вебхука выводится из токена бота — тот же расчёт делает GitHub Actions при регистрации вебхука.
export async function hookSecret(env) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ironlog-webhook:" + (env.BOT_TOKEN || "")));
  return hex(new Uint8Array(d)).slice(0, 40);
}

export async function checkInitData(initData, botToken, now = Date.now() / 1000) {
  if (!initData || !botToken) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash) return null;
  p.delete("hash");
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + "=" + v).join("\n");
  const calc = hex(await hmac(await hmac("WebAppData", botToken), dcs));
  if (calc.length !== hash.length) return null;
  let diff = 0;
  for (let i = 0; i < calc.length; i++) diff |= calc.charCodeAt(i) ^ hash.charCodeAt(i);
  if (diff) return null;
  const date = +p.get("auth_date");
  if (!date || now - date > MAX_AGE) return null;
  try {
    const u = JSON.parse(p.get("user") || "null");
    return u && u.id ? u : null;
  } catch (e) { return null; }
}

const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);
const num = (v, lo, hi) => { const x = +v; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo; };
const tgName = u => clean([u.first_name, u.last_name ? u.last_name[0] + "." : ""].filter(Boolean).join(" "), 40) || "Атлет";
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const kg = v => (Math.round(v * 10) / 10).toString().replace(".", ",");
const tons = v => v >= 1000 ? kg(v / 1000) + " т" : Math.round(v) + " кг";
const plural = (n, a, b, c) => { const x = n % 10, y = n % 100; return (x === 1 && y !== 11) ? a : (x >= 2 && x <= 4 && (y < 12 || y > 14)) ? b : c; };
const pts = n => n + " " + plural(n, "очко", "очка", "очков");
const pts_ = pts;

async function auth(req, env) {
  const a = req.headers.get("Authorization") || "";
  if (!a.startsWith("tma ")) return null;
  const u = await checkInitData(a.slice(4), env.BOT_TOKEN);
  return u ? { id: u.id, name: tgName(u), username: u.username || null } : null;
}

async function touch(db, user, extra = {}) {
  const now = Date.now();
  await db.prepare("INSERT INTO users (id, name, username, created, seen) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(id) DO UPDATE SET name = ?2, username = ?3, seen = ?4")
    .bind(user.id, user.name, user.username, now).run();
  if (extra.bot !== undefined) await db.prepare("UPDATE users SET bot = ? WHERE id = ?").bind(extra.bot, user.id).run();
}

async function memberOf(db, userId, groupId) {
  const r = await db.prepare("SELECT g.id, g.name, g.code, g.owner FROM groups g JOIN members m ON m.group_id = g.id WHERE g.id = ? AND m.user_id = ?").bind(groupId, userId).first();
  if (!r) throw new HttpError(403, "not_member");
  return r;
}
async function sha(t) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].slice(0, 12).map(x => x.toString(16).padStart(2, "0")).join(""); }
function newCode() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map(x => CODE_ABC[x % CODE_ABC.length]).join("");
}
async function myGroups(db, userId) {
  const { results } = await db.prepare(
    "SELECT g.id, g.name, g.code, g.owner, (SELECT COUNT(*) FROM members x WHERE x.group_id = g.id) AS n FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY m.joined"
  ).bind(userId).all();
  return results;
}
async function join(db, user, code) {
  const g = await db.prepare("SELECT id, name FROM groups WHERE code = ?").bind(code).first();
  if (!g) bad("no_group");
  const c = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE group_id = ?").bind(g.id).first();
  if (c.n >= MAX_MEMBERS) bad("group_full");
  const already = await db.prepare("SELECT 1 FROM members WHERE group_id = ? AND user_id = ?").bind(g.id, user.id).first();
  if (already) return { id: g.id, fresh: false, name: g.name };
  const mine = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE user_id = ?").bind(user.id).first();
  if (mine.n >= MAX_GROUPS) bad("too_many_groups");
  await db.prepare("INSERT OR IGNORE INTO members (group_id, user_id, joined) VALUES (?, ?, ?)").bind(g.id, user.id, Date.now()).run();
  return { id: g.id, fresh: true, name: g.name };
}
function range(url) {
  const from = +url.searchParams.get("from"), to = +url.searchParams.get("to");
  if (!isFinite(from) || !isFinite(to) || to <= from || to - from > 32 * 864e5) bad("range");
  return [from, to];
}

// Таблица месяца: все участники, даже без тренировок.
const LIVE_TTL = 40 * 60000; // нет отметок 40 минут — значит ушёл из зала
// командная неделя: каждый активный участник сделал WEEK_NEED тренировок с понедельника по воскресенье (UTC+5)
const WEEK_NEED = 2;
const weekStart = (now, tz) => { const l = new Date(now + tz * 60000); return Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - (l.getUTCDay() + 6) % 7) - tz * 60000; };
async function teamWeek(db, gid, now, tz = DEF_TZ) {
  const w0 = weekStart(now, tz), W = 7 * 864e5, since = w0 - 12 * W - 28 * 864e5;
  const { results: mem } = await db.prepare("SELECT u.id, u.name FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?").bind(gid).all();
  const { results: ws } = await db.prepare("SELECT w.user_id, w.t FROM workouts w JOIN members m ON m.user_id = w.user_id AND m.group_id = ? WHERE w.t >= ?").bind(gid, since).all();
  const by = new Map(mem.map(m => [m.id, []])); ws.forEach(x => by.get(x.user_id) && by.get(x.user_id).push(x.t));
  // кто «в игре» на неделе: тренировался за 4 недели до неё или на ней самой — заброшенный аккаунт не тянет команду вниз
  const weekOf = from => {
    const to = from + W, act = mem.filter(m => by.get(m.id).some(t => t >= from - 28 * 864e5 && t < to));
    const cnt = act.map(m => ({ name: m.name, n: by.get(m.id).filter(t => t >= from && t < to).length }));
    return { total: cnt.length, done: cnt.filter(c => c.n >= WEEK_NEED).length, left: cnt.filter(c => c.n < WEEK_NEED).map(c => ({ name: c.name, n: c.n })) };
  };
  const cur = weekOf(w0), closed = c => c.total >= 2 && c.done === c.total;
  let streak = 0;
  for (let k = 1; k <= 12; k++) { if (closed(weekOf(w0 - k * W))) streak++; else break; }
  return { need: WEEK_NEED, ...cur, closed: closed(cur), streak: streak + (closed(cur) ? 1 : 0), prev: streak, ends: w0 + W };
}
async function boardRows(db, gid, from, to, meId) {
  const { results } = await db.prepare(`
    SELECT u.id, u.name,
      (SELECT COUNT(*) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS workouts,
      (SELECT COALESCE(SUM(vol), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS vol,
      (SELECT COALESCE(SUM(sets), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS sets,
      (SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.t >= ?2 AND r.t < ?3) AS records,
      (SELECT MAX(t) FROM workouts w WHERE w.user_id = u.id) AS last,
      (SELECT COALESCE(SUM(${PTS_SQL}), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS pts,
      u.live_t, u.live_n, u.lvl
    FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?1`).bind(gid, from, to).all();
  const now = Date.now();
  const rows = results.map(r => {
    const { live_t, live_n, ...x } = r;
    return { ...x, vol: Math.round(r.vol), me: r.id === meId, pts: Math.round(r.pts), live: live_t && now - live_t < LIVE_TTL ? { n: live_n || "", m: Math.max(0, Math.round((now - live_t) / 60000)) } : null };
  });
  rows.sort((a, b) => b.pts - a.pts || b.workouts - a.workouts || b.vol - a.vol);
  return rows;
}
async function feedRows(db, gid, meId, limit = 60) {
  const since = Date.now() - 60 * 864e5;
  const { results } = await db.prepare(`
    SELECT u.name, r.user_id AS uid, r.user_id = ?3 AS me, r.t, r.ex, r.w, r.r, r.d
    FROM records r JOIN members m ON m.user_id = r.user_id AND m.group_id = ?1 JOIN users u ON u.id = r.user_id
    WHERE r.t >= ?2 ORDER BY r.t DESC, r.e DESC LIMIT ?4`).bind(gid, since, meId, limit).all();
  const { results: rx } = await db.prepare(`
    SELECT x.author, x.t, x.k, x.user_id FROM reactions x JOIN members m ON m.user_id = x.author AND m.group_id = ?1 WHERE x.t >= ?2`).bind(gid, since).all();
  const by = {};
  rx.forEach(x => { const key = x.author + ":" + x.t, o = by[key] || (by[key] = { c: [0, 0, 0], mine: -1 }); if (o.c[x.k] !== undefined) o.c[x.k]++; if (x.user_id === meId) o.mine = x.k; });
  return results.map(x => { const o = by[x.uid + ":" + x.t] || { c: [0, 0, 0], mine: -1 }; return { ...x, me: !!x.me, rx: o.c, mine: o.mine }; });
}

// Реакция на рекорд (одна на человека, повторное нажатие той же — снимает). Автору — сообщение от бота.
async function react(env, reactor, author, t, k) {
  const db = env.DB;
  if (reactor.id === author) return { error: "own" };
  const shared = await db.prepare("SELECT 1 FROM members a JOIN members b ON a.group_id = b.group_id WHERE a.user_id = ? AND b.user_id = ?").bind(reactor.id, author).first();
  if (!shared) return { error: "not_member" };
  const { results: recs } = await db.prepare("SELECT ex, w, r, d FROM records WHERE user_id = ? AND t = ? ORDER BY d DESC").bind(author, t).all();
  if (!recs.length) return { error: "no_record" };
  const prev = await db.prepare("SELECT k FROM reactions WHERE author = ? AND t = ? AND user_id = ?").bind(author, t, reactor.id).first();
  let mine = k;
  if (prev && prev.k === k) { await db.prepare("DELETE FROM reactions WHERE author = ? AND t = ? AND user_id = ?").bind(author, t, reactor.id).run(); mine = -1; }
  else await db.prepare("INSERT OR REPLACE INTO reactions (author, t, user_id, k, at) VALUES (?, ?, ?, ?, ?)").bind(author, t, reactor.id, k, Date.now()).run();
  const { results: cs } = await db.prepare("SELECT k, COUNT(*) AS n FROM reactions WHERE author = ? AND t = ? GROUP BY k").bind(author, t).all();
  const counts = [0, 0, 0]; cs.forEach(x => { if (counts[x.k] !== undefined) counts[x.k] = x.n; });
  if (!prev && mine >= 0) {
    const a = await db.prepare("SELECT bot FROM users WHERE id = ?").bind(author).first();
    const top = recs[0];
    if (a && a.bot) await send(env, author, REACTS[k] + " <b>" + esc(reactor.name) + "</b> оценил " + (recs.length > 1 ? "твои рекорды" : "твой рекорд") + ": " + esc(top.ex) + " — " + kg(top.w) + " кг × " + top.r + (recs.length > 1 ? " и ещё " + (recs.length - 1) : ""), false);
  }
  return { counts, mine };
}
const reactKb = (author, t, counts) => ({ inline_keyboard: [
  REACTS.map((e, i) => ({ text: e + (counts && counts[i] ? " " + counts[i] : ""), callback_data: "r:" + i + ":" + author + ":" + t })),
  [{ text: "Открыть Hashmark", url: APP_LINK }],
] });

// месяц по местному времени (смещение tz в минутах)
// ---------- командная цель месяца ----------
// Считаются тренировки всех участников за месяц, не больше одной в день на человека.
// Цель по умолчанию — по 8 на каждого, кто тренировался за последние 45 дней (минимум 8); владелец команды может поменять.
const monthKey = mr => mr.y + "-" + String(mr.m + 1).padStart(2, "0");
async function teamGoal(db, gid, mr) {
  const key = monthKey(mr);
  const done = await db.prepare(`SELECT COUNT(*) AS n FROM (SELECT DISTINCT w.user_id, CAST((w.t + COALESCE(u.tz, ${DEF_TZ}) * 60000) / 86400000 AS INTEGER) AS d
    FROM workouts w JOIN members m ON m.user_id = w.user_id AND m.group_id = ?1 JOIN users u ON u.id = w.user_id WHERE w.t >= ?2 AND w.t < ?3)`).bind(gid, mr.from, mr.to).first();
  const set = await db.prepare("SELECT target FROM group_goals WHERE group_id = ? AND month = ?").bind(gid, key).first();
  let target = set && set.target;
  if (!target) {
    const a = await db.prepare("SELECT COUNT(DISTINCT w.user_id) AS n FROM workouts w JOIN members m ON m.user_id = w.user_id AND m.group_id = ?1 WHERE w.t >= ?2").bind(gid, mr.from - 45 * 864e5).first();
    target = Math.max(8, 8 * (a.n || 0));
  }
  return { month: key, target, done: done.n, custom: !!(set && set.target) };
}
function goalLine(g) {
  const p = Math.min(1, g.done / g.target), bar = "▰".repeat(Math.round(p * 10)) + "▱".repeat(10 - Math.round(p * 10));
  return "🎯 Цель команды: <b>" + g.done + " из " + g.target + "</b> " + plural(g.target, "тренировки", "тренировок", "тренировок") + "\n" + bar + (g.done >= g.target ? " выполнено!" : "");
}
async function checkGoals(env, user, tz) {
  const db = env.DB, mr = monthRange(Date.now(), tz == null ? DEF_TZ : tz);
  const { results: gs } = await db.prepare("SELECT g.id, g.name FROM members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ?").bind(user.id).all();
  for (const g of gs) {
    const goal = await teamGoal(db, g.id, mr);
    const k = "goal:" + g.id + ":" + goal.month;
    if (goal.done >= goal.target) {
      if (await once(db, k + ":100")) await notifyTeam(env, g.id, 0, "🎯🔥 <b>" + esc(g.name) + "</b> закрыли цель месяца: " + goal.done + " " + plural(goal.done, "тренировка", "тренировки", "тренировок") + " на всех! Последнюю принёс <b>" + esc(user.name) + "</b>.");
    } else if (goal.done * 2 >= goal.target && goal.target >= 8) {
      if (await once(db, k + ":50")) await notifyTeam(env, g.id, 0, "🎯 <b>" + esc(g.name) + "</b>: половина цели месяца позади — " + goal.done + " из " + goal.target + ". Каждая тренировка любого из вас идёт в общий счёт.");
    }
  }
}

function monthRange(now, tz, shift = 0) {
  const l = new Date(now + tz * 60000);
  const y = l.getUTCFullYear(), m = l.getUTCMonth() + shift;
  const from = Date.UTC(y, m, 1) - tz * 60000, to = Date.UTC(y, m + 1, 1) - tz * 60000;
  return { from, to, m: new Date(Date.UTC(y, m, 1)).getUTCMonth(), y: new Date(Date.UTC(y, m, 1)).getUTCFullYear() };
}

// ---------- API для приложения ----------
const ROUTES = {
  "GET /me": async ({ db, user }) => {
    await touch(db, user);
    // аналитика: один визит на человека в день (день по времени Павлодара)
    await db.prepare("INSERT OR IGNORE INTO visits (user_id, day) VALUES (?, ?)").bind(user.id, dayKey(Date.now())).run();
    const p = await db.prepare("SELECT premium_until FROM users WHERE id = ?").bind(user.id).first();
    const until = p && p.premium_until || 0;
    return { user, groups: await myGroups(db, user.id), premium: until > Date.now(), premiumUntil: until || null };
  },

  // Отзыв или сообщение о проблеме из приложения: сохраняем и пересылаем владельцу в Telegram
  "POST /feedback": async ({ env, db, user, body }) => {
    await touch(db, user);
    const text = typeof body.text === "string" ? body.text.trim().slice(0, FEEDBACK_MAX) : "";
    if (text.length < 3) bad("empty");
    const day = await db.prepare("SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND t > ?").bind(user.id, Date.now() - 864e5).first();
    if (day.n >= FEEDBACK_PER_DAY) bad("too_many");
    const t = Date.now();
    await db.prepare("INSERT INTO feedback (user_id, text, t) VALUES (?, ?, ?)").bind(user.id, text, t).run();
    const admin = await adminId(env, db);
    if (admin) await tg(env, "sendMessage", { chat_id: admin, parse_mode: "HTML", disable_web_page_preview: true,
      text: "💬 <b>Отзыв</b> от " + esc(user.name) + (user.username ? " (@" + esc(user.username) + ")" : "") + "\n\n" + esc(text) }).catch(e => console.error(e));
    return { ok: true, t };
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

  // ---- поделиться программой: только названия тренировок и упражнений со схемами, без весов и истории ----
  "POST /plan": async ({ db, user, body }) => {
    await touch(db, user);
    const pc = (v, n) => clean(v, n).replace(/[<>"'`&\\]/g, ""); // имена из чужой программы попадут в чужое приложение — никакой разметки
    const ws = (Array.isArray(body.plan) ? body.plan : []).slice(0, 14).map(w => ({
      n: pc(w && w.n, 60) || "Тренировка", m: pc(w && w.m, 120),
      e: (Array.isArray(w && w.e) ? w.e : []).slice(0, 25).map(x => [pc(x && x[0], 80), pc(x && x[1], 24)]).filter(x => x[0])
    })).filter(w => w.e.length);
    if (!ws.length) bad("empty_plan");
    const name = pc(body.name, 60) || "Программа", data = JSON.stringify(ws), sig = await sha(name + "\n" + data);
    const old = await db.prepare("SELECT code FROM shared_plans WHERE owner = ? AND sig = ?").bind(user.id, sig).first();
    let code = old && old.code;
    if (!code) {
      code = "P" + newCode() + newCode().slice(0, 2);
      await db.prepare("INSERT INTO shared_plans (code, owner, name, data, sig, created) VALUES (?, ?, ?, ?, ?, ?)").bind(code, user.id, name, data, sig, Date.now()).run();
    }
    return { code, link: APP_LINK + "?startapp=p_" + code };
  },
  "POST /plan/get": async ({ db, user, body }) => {
    const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const r = await db.prepare("SELECT p.code, p.name, p.data, p.takes, p.owner, u.name AS author FROM shared_plans p LEFT JOIN users u ON u.id = p.owner WHERE p.code = ?").bind(code).first();
    if (!r) bad("no_plan");
    return { code: r.code, name: r.name, author: r.author || "", mine: r.owner === user.id, takes: r.takes, plan: JSON.parse(r.data) };
  },
  "POST /plan/take": async ({ env, ctx, db, user, body }) => {
    await touch(db, user);
    const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const r = await db.prepare("SELECT owner, name FROM shared_plans WHERE code = ?").bind(code).first();
    if (!r) bad("no_plan");
    if (r.owner !== user.id && await once(db, "take:" + code + ":" + user.id)) {
      await db.prepare("UPDATE shared_plans SET takes = takes + 1 WHERE code = ?").bind(code).run();
      ctx.waitUntil(send(env, r.owner, "📋 <b>" + esc(user.name) + "</b> взял твою программу «" + esc(r.name) + "».", false).catch(() => {}));
    }
    return { ok: true };
  },

  "POST /groups/join": async ({ env, ctx, db, user, body }) => {
    await touch(db, user);
    const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 6) bad("no_group");
    const j = await join(db, user, code);
    if (j.fresh) ctx.waitUntil(notifyTeam(env, j.id, user.id, "👋 <b>" + esc(user.name) + "</b> теперь в команде «" + esc(j.name) + "». Борьба за месяц стала жёстче.").catch(e => console.error(e)));
    return { id: j.id, groups: await myGroups(db, user.id) };
  },

  "POST /groups/leave": async ({ db, user, body }) => {
    const id = +body.id;
    await db.prepare("DELETE FROM members WHERE group_id = ? AND user_id = ?").bind(id, user.id).run();
    const left = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE group_id = ?").bind(id).first();
    if (!left.n) await db.batch([db.prepare("DELETE FROM groups WHERE id = ?").bind(id), db.prepare("DELETE FROM team_chats WHERE group_id = ?").bind(id)]);
    return { groups: await myGroups(db, user.id) };
  },

  // Создатель команды видит список участников и может убрать человека. Тренировки убранного остаются у него.
  "POST /groups/members": async ({ db, user, body }) => {
    const g = await memberOf(db, user.id, +body.id);
    if (g.owner !== user.id) throw new HttpError(403, "not_owner");
    const { results } = await db.prepare("SELECT u.id AS k, u.name FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.user_id != ? ORDER BY m.joined").bind(g.id, user.id).all();
    return { members: results };
  },
  "POST /groups/kick": async ({ env, ctx, db, user, body }) => {
    const g = await memberOf(db, user.id, +body.id);
    if (g.owner !== user.id) throw new HttpError(403, "not_owner");
    const uid = +body.uid;
    if (!uid || uid === user.id) bad("self");
    const r = await db.prepare("DELETE FROM members WHERE group_id = ? AND user_id = ?").bind(g.id, uid).run();
    if (!r.meta.changes) bad("no_member");
    ctx.waitUntil(send(env, uid, "Тебя убрали из команды «" + esc(g.name) + "». Твои тренировки и рекорды остались у тебя в приложении.", false).catch(() => {}));
    return { groups: await myGroups(db, user.id) };
  },

  // Клиент присылает тренировки и рекорды начиная с `from` — сервер заменяет всё, что у него есть с этого момента.
  "POST /sync": async ({ env, ctx, db, user, body }) => {
    await touch(db, user);
    const now = Date.now();
    const from = num(body.from, 0, now + 864e5);
    if (now - from > 100 * 864e5) bad("from_too_old");
    const ws = Array.isArray(body.workouts) ? body.workouts.slice(0, 300) : [];
    const rs = Array.isArray(body.records) ? body.records.slice(0, 500) : [];
    // что уже было — чтобы сообщить друзьям только о новых рекордах
    const had = await db.prepare("SELECT (SELECT COUNT(*) FROM workouts WHERE user_id = ?1) + (SELECT COUNT(*) FROM records WHERE user_id = ?1) AS n, (SELECT lvl FROM users WHERE id = ?1) AS lvl").bind(user.id).first();
    const { results: old } = await db.prepare("SELECT t, ex FROM records WHERE user_id = ? AND t >= ?").bind(user.id, from).all();
    const oldKeys = new Set(old.map(r => r.t + "|" + r.ex));

    const sc = body.sched && typeof body.sched === "object" ? JSON.stringify(cleanSched(body.sched)) : null;
    const st = [
      db.prepare("UPDATE users SET sched = COALESCE(?1, sched), next = COALESCE(?2, next), tz = COALESCE(?3, tz), away = COALESCE(?5, away) WHERE id = ?4").bind(sc, clean(body.next, 60) || null, body.tz == null ? null : Math.round(num(body.tz, -720, 840)), user.id, cleanAway(body.away)),
    ];
    // уровень прокачки: приложение считает его само и присылает вместе с тренировками
    const newLvl = body.rpg && typeof body.rpg === "object" && body.rpg.l != null ? Math.round(num(body.rpg.l, 1, 999)) : null;
    if (body.rpg && typeof body.rpg === "object" && body.rpg.l != null) st.push(db.prepare("UPDATE users SET lvl = ?1, xp = ?2 WHERE id = ?3").bind(Math.round(num(body.rpg.l, 1, 999)), Math.round(num(body.rpg.xp, 0, 1e8)), user.id));
    // слияние, а не замена: телефон со свежей историей и старый ноутбук не затирают друг друга.
    // Удаляем только то, что это устройство само раньше отправило и потом убрало (del), и пересчитываем рекорды тех тренировок, что пришли.
    const del = Array.isArray(body.del) ? [...new Set(body.del.slice(0, 300).map(t => Math.round(num(t, 0, now + 864e5))).filter(t => t >= from))] : [];
    const dW = db.prepare("DELETE FROM workouts WHERE user_id = ? AND t = ?"), dR = db.prepare("DELETE FROM records WHERE user_id = ? AND t = ?");
    for (const t of del) st.push(dW.bind(user.id, t), dR.bind(user.id, t));
    for (const w of ws) { const t = Math.round(num(w.t, 0, now + 864e5)); if (t >= from && !del.includes(t)) st.push(dR.bind(user.id, t)); }
    const wIns = db.prepare("INSERT OR REPLACE INTO workouts (user_id, t, name, sets, vol, dur, prs, pts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const w of ws) {
      const t = Math.round(num(w.t, 0, now + 864e5));
      if (t < from) continue;
      st.push(wIns.bind(user.id, t, clean(w.n, 40) || "Тренировка", Math.round(num(w.sets, 0, 200)), Math.round(num(w.vol, 0, 200000)), w.dur ? Math.round(num(w.dur, 0, 600)) : null, Math.round(num(w.prs, 0, 50)), w.pv >= 2 && w.pts != null ? Math.round(num(w.pts, 0, PTS_MAX)) : null));
    }
    // лучший подход каждого упражнения (для дуэли на упражнение): заменяем у пришедших и удалённых тренировок
    if (Array.isArray(body.tops)) {
      const dT = db.prepare("DELETE FROM tops WHERE user_id = ? AND t = ?"), tIns = db.prepare("INSERT OR REPLACE INTO tops (user_id, t, ex, w, r, e) VALUES (?, ?, ?, ?, ?, ?)");
      for (const t of del) st.push(dT.bind(user.id, t));
      for (const w of ws) { const t = Math.round(num(w.t, 0, now + 864e5)); if (t >= from) st.push(dT.bind(user.id, t)); }
      for (const x of body.tops.slice(0, 1500)) {
        const t = Math.round(num(x && x.t, 0, now + 864e5)), ex = clean(x && x.ex, 60);
        if (t < from || !ex || del.includes(t)) continue;
        st.push(tIns.bind(user.id, t, ex, num(x.w, 0, 1000), Math.round(num(x.r, 0, 1000)), num(x.e, 0, 3000)));
      }
    }
    // командный босс: подходы по плану на эту неделю
    if (body.boss && typeof body.boss === "object" && body.boss.n != null) st.push(db.prepare("UPDATE users SET boss_n = ?, boss_wk = ? WHERE id = ?").bind(Math.round(num(body.boss.n, 0, 300)) || null, weekStart(now, DEF_TZ), user.id));
    const rIns = db.prepare("INSERT OR REPLACE INTO records (user_id, t, ex, w, r, e, d) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const fresh = [];
    for (const r of rs) {
      const t = Math.round(num(r.t, 0, now + 864e5));
      const ex = clean(r.ex, 60);
      if (t < from || !ex) continue;
      const rec = { t, ex, w: num(r.w, 0, 1000), r: Math.round(num(r.r, 0, 1000)), e: num(r.e, 0, 2000), d: num(r.d, 0, 1000) };
      st.push(rIns.bind(user.id, rec.t, rec.ex, rec.w, rec.r, rec.e, rec.d));
      if (had.n > 0 && !oldKeys.has(t + "|" + ex) && now - t < 24 * 3600e3) fresh.push(rec);
    }
    await db.batch(st);
    if (fresh.length) ctx.waitUntil(notifyRecords(env, user, fresh).catch(e => console.error(e)));
    // новый уровень прокачки — команде. Только рост на 1–3 уровня от уже известного: первая синхронизация,
    // восстановление копии или пересчёт формул (скачок) никого не будят.
    if (had.lvl != null && newLvl != null && newLvl > had.lvl && newLvl - had.lvl <= 3) ctx.waitUntil(notifyLevel(env, user, had.lvl, newLvl).catch(e => console.error(e)));
    if (had.n > 0 && ws.some(w => now - w.t < 24 * 3600e3)) ctx.waitUntil(checkTeamBoss(env, user).catch(e => console.error(e)));
    if (had.n > 0 && ws.some(w => now - w.t < 24 * 3600e3)) ctx.waitUntil(checkGoals(env, user, body.tz == null ? null : Math.round(num(body.tz, -720, 840))).catch(e => console.error(e)));
    return { ok: true };
  },

  "GET /board": async ({ env, db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group"));
    const [from, to] = range(url);
    const rows = await boardRows(db, g.id, from, to, user.id);
    for (const r of rows) { r.av = await avUrl(env, url.origin, r.id); delete r.id; }
    const mr = monthRange((from + to) / 2, 0);
    const goal = await teamGoal(db, g.id, { ...mr, from, to });
    goal.owner = g.owner === user.id;
    const week = await teamWeek(db, g.id, Date.now());
    const boss = await teamBoss(db, g.id);
    return { group: g, from, to, pts: PTS, rows, goal, week, boss };
  },

  // владелец команды меняет цель месяца (0 — вернуть цель по умолчанию)
  "POST /goal": async ({ db, user, body }) => {
    const g = await memberOf(db, user.id, +body.group);
    if (g.owner !== user.id) bad("not_owner");
    const mr = monthRange(Date.now(), body.tz == null ? DEF_TZ : Math.round(num(body.tz, -720, 840)));
    const target = Math.round(num(body.target, 0, 300));
    if (!target) await db.prepare("DELETE FROM group_goals WHERE group_id = ? AND month = ?").bind(g.id, monthKey(mr)).run();
    else await db.prepare("INSERT OR REPLACE INTO group_goals (group_id, month, target, set_by) VALUES (?, ?, ?, ?)").bind(g.id, monthKey(mr), Math.max(3, target), user.id).run();
    return { goal: await teamGoal(db, g.id, mr) };
  },

  "POST /react": async ({ env, db, user, body }) => {
    await touch(db, user);
    const k = Math.round(num(body.k, 0, REACTS.length - 1)), author = Math.round(+body.author), t = Math.round(+body.t);
    if (!author || !t) bad("bad_react");
    const r = await react(env, user, author, t, k);
    if (r.error) bad(r.error);
    return r;
  },

  // Полная резервная копия истории (тот же формат, что «Экспорт» в профиле)
  "POST /backup": async ({ db, user, body }) => {
    await touch(db, user);
    const data = typeof body.data === "string" ? body.data : "";
    if (!data || data.length > BACKUP_MAX) bad(data ? "too_big" : "empty");
    let n = 0;
    try { const o = JSON.parse(data); if (!Array.isArray(o.h)) throw 0; n = o.h.length; } catch (e) { bad("bad_data"); }
    const t = Date.now();
    await db.prepare("INSERT INTO backups (user_id, data, n, size, t) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id) DO UPDATE SET data = ?2, n = ?3, size = ?4, t = ?5").bind(user.id, data, n, data.length, t).run();
    return { t, n, size: data.length };
  },
  "GET /backup": async ({ db, user, url }) => {
    const meta = url.searchParams.get("meta") === "1";
    const r = await db.prepare(meta ? "SELECT n, size, t FROM backups WHERE user_id = ?" : "SELECT n, size, t, data FROM backups WHERE user_id = ?").bind(user.id).first();
    return r || { n: 0, t: 0 };
  },

  // Картинка тренировки (рисует приложение) — для сторис и inline-режима бота
  "POST /card": async ({ db, user, url, body }) => {
    await touch(db, user);
    const b64 = typeof body.jpg === "string" ? body.jpg : "";
    if (!b64 || b64.length > 1400000) bad("bad_card");
    let bytes;
    try { const bin = atob(b64); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); } catch (e) { bad("bad_card"); }
    if (bytes[0] !== 0xFF || bytes[1] !== 0xD8) bad("bad_card");
    const t = Math.round(num(body.t, 0, Date.now() + 864e5));
    const old = await db.prepare("SELECT id FROM cards WHERE user_id = ? AND t = ?").bind(user.id, t).first();
    const id = old ? old.id : [...crypto.getRandomValues(new Uint8Array(16))].map(x => CODE_ABC[x % CODE_ABC.length]).join("");
    await db.batch([
      db.prepare("INSERT OR REPLACE INTO cards (id, user_id, t, n, vol, recs, dur, data, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, user.id, t, clean(body.n, 60), Math.round(num(body.vol, 0, 200000)), Math.round(num(body.recs, 0, 50)), Math.round(num(body.dur, 0, 600)), bytes.buffer, Date.now()),
      db.prepare("DELETE FROM cards WHERE user_id = ?1 AND id NOT IN (SELECT id FROM cards WHERE user_id = ?1 ORDER BY created DESC LIMIT 5)").bind(user.id),
    ]);
    return { id, url: url.origin + "/card/" + id + ".jpg" };
  },

  // ---------- совместная тренировка ----------
  // «я в зале»: приложение отмечается при старте тренировки и по ходу подходов; on:false — ушёл
  "POST /live": async ({ db, user, body }) => {
    if (body && body.on) await db.prepare("UPDATE users SET live_t = ?, live_n = ? WHERE id = ?").bind(Date.now(), clean(body.n, 40) || null, user.id).run();
    else await db.prepare("UPDATE users SET live_t = NULL WHERE id = ?").bind(user.id).run();
    return { ok: true };
  },

  "POST /session": async ({ db, user }) => {
    await touch(db, user);
    const cur = await activeSession(db, user.id);
    if (cur) return sessionView(db, cur, user.id);
    let sid = null;
    for (let i = 0; i < 5 && !sid; i++) {
      const r = await db.prepare("INSERT OR IGNORE INTO sessions (code, host, created) VALUES (?, ?, ?) RETURNING id").bind(newCode(), user.id, Date.now()).first();
      if (r) sid = r.id;
    }
    await db.prepare("INSERT INTO session_members (sid, user_id, joined) VALUES (?, ?, ?)").bind(sid, user.id, Date.now()).run();
    return sessionView(db, sid, user.id);
  },
  "POST /session/join": async ({ env, ctx, db, user, body }) => {
    await touch(db, user);
    const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const ses = await db.prepare("SELECT id, host, created FROM sessions WHERE code = ?").bind(code).first();
    if (!ses || Date.now() - ses.created > SESSION_TTL) bad("no_session");
    const cur = await activeSession(db, user.id);
    if (cur && cur !== ses.id) await db.prepare("DELETE FROM session_members WHERE sid = ? AND user_id = ?").bind(cur, user.id).run();
    const n = await db.prepare("SELECT COUNT(*) AS n FROM session_members WHERE sid = ?").bind(ses.id).first();
    const was = await db.prepare("SELECT 1 FROM session_members WHERE sid = ? AND user_id = ?").bind(ses.id, user.id).first();
    if (!was) {
      if (n.n >= 8) bad("session_full");
      await db.prepare("INSERT INTO session_members (sid, user_id, joined) VALUES (?, ?, ?)").bind(ses.id, user.id, Date.now()).run();
      const { results: others } = await db.prepare("SELECT u.id FROM session_members m JOIN users u ON u.id = m.user_id WHERE m.sid = ? AND m.user_id != ? AND u.bot = 1").bind(ses.id, user.id).all();
      ctx.waitUntil((async () => { for (const o of others) await send(env, o.id, "🤝 <b>" + esc(user.name) + "</b> присоединился к совместной тренировке", false); })().catch(e => console.error(e)));
    }
    return sessionView(db, ses.id, user.id);
  },
  "GET /session": async ({ db, user }) => {
    const sid = await activeSession(db, user.id);
    return sid ? sessionView(db, sid, user.id) : { none: true };
  },
  "POST /session/push": async ({ env, ctx, db, user, body }) => {
    const sid = await activeSession(db, user.id, true);
    if (!sid) bad("no_session");
    const st = body.state && typeof body.state === "object" ? body.state : {};
    const recs = cleanRecs(st.recs);
    // rs — сколько секунд отдыха осталось в момент отправки, sn — «подход 2/4» в текущем упражнении, recs — рекорды этой тренировки
    const state = JSON.stringify({ n: clean(st.n, 60), ex: clean(st.ex, 60), last: clean(st.last, 30), sd: Math.round(num(st.sd, 0, 300)), st: Math.round(num(st.st, 0, 300)), vol: Math.round(num(st.vol, 0, 200000)), rec: recs.length || Math.round(num(st.rec, 0, 50)), rs: Math.round(num(st.rs, 0, 600)), sn: clean(st.sn, 12), recs });
    await db.prepare("UPDATE session_members SET state = ?, updated = ?, done = ? WHERE sid = ? AND user_id = ?").bind(state, Date.now(), body.done ? 1 : 0, sid, user.id).run();
    if (body.done) ctx.waitUntil(sessionSummary(env, sid).catch(e => console.error(e)));
    return sessionView(db, sid, user.id);
  },
  "POST /session/invite": async ({ env, db, user, body }) => {
    const sid = await activeSession(db, user.id);
    if (!sid) bad("no_session");
    const to = Math.round(+body.uid);
    const shared = await db.prepare("SELECT 1 FROM members a JOIN members b ON a.group_id = b.group_id WHERE a.user_id = ? AND b.user_id = ?").bind(user.id, to).first();
    if (!shared) bad("not_member");
    const ses = await db.prepare("SELECT code FROM sessions WHERE id = ?").bind(sid).first();
    const ok = await send(env, to, "🤝 <b>" + esc(user.name) + "</b> зовёт тренироваться вместе — будете видеть подходы друг друга прямо во время тренировки.",
      { inline_keyboard: [[{ text: "Присоединиться", url: APP_LINK + "?startapp=s_" + ses.code }]] });
    if (!ok) bad("cant_message");
    return { ok: true };
  },
  "POST /session/leave": async ({ db, user }) => {
    const sid = await activeSession(db, user.id, true);
    if (sid) await db.prepare("DELETE FROM session_members WHERE sid = ? AND user_id = ?").bind(sid, user.id).run();
    return { none: true };
  },

  "GET /season": async ({ env, db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group"));
    const u = await db.prepare("SELECT tz FROM users WHERE id = ?").bind(user.id).first();
    const v = await seasonView(db, g.id, user.id, u && u.tz != null ? u.tz : DEF_TZ);
    for (const r of v.rows) { r.av = await avUrl(env, url.origin, r.uid); delete r.uid; }
    return { group: g, ...v };
  },

  "GET /feed": async ({ db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group"));
    return { group: g, items: await feedRows(db, g.id, user.id) };
  },
};

// ---------- дуэль на неделю ----------
// Вызов другу из своей команды: на число тренировок, тоннаж или прирост в одном упражнении.
// Дуэль идёт с момента «принять» до воскресенья 21:00 (если до него меньше 3 дней — до следующего воскресенья).
const DUEL_KINDS = ["workouts", "volume", "ex"];
const DUEL_OPEN = 3, DUEL_WAIT = 3 * 864e5;
const duelEnd = (now, tz = DEF_TZ) => { let t = weekStart(now, tz) + 6 * 864e5 + 21 * 3600e3; if (t - now < 3 * 864e5) t += 7 * 864e5; return t; };
const duelWhat = d => d.kind === "workouts" ? "кто больше тренировок" : d.kind === "volume" ? "кто больше тоннаж" : "кто больше прибавит: " + d.ex;
// счёт одного участника: тренировки — штуки, тоннаж — кг, упражнение — % к своему лучшему до дуэли
async function duelScore(db, d, uid, upTo) {
  const to = Math.min(upTo, d.t1);
  if (d.kind === "workouts" || d.kind === "volume") {
    const r = await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(vol), 0) AS v FROM workouts WHERE user_id = ? AND t >= ? AND t < ?").bind(uid, d.t0, to).first();
    return d.kind === "workouts" ? { v: r.n, tie: r.v } : { v: Math.round(r.v), tie: r.n };
  }
  const base = await db.prepare("SELECT MAX(e) AS e FROM tops WHERE user_id = ? AND ex = ? AND t < ? AND t >= ?").bind(uid, d.ex, d.t0, d.t0 - 120 * 864e5).first();
  const best = await db.prepare("SELECT w, r, e FROM tops WHERE user_id = ? AND ex = ? AND t >= ? AND t < ? ORDER BY e DESC LIMIT 1").bind(uid, d.ex, d.t0, to).first();
  const b = base && base.e || 0;
  const g = best && b > 0 ? Math.round((best.e / b - 1) * 1000) / 10 : 0;
  return { v: g, tie: 0, w: best ? best.w : null, r: best ? best.r : null, base: b ? Math.round(b * 10) / 10 : null };
}
const duelTxt = (d, s) => d.kind === "workouts" ? s.v + " " + plural(s.v, "тренировка", "тренировки", "тренировок") : d.kind === "volume" ? tons(s.v) : (s.v > 0 ? "+" : s.v < 0 ? "−" : "") + kg(Math.abs(s.v)) + "%" + (s.w != null ? " (" + (s.w > 0 ? kg(s.w) + "×" : "") + s.r + ")" : "");
// победитель: больше счёт; при равенстве в тренировках решает тоннаж, иначе ничья (0)
const duelWin = (d, sa, sb) => sa.v !== sb.v ? (sa.v > sb.v ? d.a : d.b) : d.kind === "workouts" && sa.tie !== sb.tie ? (sa.tie > sb.tie ? d.a : d.b) : 0;
async function duelView(db, d, meId, now = Date.now()) {
  const names = await db.prepare("SELECT id, name FROM users WHERE id IN (?, ?)").bind(d.a, d.b).all();
  const nm = new Map(names.results.map(x => [x.id, x.name]));
  const mine = d.a === meId ? "a" : "b", opp = mine === "a" ? d.b : d.a;
  const v = { id: d.id, kind: d.kind, ex: d.ex || "", status: d.status, what: duelWhat(d), opp: nm.get(opp) || "", incoming: d.status === "wait" && d.b === meId, t0: d.t0, t1: d.t1, created: d.created };
  if (d.status === "on" || d.status === "done") {
    let sa, sb;
    if (d.status === "done" && d.sa != null) { sa = { v: d.sa, tie: 0 }; sb = { v: d.sb, tie: 0 }; if (d.kind === "ex") { sa = await duelScore(db, d, d.a, d.t1); sb = await duelScore(db, d, d.b, d.t1); } }
    else { sa = await duelScore(db, d, d.a, now); sb = await duelScore(db, d, d.b, now); }
    const me = mine === "a" ? sa : sb, th = mine === "a" ? sb : sa;
    Object.assign(v, { me: me.v, them: th.v, meTxt: duelTxt(d, me), themTxt: duelTxt(d, th), lead: me.v > th.v ? "me" : me.v < th.v ? "them" : "tie" });
    if (d.status === "done") v.result = d.winner === 0 ? "draw" : d.winner === meId ? "win" : "lose";
  }
  return v;
}
async function duelMsg(env, d, text, toBoth = true) {
  for (const id of toBoth ? [d.a, d.b] : [d.b]) await send(env, id, text, false);
}
async function finishDuels(env, now) {
  const db = env.DB;
  const { results: ds } = await db.prepare("SELECT * FROM duels WHERE status = 'on' AND t1 <= ?").bind(now).all();
  for (const d of ds) {
    const sa = await duelScore(db, d, d.a, d.t1), sb = await duelScore(db, d, d.b, d.t1), win = duelWin(d, sa, sb);
    const r = await db.prepare("UPDATE duels SET status = 'done', winner = ?, sa = ?, sb = ? WHERE id = ? AND status = 'on'").bind(win, sa.v, sb.v, d.id).run();
    if (!r.meta.changes) continue;
    const u = new Map((await db.prepare("SELECT id, name FROM users WHERE id IN (?, ?)").bind(d.a, d.b).all()).results.map(x => [x.id, x.name]));
    const A = esc(u.get(d.a) || ""), B = esc(u.get(d.b) || "");
    const line = A + " — " + duelTxt(d, sa) + "\n" + B + " — " + duelTxt(d, sb);
    const head = win === 0 ? "🤝 Дуэль недели: ничья" : "⚔️ Дуэль недели: победил <b>" + esc(u.get(win) || "") + "</b>";
    const text = head + " (" + esc(duelWhat(d)) + ")\n\n" + line;
    await duelMsg(env, d, text + "\n\nРеванш — во вкладке «Дуэли» у друзей.");
    const { results: cs } = await db.prepare("SELECT chat_id FROM team_chats WHERE group_id = ?").bind(d.group_id).all();
    for (const c of cs) await send(env, c.chat_id, text);
  }
  // вызов без ответа 3 дня сгорает
  const { results: old } = await db.prepare("SELECT * FROM duels WHERE status = 'wait' AND created < ?").bind(now - DUEL_WAIT).all();
  for (const d of old) {
    const r = await db.prepare("UPDATE duels SET status = 'no' WHERE id = ? AND status = 'wait'").bind(d.id).run();
    if (!r.meta.changes) continue;
    const b = await db.prepare("SELECT name FROM users WHERE id = ?").bind(d.b).first();
    await send(env, d.a, "Вызов для <b>" + esc(b ? b.name : "") + "</b> остался без ответа и сгорел. Можно вызвать снова.", false);
  }
}
async function answerDuel(env, user, id, yes) {
  const db = env.DB, now = Date.now();
  const d = await db.prepare("SELECT * FROM duels WHERE id = ?").bind(id).first();
  if (!d || d.b !== user.id) return { error: "no_duel" };
  if (d.status !== "wait") return { error: "answered", d };
  if (!yes) {
    await db.prepare("UPDATE duels SET status = 'no' WHERE id = ? AND status = 'wait'").bind(id).run();
    await send(env, d.a, "<b>" + esc(user.name) + "</b> пока не готов к дуэли (" + esc(duelWhat(d)) + ").", false);
    return { d: { ...d, status: "no" } };
  }
  const t1 = duelEnd(now);
  await db.prepare("UPDATE duels SET status = 'on', t0 = ?, t1 = ? WHERE id = ? AND status = 'wait'").bind(now, t1, id).run();
  const end = new Date(t1 + DEF_TZ * 60000);
  await send(env, d.a, "⚔️ <b>" + esc(user.name) + "</b> принял вызов: " + esc(duelWhat(d)) + ". Итог — в воскресенье " + end.getUTCDate() + " " + MONTHS_G[end.getUTCMonth()] + " в 21:00.", true);
  return { d: { ...d, status: "on", t0: now, t1 } };
}
const duelKb = id => ({ inline_keyboard: [[{ text: "Принять", callback_data: "d:y:" + id }, { text: "Не сейчас", callback_data: "d:n:" + id }], [{ text: "Открыть Hashmark", url: APP_LINK }]] });

// ---------- командный босс ----------
// Один босс на всю команду на неделю. Здоровье — сумма подходов по плану у тех, кто тренировался за последние 4 недели
// (план считает приложение, как личного босса; у старой версии приложения — 30). Каждый сделанный подход любого участника — урон.
const TEAM_BOSS_DEF = 30;
// те же имена и тот же порядок, что в приложении; команде достаётся другой облик, чем личный босс недели
const BOSS_NAMES = ["Голем объёма", "Железный страж", "Титан подходов", "Хозяин грифа", "Каменный великан"];
const teamBossIdx = w0 => (Math.abs(Math.round(w0 / (7 * 864e5))) + 2) % BOSS_NAMES.length;
async function teamBoss(db, gid, now = Date.now(), tz = DEF_TZ) {
  const w0 = weekStart(now, tz), w1 = w0 + 7 * 864e5;
  const { results } = await db.prepare(`SELECT u.id, u.name, u.boss_n, u.boss_wk,
      (SELECT COALESCE(SUM(sets), 0) FROM workouts w WHERE w.user_id = u.id AND w.t >= ?2 AND w.t < ?3) AS dmg,
      (SELECT MAX(t) FROM workouts w WHERE w.user_id = u.id AND w.t < ?3) AS last
    FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?1`).bind(gid, w0, w1).all();
  const act = results.filter(r => r.last && r.last >= w0 - 28 * 864e5);
  if (act.length < 2) return null;
  const planOf = r => r.boss_n && r.boss_wk === w0 ? r.boss_n : r.boss_n && r.boss_wk && w0 - r.boss_wk <= 14 * 864e5 ? r.boss_n : TEAM_BOSS_DEF;
  const hp = act.reduce((a, r) => a + planOf(r), 0), dmg = act.reduce((a, r) => a + r.dmg, 0);
  const k = teamBossIdx(w0);
  return { k, name: BOSS_NAMES[k], hp, dmg: Math.min(dmg, hp), left: Math.max(0, hp - dmg), kill: dmg >= hp, ends: w1,
    by: act.map(r => ({ name: r.name, dmg: r.dmg, plan: planOf(r) })).sort((a, b) => b.dmg - a.dmg) };
}
// после синхронизации: если команда добила босса — один раз сообщить всем
async function checkTeamBoss(env, user) {
  const db = env.DB;
  const { results: gs } = await db.prepare("SELECT g.id, g.name FROM members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ?").bind(user.id).all();
  for (const g of gs) {
    const b = await teamBoss(db, g.id);
    if (!b) continue;
    const w0 = b.ends - 7 * 864e5;
    if (b.kill && await once(db, "tboss:" + g.id + ":" + w0)) {
      const top = b.by[0];
      await notifyTeam(env, g.id, 0, "🐉 <b>" + esc(g.name) + "</b> победили босса недели «" + b.name + "»: " + b.hp + " HP за " + (Math.ceil((Date.now() - w0) / 864e5)) + " " + plural(Math.ceil((Date.now() - w0) / 864e5), "день", "дня", "дней") + ".\nПоследний удар — <b>" + esc(user.name) + "</b>" + (top && top.dmg ? ", больше всех урона — <b>" + esc(top.name) + "</b> (" + top.dmg + ")" : "") + ".");
    } else if (!b.kill && b.dmg * 2 >= b.hp && b.hp >= 40 && await once(db, "tboss50:" + g.id + ":" + w0)) {
      await notifyTeam(env, g.id, 0, "🐉 Босс команды «" + b.name + "» потерял половину здоровья: осталось " + b.left + " из " + b.hp + " HP. Каждый подход любого из вас — удар.");
    }
  }
}

// ---------- итог совместной тренировки ----------
// когда все в сессии закончили — каждому сводка: общий тоннаж, кто сколько, чьи рекорды
async function sessionSummary(env, sid) {
  const db = env.DB;
  const { results } = await db.prepare("SELECT u.id, u.name, u.bot, m.state, m.done FROM session_members m JOIN users u ON u.id = m.user_id WHERE m.sid = ?").bind(sid).all();
  const ms = results.map(r => { let st = null; try { st = r.state ? JSON.parse(r.state) : null; } catch (e) {} return { ...r, st }; }).filter(r => r.st && r.st.sd);
  if (ms.length < 2 || ms.some(m => !m.done) || !await once(db, "sxsum:" + sid)) return;
  const vol = ms.reduce((a, m) => a + (m.st.vol || 0), 0), sets = ms.reduce((a, m) => a + (m.st.sd || 0), 0);
  ms.sort((a, b) => (b.st.vol || 0) - (a.st.vol || 0));
  const recs = ms.filter(m => Array.isArray(m.st.recs) && m.st.recs.length);
  const text = "🤝 <b>Итог совместной тренировки</b>\nНа всех: <b>" + tons(vol) + "</b> · " + sets + " " + plural(sets, "подход", "подхода", "подходов") + "\n\n" +
    ms.map((m, i) => (i === 0 ? "🥇 " : "• ") + esc(m.name) + " — " + tons(m.st.vol || 0) + ", " + m.st.sd + " " + plural(m.st.sd, "подход", "подхода", "подходов")).join("\n") +
    (recs.length ? "\n\n🏆 Рекорды:\n" + recs.map(m => esc(m.name) + ": " + m.st.recs.map(esc).join(", ")).join("\n") : "");
  for (const m of ms) if (m.bot) await send(env, m.id, text, false);
}
const cleanRecs = a => Array.isArray(a) ? a.slice(0, 5).map(x => clean(x, 60)).filter(Boolean) : [];

Object.assign(ROUTES, {
  "GET /duels": async ({ db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group"));
    const { results } = await db.prepare("SELECT * FROM duels WHERE group_id = ?1 AND (a = ?2 OR b = ?2) AND (status IN ('wait', 'on') OR (status = 'done' AND t1 > ?3)) ORDER BY CASE status WHEN 'wait' THEN 0 WHEN 'on' THEN 1 ELSE 2 END, created DESC LIMIT 20").bind(g.id, user.id, Date.now() - 14 * 864e5).all();
    const duels = []; for (const d of results) duels.push(await duelView(db, d, user.id));
    const { results: mates } = await db.prepare("SELECT u.id AS uid, u.name FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.user_id != ? ORDER BY u.name").bind(g.id, user.id).all();
    return { duels, mates, ends: duelEnd(Date.now()) };
  },
  // упражнения, которые оба делали за 2 месяца: из них выбирают дуэль на упражнение
  "GET /duel/ex": async ({ db, user, url }) => {
    const g = await memberOf(db, user.id, +url.searchParams.get("group")), uid = +url.searchParams.get("uid");
    await memberOf(db, uid, g.id);
    const since = Date.now() - 60 * 864e5;
    const { results } = await db.prepare("SELECT a.ex, COUNT(*) AS n FROM tops a WHERE a.user_id = ?1 AND a.t >= ?3 AND EXISTS (SELECT 1 FROM tops b WHERE b.user_id = ?2 AND b.ex = a.ex AND b.t >= ?3) GROUP BY a.ex ORDER BY n DESC LIMIT 30").bind(user.id, uid, since).all();
    return { ex: results.map(r => r.ex) };
  },
  "POST /duel": async ({ env, ctx, db, user, body }) => {
    await touch(db, user);
    const g = await memberOf(db, user.id, +body.group), uid = Math.round(+body.uid);
    if (!uid || uid === user.id) bad("self");
    await memberOf(db, uid, g.id).catch(() => bad("not_member"));
    const kind = DUEL_KINDS.includes(body.kind) ? body.kind : bad("bad_kind");
    const ex = kind === "ex" ? clean(body.ex, 60) || bad("bad_ex") : null;
    const open = await db.prepare("SELECT COUNT(*) AS n FROM duels WHERE status IN ('wait', 'on') AND (a = ?1 OR b = ?1)").bind(user.id).first();
    if (open.n >= DUEL_OPEN) bad("too_many_duels");
    const pair = await db.prepare("SELECT 1 FROM duels WHERE status IN ('wait', 'on') AND ((a = ?1 AND b = ?2) OR (a = ?2 AND b = ?1))").bind(user.id, uid).first();
    if (pair) bad("duel_exists");
    const r = await db.prepare("INSERT INTO duels (group_id, a, b, kind, ex, status, created) VALUES (?, ?, ?, ?, ?, 'wait', ?) RETURNING id").bind(g.id, user.id, uid, kind, ex, Date.now()).first();
    const d = { id: r.id, kind, ex };
    const okSent = await send(env, uid, "⚔️ <b>" + esc(user.name) + "</b> вызывает тебя на дуэль недели: " + esc(duelWhat(d)) + ".\nКто впереди к воскресенью 21:00 — тот и победил.", duelKb(r.id));
    return { id: r.id, sent: okSent };
  },
  "POST /duel/answer": async ({ env, db, user, body }) => {
    await touch(db, user);
    const r = await answerDuel(env, user, Math.round(+body.id), !!body.yes);
    if (r.error && r.error !== "answered") bad(r.error);
    return { ok: true, status: r.d.status };
  },
  "POST /duel/cancel": async ({ db, user, body }) => {
    const r = await db.prepare("UPDATE duels SET status = 'no' WHERE id = ? AND a = ? AND status = 'wait'").bind(Math.round(+body.id), user.id).run();
    if (!r.meta.changes) bad("no_duel");
    return { ok: true };
  },
});

// активная сессия пользователя (последняя за 5 часов); withDone — включая ту, где он уже закончил
async function activeSession(db, uid, withDone = true) {
  const r = await db.prepare("SELECT s.id FROM sessions s JOIN session_members m ON m.sid = s.id WHERE m.user_id = ? AND s.created > ? ORDER BY s.created DESC LIMIT 1").bind(uid, Date.now() - SESSION_TTL).first();
  return r ? r.id : null;
}
async function sessionView(db, sid, meId) {
  const ses = await db.prepare("SELECT id, code, host, created FROM sessions WHERE id = ?").bind(sid).first();
  const { results } = await db.prepare("SELECT u.id, u.name, m.state, m.updated, m.done, m.joined FROM session_members m JOIN users u ON u.id = m.user_id WHERE m.sid = ? ORDER BY m.joined").bind(sid).all();
  const members = results.map(r => { let st = null; try { st = r.state ? JSON.parse(r.state) : null; } catch (e) {} return { uid: r.id, name: r.name, me: r.id === meId, host: r.id === ses.host, st, updated: r.updated, ago: r.updated ? Math.max(0, Date.now() - r.updated) : null, done: !!r.done }; });
  const inIds = new Set(members.map(m => m.uid));
  const { results: fr } = await db.prepare("SELECT DISTINCT u.id, u.name FROM members a JOIN members b ON a.group_id = b.group_id JOIN users u ON u.id = b.user_id WHERE a.user_id = ? AND b.user_id != ?").bind(meId, meId).all();
  return { id: ses.id, code: ses.code, created: ses.created, link: APP_LINK + "?startapp=s_" + ses.code, members, friends: fr.filter(f => !inIds.has(f.id)).map(f => ({ uid: f.id, name: f.name })) };
}

// trips / pauses: [{f:"YYYY-MM-DD", t:"YYYY-MM-DD"}]
function cleanAway(a) {
  if (!Array.isArray(a)) return null;
  const ok = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
  return JSON.stringify(a.slice(0, 20).filter(x => x && ok(x.f) && ok(x.t) && x.t >= x.f).map(x => ({ f: x.f, t: x.t })));
}
function cleanSched(s) {
  const ints = a => Array.isArray(a) ? a.slice(0, 14).map(x => Math.round(num(x, 0, 30))) : [];
  if (s.mode === "week") return { mode: "week", gym: ints(s.gym) };
  return { mode: "shift", work: Math.round(num(s.work, 1, 14)), off: Math.round(num(s.off, 1, 14)), gym: ints(s.gym), start: /^\d{4}-\d{2}-\d{2}$/.test(s.start) ? s.start : "" };
}
// Тот же расчёт, что dayInfo() в приложении: неделя считается от понедельника 2024-01-01, смены — от первого выходного.
export function isGymDay(sc, y, m, d) {
  if (!sc || !Array.isArray(sc.gym) || !sc.gym.length) return false;
  let an, len;
  if (sc.mode === "week") { an = Date.UTC(2024, 0, 1); len = 7; }
  else {
    const a = String(sc.start).split("-").map(Number);
    if (a.length !== 3 || !a[0]) return false;
    an = Date.UTC(a[0], a[1] - 1, a[2]); len = sc.work + sc.off;
  }
  const g = Math.round((Date.UTC(y, m, d) - an) / 864e5), pos = ((g % len) + len) % len;
  return sc.mode === "week" ? sc.gym.includes(pos) : pos < sc.off && sc.gym.includes(pos);
}

// ---------- Telegram ----------
const OPEN_BTN = { inline_keyboard: [[{ text: "Открыть Hashmark", url: APP_LINK }]] };

async function tg(env, method, payload) {
  const base = env.TG_API || "https://api.telegram.org";
  try {
    const r = await fetch(base + "/bot" + env.BOT_TOKEN + "/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    return await r.json();
  } catch (e) { console.error("tg", method, e); return { ok: false }; }
}
async function send(env, chatId, text, button = true) {
  const r = await tg(env, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: button === true ? OPEN_BTN : button || undefined });
  if (!r.ok && (r.error_code === 403 || r.error_code === 400)) {
    // бот заблокирован / чат удалён — больше не пишем туда
    if (chatId > 0) await env.DB.prepare("UPDATE users SET bot = 0 WHERE id = ?").bind(chatId).run();
    else await env.DB.prepare("DELETE FROM team_chats WHERE chat_id = ?").bind(chatId).run();
  }
  return r.ok;
}

// Всем участникам команды (кроме автора) в личку + в привязанные групповые чаты
async function teamTargets(db, groupIds, exceptId) {
  if (!groupIds.length) return { users: [], chats: [] };
  const q = groupIds.map(() => "?").join(",");
  const { results: us } = await db.prepare(`SELECT DISTINCT u.id FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id IN (${q}) AND u.bot = 1 AND u.id != ?`).bind(...groupIds, exceptId || 0).all();
  const { results: cs } = await db.prepare(`SELECT DISTINCT chat_id FROM team_chats WHERE group_id IN (${q})`).bind(...groupIds).all();
  return { users: us.map(x => x.id), chats: cs.map(x => x.chat_id) };
}
async function notifyTeam(env, gid, exceptId, text) {
  const t = await teamTargets(env.DB, [gid], exceptId);
  for (const id of [...t.users, ...t.chats]) await send(env, id, text);
}
async function notifyRecords(env, user, recs) {
  const { results: gs } = await env.DB.prepare("SELECT group_id FROM members WHERE user_id = ?").bind(user.id).all();
  const t = await teamTargets(env.DB, gs.map(g => g.group_id), user.id);
  if (!t.users.length && !t.chats.length) return;
  recs.sort((a, b) => b.d - a.d);
  const lines = recs.slice(0, 5).map(r => "• " + esc(r.ex) + " — <b>" + kg(r.w) + " кг × " + r.r + "</b> (+" + kg(r.d) + " кг к 1ПМ)");
  const text = "🏆 <b>" + esc(user.name) + "</b> " + (recs.length > 1 ? "побил " + recs.length + " " + plural(recs.length, "рекорд", "рекорда", "рекордов") : "побил рекорд") + "\n" + lines.join("\n") + (recs.length > 5 ? "\n…и ещё " + (recs.length - 5) : "");
  const rt = Math.max(...recs.map(r => r.t)); // реакции ставятся на тренировку (все рекорды одной тренировки имеют её время)
  for (const id of [...t.users, ...t.chats]) await send(env, id, text, reactKb(user.id, rt));
}

// Уровень — событие редкое, но чтобы не дублировать: есть привязанный чат команды — только туда, нет — друзьям в личку
async function notifyLevel(env, user, from, to) {
  const { results: gs } = await env.DB.prepare("SELECT group_id FROM members WHERE user_id = ?").bind(user.id).all();
  const t = await teamTargets(env.DB, gs.map(g => g.group_id), user.id);
  const ids = t.chats.length ? t.chats : t.users;
  if (!ids.length) return;
  const title = rpgTitle(to), newTitle = rpgTitle(from) !== title;
  const text = "⭐ <b>" + esc(user.name) + "</b> взял " + to + "-й уровень" + (newTitle ? " и новое звание — <b>" + title + "</b>" : " · " + title);
  for (const id of ids) await send(env, id, text);
}

function boardText(name, rows, title) {
  const medal = ["🥇", "🥈", "🥉"];
  const body = rows.map((r, i) => (r.pts && i < 3 ? medal[i] : (i + 1) + ".") + " <b>" + esc(r.name) + "</b> — " + pts(r.pts) +
    "\n     " + r.workouts + " " + plural(r.workouts, "тренировка", "тренировки", "тренировок") + " · " + tons(r.vol) + " · " + r.records + " " + plural(r.records, "рекорд", "рекорда", "рекордов")).join("\n");
  return "📊 <b>" + esc(name) + "</b> · " + title + "\n\n" + (body || "Пока пусто");
}

// какую команду показывать в этом чате
async function teamsFor(db, msg) {
  const chat = msg.chat, uid = msg.from.id;
  if (chat.type !== "private") {
    const { results } = await db.prepare("SELECT g.id, g.name, g.code FROM team_chats c JOIN groups g ON g.id = c.group_id WHERE c.chat_id = ?").bind(chat.id).all();
    if (results.length) return { teams: results };
  }
  const mine = await myGroups(db, uid);
  if (!mine.length) return { teams: [], none: true };
  if (chat.type === "private") return { teams: mine };
  if (mine.length === 1) {
    await db.prepare("INSERT OR IGNORE INTO team_chats (group_id, chat_id) VALUES (?, ?)").bind(mine[0].id, chat.id).run();
    return { teams: mine, linked: mine[0] };
  }
  return { teams: [], many: mine };
}

const HELP = "Команды:\n/top — таблица месяца\n/season — сезон и ранги\n/records — последние рекорды команды\n/me — твоя статистика за месяц\n/remind — напоминания о зале\n/report — сводки недели и месяца\n\nОчки: тренировка — до 10 (по доле плана), закрыл цикл — +5 и бонус за серию, упражнение лучше прошлого раза — +1, рекорд — +3.\n\nДобавь меня в чат с друзьями — буду присылать туда рекорды и итоги месяца.";

// ---------- канал Hashmark: автопосты и посты владельца с подтверждением ----------
const kvGet = async (db, k) => { const r = await db.prepare("SELECT v FROM kv WHERE k = ?").bind(k).first(); return r ? r.v : null; };
const kvSet = (db, k, v) => db.prepare("INSERT OR REPLACE INTO kv (k, v, t) VALUES (?, ?, ?)").bind(k, v, Date.now()).run();
const kvDel = (db, k) => db.prepare("DELETE FROM kv WHERE k = ?").bind(k).run();
async function channelOf(db) { const v = await kvGet(db, "channel"); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }
async function chPost(env, text) {
  const ch = await channelOf(env.DB); if (!ch) return { ok: false, why: "no_channel" };
  const r = await tg(env, "sendMessage", { chat_id: ch.id, text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: OPEN_BTN });
  return r.ok ? { ok: true } : { ok: false, why: r.description || "error" };
}
const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
// общие цифры всех пользователей за период — без имён
async function allStats(db, from, to, tz) {
  const w = await db.prepare("SELECT COUNT(*) n, COALESCE(SUM(vol),0) vol, COUNT(DISTINCT user_id) u, COALESCE(SUM(sets),0) sets FROM workouts WHERE t >= ? AND t < ?").bind(from, to).first();
  const r = await db.prepare("SELECT COUNT(*) n FROM records WHERE t >= ? AND t < ?").bind(from, to).first();
  const { results: ts } = await db.prepare("SELECT t FROM workouts WHERE t >= ? AND t < ?").bind(from, to).all();
  const byDay = [0, 0, 0, 0, 0, 0, 0]; ts.forEach(x => byDay[new Date(x.t + tz * 60000).getUTCDay()]++);
  const top = byDay.indexOf(Math.max(...byDay));
  return { n: w.n, vol: w.vol, users: w.u, sets: w.sets, recs: r.n, topDay: w.n ? top : -1 };
}
function weekText(st) {
  return "📊 <b>Неделя в Hashmark</b>\n\n" +
    "🏋️ " + st.n + " " + plural(st.n, "тренировка", "тренировки", "тренировок") + " · " + st.users + " " + plural(st.users, "атлет", "атлета", "атлетов") + "\n" +
    "💪 " + tons(st.vol) + " поднято за " + st.sets + " " + plural(st.sets, "подход", "подхода", "подходов") + "\n" +
    (st.recs ? "🏆 " + st.recs + " " + plural(st.recs, "рекорд", "рекорда", "рекордов") + "\n" : "") +
    (st.topDay >= 0 ? "📅 Самый активный день — " + WEEKDAYS[st.topDay] + "\n" : "") +
    "\nНовая неделя — новые веса. Записывай тренировки в Hashmark 👇";
}
function monthPostText(st, mr) {
  return "🏁 <b>" + MONTHS[mr.m] + " в Hashmark</b>\n\n" +
    "🏋️ " + st.n + " " + plural(st.n, "тренировка", "тренировки", "тренировок") + " у " + st.users + " " + plural(st.users, "атлета", "атлетов", "атлетов") + "\n" +
    "💪 " + tons(st.vol) + " поднято\n" + (st.recs ? "🏆 " + st.recs + " " + plural(st.recs, "рекорд", "рекорда", "рекордов") + "\n" : "") + "\nСпасибо всем, кто тренировался! Новый месяц — счёт с нуля.";
}

async function onUpdate(env, upd, origin) {
  const db = env.DB;
  if (upd.inline_query) { await onInline(env, upd.inline_query, origin); return; }
  const cq = upd.callback_query;
  if (cq) {
    const cm = /^c([px]):([a-z0-9]{6,16})$/.exec(cq.data || "");
    if (cm) {
      const who = { id: cq.from.id, username: cq.from.username || null };
      if (!isAdmin(env, who)) { await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: "Публикует только владелец" }); return; }
      const key = "draft:" + cm[2], text = await kvGet(db, key);
      let note = "Черновик не найден";
      if (text && cm[1] === "x") { await kvDel(db, key); note = "Черновик удалён"; }
      if (text && cm[1] === "p") { const r = await chPost(env, text); if (r.ok) { await kvDel(db, key); note = "Опубликовано в канале ✅"; } else note = r.why === "no_channel" ? "Канал не подключён: добавь меня админом в канал" : "Не получилось: " + r.why; }
      await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: note });
      if (cq.message && (!text || note !== "Черновик не найден")) await tg(env, "editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } });
      return;
    }
    const dm = /^d:([yn]):(\d+)$/.exec(cq.data || "");
    if (dm) {
      const who = { id: cq.from.id, name: tgName(cq.from), username: cq.from.username || null };
      await touch(db, who);
      const r = await answerDuel(env, who, +dm[2], dm[1] === "y");
      const note = r.error === "no_duel" ? "Этот вызов не тебе" : r.error === "answered" ? "Уже отвечено" : dm[1] === "y" ? "Дуэль началась ⚔️" : "Отказался";
      await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: note });
      if (cq.message && r.error !== "no_duel") await tg(env, "editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: OPEN_BTN });
      return;
    }
    const m = /^r:(\d):(\d+):(\d+)$/.exec(cq.data || "");
    if (!m) { await tg(env, "answerCallbackQuery", { callback_query_id: cq.id }); return; }
    const reactor = { id: cq.from.id, name: tgName(cq.from), username: cq.from.username || null };
    await touch(db, reactor);
    const k = +m[1], author = +m[2], t = +m[3];
    const r = await react(env, reactor, author, t, k);
    const msgText = { own: "Это твой рекорд 😉", not_member: "Реагировать могут только участники команды", no_record: "Этот рекорд больше не найден" };
    await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: r.error ? msgText[r.error] : r.mine < 0 ? "Реакция убрана" : "Ты поставил " + REACTS[r.mine] });
    if (!r.error && cq.message) await tg(env, "editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: reactKb(author, t, r.counts) });
    return;
  }
  const mcm = upd.my_chat_member;
  if (mcm && mcm.chat.type === "channel") {
    const st = mcm.new_chat_member && mcm.new_chat_member.status, who = { id: mcm.from.id, username: mcm.from.username || null };
    const cur = await channelOf(db);
    if (st === "administrator" && isAdmin(env, who)) {
      await kvSet(db, "channel", JSON.stringify({ id: mcm.chat.id, title: mcm.chat.title || "", by: who.id }));
      await send(env, who.id, "📢 Канал «" + esc(mcm.chat.title || "") + "» подключён.\n\nСам буду публиковать:\n• по понедельникам — итоги недели (общие цифры, без имён)\n• 1-го числа — итоги месяца\n\nСвой пост: напиши мне /post и текст — пришлю черновик с кнопкой «Опубликовать».", false);
    } else if ((st === "left" || st === "kicked" || st === "member") && cur && cur.id === mcm.chat.id) {
      await kvDel(db, "channel");
      if (isAdmin(env, who)) await send(env, who.id, "Канал отключён: я больше не админ в «" + esc(mcm.chat.title || "") + "».", false);
    }
    return;
  }
  if (mcm && mcm.chat.type !== "private") {
    const st = mcm.new_chat_member && mcm.new_chat_member.status;
    if (st === "left" || st === "kicked") await db.prepare("DELETE FROM team_chats WHERE chat_id = ?").bind(mcm.chat.id).run();
    else if (st === "member" || st === "administrator") await send(env, mcm.chat.id, "💪 Привет! Я бот Hashmark.\n\nНапишите /top — покажу таблицу месяца вашей команды. Сюда же буду присылать новые рекорды и итоги месяца.\n\nЕсли у вас несколько команд — привяжите нужную: /link КОД", false);
    return;
  }
  if (mcm && mcm.chat.type === "private") {
    const st = mcm.new_chat_member && mcm.new_chat_member.status;
    await db.prepare("UPDATE users SET bot = ? WHERE id = ?").bind(st === "kicked" ? 0 : 1, mcm.chat.id).run();
    return;
  }
  const msg = upd.message;
  if (!msg || !msg.text || !msg.from || msg.from.is_bot) return;
  const m = /^\/([a-z_]+)(?:@(\w+))?(?:\s+(.*))?$/is.exec(msg.text.trim());
  if (!m) { if (msg.chat.type === "private") await send(env, msg.chat.id, HELP); return; }
  const [, cmdRaw, at, argRaw] = m;
  if (at && at.toLowerCase() !== (env.BOT_USERNAME || "IronGymLog_bot").toLowerCase()) return;
  const cmd = cmdRaw.toLowerCase(), arg = (argRaw || "").trim();
  const priv = msg.chat.type === "private", chatId = msg.chat.id;
  const me = { id: msg.from.id, name: tgName(msg.from), username: msg.from.username || null };
  await touch(db, me, priv ? { bot: 1 } : {});
  const u = await db.prepare("SELECT tz, remind, sched FROM users WHERE id = ?").bind(me.id).first();
  const tz = u && u.tz != null ? u.tz : DEF_TZ, now = Date.now();

  if (cmd === "start" || cmd === "help") {
    const code = /^g_([A-Za-z0-9]{6})$/.exec(arg);
    if (code && priv) {
      try { const j = await join(db, me, code[1].toUpperCase()); await send(env, chatId, "✅ Ты в команде «" + esc(j.name) + "». Открой Hashmark — твои тренировки попадут в таблицу месяца."); return; }
      catch (e) { if (e instanceof HttpError) { await send(env, chatId, ({ group_full: "В команде уже 30 человек.", too_many_groups: "Можно состоять максимум в 5 командах." })[e.message] || "Команда с таким кодом не найдена."); return; } throw e; }
    }
    const teams = await myGroups(db, me.id);
    if (cmd === "start" && !teams.length) {
      await send(env, chatId, "💪 <b>Hashmark</b> — дневник тренировок для зала, где можно соревноваться с друзьями.\n\n" +
        "• подставляет веса с прошлого раза и подсказывает, когда прибавить\n• 18 программ и 140+ упражнений с техникой и фото\n• таблица месяца, сезоны с рангами и рекорды друзей — прямо здесь, в чате\n• очки за регулярность и прогресс, а не за силу: новичок и опытный в равных условиях\n\n" +
        "Нажми «Открыть Hashmark» 👇 Настройка займёт минуту.");
      return;
    }
    await send(env, chatId, (cmd === "start" ? "💪 <b>Hashmark</b> — с возвращением!\n\n" : "") + HELP);
    return;
  }

  if (cmd === "stats" && priv) {
    if (!isAdmin(env, me)) { await send(env, chatId, HELP); return; }
    await send(env, chatId, await statsText(db, now), false);
    return;
  }

  if ((cmd === "post" || cmd === "channel") && priv) {
    if (!isAdmin(env, me)) { await send(env, chatId, HELP); return; }
    const ch = await channelOf(db);
    if (cmd === "channel" || !arg) {
      await send(env, chatId, ch ? "📢 Канал: «" + esc(ch.title) + "».\nАвтопосты: итоги недели по понедельникам и итоги месяца 1-го числа.\nСвой пост: /post текст" : "Канал не подключён. Создай канал, добавь меня администратором с правом публиковать — и он подключится сам.", false);
      return;
    }
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map(x => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join("");
    const text = esc(arg).slice(0, 3800);
    await kvSet(db, "draft:" + id, text);
    await tg(env, "sendMessage", { chat_id: chatId, text: "📝 <b>Черновик для канала" + (ch ? " «" + esc(ch.title) + "»" : "") + "</b>\n\n" + text, parse_mode: "HTML", disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: "📢 Опубликовать", callback_data: "cp:" + id }, { text: "✖ Удалить", callback_data: "cx:" + id }]] } });
    return;
  }

  if (cmd === "link") {
    if (priv) { await send(env, chatId, "Эта команда для общего чата: добавь меня в чат с друзьями и напиши там /link КОД.", false); return; }
    const code = arg.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const g = await db.prepare("SELECT g.id, g.name FROM groups g JOIN members m ON m.group_id = g.id AND m.user_id = ? WHERE g.code = ?").bind(me.id, code).first();
    if (!g) { await send(env, chatId, "Не нашёл команду с кодом «" + esc(code || "—") + "», в которой ты состоишь. Код есть в Hashmark → Друзья.", false); return; }
    await db.batch([db.prepare("DELETE FROM team_chats WHERE chat_id = ?").bind(chatId), db.prepare("INSERT INTO team_chats (group_id, chat_id) VALUES (?, ?)").bind(g.id, chatId)]);
    await send(env, chatId, "🔗 Чат привязан к команде «" + esc(g.name) + "». Рекорды и итоги месяца буду присылать сюда.", false);
    return;
  }

  if (cmd === "report") {
    if (!priv) { await send(env, chatId, "Сводки настраиваются в личке со мной: /report", false); return; }
    const cur = await db.prepare("SELECT COALESCE(reports, 1) AS r, sched FROM users WHERE id = ?").bind(me.id).first();
    const on = arg === "on" ? 1 : arg === "off" ? 0 : (cur && cur.r ? 0 : 1);
    await db.prepare("UPDATE users SET reports = ? WHERE id = ?").bind(on, me.id).run();
    const ssc = cur && shiftSched(cur.sched);
    await send(env, chatId, on ? "📊 Сводки включены: " + (ssc ? "после последнего дня зала в цикле " + ssc.work + "/" + ssc.off + " — разбор цикла" : "по понедельникам — разбор недели") + ", 1-го числа — разбор месяца, в " + SUMMARY_HOUR + ":00." : "Сводки выключены. Включить снова — /report", false);
    return;
  }
  if (cmd === "remind") {
    if (!priv) { await send(env, chatId, "Напоминания настраиваются в личке со мной: /remind", false); return; }
    const on = arg === "on" ? 1 : arg === "off" ? 0 : (u && u.remind ? 0 : 1);
    await db.prepare("UPDATE users SET remind = ? WHERE id = ?").bind(on, me.id).run();
    const hasSched = u && u.sched;
    await send(env, chatId, on
      ? "🔔 Напоминания включены. В дни зала по твоему графику напишу в " + REMIND_HOUR + ":00." + (hasSched ? "" : "\n\nГрафик ещё не пришёл с телефона — открой Hashmark, он подтянется сам.")
      : "🔕 Напоминания выключены. Включить снова — /remind", false);
    return;
  }

  if (cmd === "top" || cmd === "records" || cmd === "me" || cmd === "season") {
    const T = await teamsFor(db, msg);
    if (T.none) { await send(env, chatId, (priv ? "Ты" : esc(me.name) + ", ты") + " пока не в команде. Открой Hashmark → «Соревнуйся с друзьями», создай команду или вступи по коду."); return; }
    if (T.many) { await send(env, chatId, "У тебя несколько команд. Привяжи этот чат к нужной:\n" + T.many.map(g => "/link " + g.code + " — " + esc(g.name)).join("\n"), false); return; }
    const mr = monthRange(now, tz);
    if (cmd === "top") {
      const parts = [];
      for (const g of T.teams.slice(0, 5)) parts.push(boardText(g.name, await boardRows(db, g.id, mr.from, mr.to, me.id), MONTHS[mr.m]) + "\n\n" + goalLine(await teamGoal(db, g.id, mr)));
      await send(env, chatId, parts.join("\n\n") + (T.linked ? "\n\n🔗 Чат привязан к этой команде." : ""));
      return;
    }
    if (cmd === "season") {
      const parts = [];
      for (const g of T.teams.slice(0, 5)) {
        const v = await seasonView(db, g.id, me.id, tz, now);
        parts.push("🏆 <b>" + esc(g.name) + "</b> · сезон «" + v.season.name + "», осталось " + v.season.daysLeft + " " + plural(v.season.daysLeft, "день", "дня", "дней") + "\n\n" +
          v.rows.map((r, i) => (i + 1) + ". " + RANKS[r.rank].icon + " <b>" + esc(r.name) + "</b> — " + pts(r.pts)).join("\n"));
      }
      const v0 = await seasonView(db, T.teams[0].id, me.id, tz, now), mr0 = RANKS[v0.me.rank];
      await send(env, chatId, parts.join("\n\n") + "\n\nТвой ранг: " + mr0.icon + " " + mr0.name + (v0.me.next ? " · до «" + RANKS[v0.me.rank + 1].name + "» " + pts(v0.me.toNext) : "") +
        (v0.me.leaguePos ? "\nВ лиге «" + mr0.name + "»: " + v0.me.leaguePos + "-е место из " + v0.me.leagueSize : ""));
      return;
    }
    if (cmd === "records") {
      const parts = [];
      for (const g of T.teams.slice(0, 5)) {
        const items = await feedRows(db, g.id, me.id, 10);
        parts.push("🏆 <b>" + esc(g.name) + "</b> · последние рекорды\n\n" + (items.length ? items.map(x => "• <b>" + esc(x.name) + "</b> — " + esc(x.ex) + ": " + kg(x.w) + " кг × " + x.r + " (+" + kg(x.d) + ")" + " · " + dayLabel(x.t, tz, now)).join("\n") : "Рекордов пока нет."));
      }
      await send(env, chatId, parts.join("\n\n"));
      return;
    }
    // /me
    const s = await db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(vol),0) AS vol, COALESCE(SUM(dur),0) AS dur FROM workouts WHERE user_id = ? AND t >= ? AND t < ?`).bind(me.id, mr.from, mr.to).first();
    const rc = await db.prepare("SELECT COUNT(*) AS n FROM records WHERE user_id = ? AND t >= ? AND t < ?").bind(me.id, mr.from, mr.to).first();
    const lv = await db.prepare("SELECT lvl, xp FROM users WHERE id = ?").bind(me.id).first();
    const places = [];
    for (const g of T.teams.slice(0, 5)) {
      const rows = await boardRows(db, g.id, mr.from, mr.to, me.id), i = rows.findIndex(r => r.me);
      if (i >= 0) places.push("• «" + esc(g.name) + "»: " + (i + 1) + "-е место из " + rows.length + ", " + pts(rows[i].pts) + (i > 0 ? " (до " + (i) + "-го: " + pts(rows[i - 1].pts - rows[i].pts) + ")" : ""));
    }
    await send(env, chatId, "👤 <b>" + esc(me.name) + "</b> · " + MONTHS[mr.m] + "\n\n" +
      (lv && lv.lvl ? "⭐ Уровень <b>" + lv.lvl + "</b> · " + rpgTitle(lv.lvl) + "\n\n" : "") +
      "Тренировок: <b>" + s.n + "</b>\nТоннаж: <b>" + tons(s.vol) + "</b>\nРекордов: <b>" + rc.n + "</b>" + (s.dur ? "\nВ зале: <b>" + Math.round(s.dur / 60 * 10) / 10 + " ч</b>" : "") +
      (places.length ? "\n\n" + places.join("\n") : ""));
    return;
  }
  if (priv) await send(env, chatId, HELP);
}

// ---------- владелец: ADMIN_ID (число) или ADMIN_USERNAME (ник без @) в wrangler.toml ----------
const isAdmin = (env, u) => env.ADMIN_ID ? +env.ADMIN_ID === u.id : !!(env.ADMIN_USERNAME && u.username && u.username.toLowerCase() === String(env.ADMIN_USERNAME).toLowerCase());
async function adminId(env, db) {
  if (env.ADMIN_ID) return +env.ADMIN_ID;
  if (!env.ADMIN_USERNAME) return 0;
  const r = await db.prepare("SELECT id FROM users WHERE lower(username) = lower(?) ORDER BY seen DESC LIMIT 1").bind(env.ADMIN_USERNAME).first();
  return r ? r.id : 0;
}

// ---------- статистика для владельца (/stats) ----------
export async function statsText(db, now) {
  const D = 864e5, d = n => dayKey(now - n * D);
  const one = async (sql, ...a) => (await db.prepare(sql).bind(...a).first()).n;
  const total = await one("SELECT COUNT(*) AS n FROM users WHERE ? > 0", 1);
  const new7 = await one("SELECT COUNT(*) AS n FROM users WHERE created > ?", now - 7 * D);
  const today = await one("SELECT COUNT(DISTINCT user_id) AS n FROM visits WHERE day = ?", d(0));
  const wau = await one("SELECT COUNT(DISTINCT user_id) AS n FROM visits WHERE day > ?", d(7));
  const mau = await one("SELECT COUNT(DISTINCT user_id) AS n FROM visits WHERE day > ?", d(30));
  const w7 = await one("SELECT COUNT(*) AS n FROM workouts WHERE t > ?", now - 7 * D);
  const wUsers = await one("SELECT COUNT(DISTINCT user_id) AS n FROM workouts WHERE t > ?", now - 7 * D);
  // удержание: из тех, кто пришёл 4–8 недель назад, сколько открывали приложение за последние 7 дней
  const cohort = await one("SELECT COUNT(*) AS n FROM users WHERE created > ? AND created <= ?", now - 56 * D, now - 28 * D);
  const kept = await one("SELECT COUNT(*) AS n FROM users u WHERE u.created > ? AND u.created <= ? AND EXISTS (SELECT 1 FROM visits v WHERE v.user_id = u.id AND v.day > ?)", now - 56 * D, now - 28 * D, d(7));
  const fb = await one("SELECT COUNT(*) AS n FROM feedback WHERE t > ?", now - 7 * D);
  const prem = await one("SELECT COUNT(*) AS n FROM users WHERE premium_until > ?", now);
  const { results: days } = await db.prepare("SELECT day, COUNT(*) AS n FROM visits WHERE day > ? GROUP BY day ORDER BY day").bind(d(7)).all();
  const byDay = days.map(x => x.day.slice(8) + "." + x.day.slice(5, 7) + " — " + x.n).join("\n");
  return "📊 <b>Hashmark · статистика</b>\n\n" +
    "Пользователей всего: <b>" + total + "</b> (новых за 7 дней: " + new7 + ")\n" +
    "Открывали сегодня: <b>" + today + "</b>\nЗа 7 дней: <b>" + wau + "</b> · за 30 дней: <b>" + mau + "</b>\n" +
    "Тренировок за 7 дней: <b>" + w7 + "</b> (у " + wUsers + " чел.)\n" +
    "Удержание 4–8 нед.: " + (cohort ? "<b>" + Math.round(kept / cohort * 100) + "%</b> (" + kept + " из " + cohort + ")" : "пока не из кого считать") + "\n" +
    "Отзывов за 7 дней: " + fb + "\nPremium: " + prem +
    (byDay ? "\n\nПо дням:\n" + byDay : "");
}

function dayLabel(t, tz, now) {
  const a = new Date(t + tz * 60000), b = new Date(now + tz * 60000);
  const dd = Math.round((Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate())) / 864e5);
  return dd <= 0 ? "сегодня" : dd === 1 ? "вчера" : a.getUTCDate() + " " + MONTHS_G[a.getUTCMonth()];
}

// ---------- cron: каждый час ----------
async function once(db, key) {
  const r = await db.prepare("INSERT OR IGNORE INTO sent (k, t) VALUES (?, ?)").bind(key, Date.now()).run();
  return r.meta && r.meta.changes > 0;
}
// ---------- личные сводки: «тренерский» разбор недели и месяца в личку ----------
const pct = (a, b) => b > 0 ? Math.round((a - b) / b * 100) : null;
const sgn = n => (n > 0 ? "+" : n < 0 ? "−" : "±") + Math.abs(n) + "%";
const DAY_MS = 864e5;
// дни зала по графику в [from, to); дни отъезда (away: [{f, t}]) не считаются
function gymDaysIn(sc, from, to, tz, away = []) {
  return gymDatesIn(sc, from, to, tz, away)?.length ?? null;
}
function gymDatesIn(sc, from, to, tz, away = []) {
  if (!sc) return null;
  const out = [];
  for (let t = from; t < to; t += DAY_MS) {
    const l = new Date(t + tz * 60000 + 12 * 3600e3), key = l.toISOString().slice(0, 10);
    if (isGymDay(sc, l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) && !away.some(a => key >= a.f && key <= a.t)) out.push(t);
  }
  return out;
}
// график смен: итог приходит утром после последнего дня зала в цикле, а не по понедельникам.
// Окно — ровно длина цикла, кончается вчерашним днём (последним днём зала), так что циклы идут встык, без дыр.
function shiftSched(raw) {
  let sc = null; try { sc = JSON.parse(raw); } catch (e) {}
  return sc && sc.mode === "shift" && sc.work >= 1 && sc.off >= 1 && Array.isArray(sc.gym) && sc.gym.some(g => g < sc.off) && /^\d{4}-\d{2}-\d{2}$/.test(sc.start || "") ? sc : null;
}
export function cycleReportRange(sc, now, tz) {
  if (!sc) return null;
  const a = sc.start.split("-").map(Number), len = sc.work + sc.off, last = Math.max(...sc.gym.filter(g => g < sc.off));
  const l = new Date(now + tz * 60000), day = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate());
  const g = Math.round((day - Date.UTC(a[0], a[1] - 1, a[2])) / DAY_MS), pos = ((g % len) + len) % len;
  if (pos !== last + 1) return null;
  const to = day - tz * 60000;
  return { from: to - len * DAY_MS, to };
}
function dayLbl(t, tz) { const l = new Date(t + tz * 60000); return l.getUTCDate() + " " + MONTHS_G[l.getUTCMonth()].slice(0, 3); }
// Данные и выводы для периода [from, to). kind: "week" | "month". Возвращает null, если писать нечего.
export async function coachReport(db, u, from, to, kind, tz, skipEmpty = false) {
  const len = to - from, prevFrom = kind === "month" ? monthRange(from + 2 * DAY_MS, tz, -1).from : from - len;
  const { results: all } = await db.prepare("SELECT t, name, sets, vol, dur, prs FROM workouts WHERE user_id = ? AND t >= ? AND t < ? ORDER BY t").bind(u.id, from - 60 * DAY_MS, to).all();
  const cur = all.filter(w => w.t >= from), prev = all.filter(w => w.t >= prevFrom && w.t < from);
  const last = all.length ? all[all.length - 1].t : 0;
  if (!cur.length && (skipEmpty || !last || to - last > 21 * DAY_MS)) return null; // давно не тренируется — молчим, этим занимается напоминание
  const sum = (a, k) => a.reduce((x, w) => x + (+w[k] || 0), 0);
  const vol = sum(cur, "vol"), pvol = sum(prev, "vol"), sets = sum(cur, "sets");
  const durs = cur.map(w => +w.dur).filter(d => d >= 15 && d <= 240);
  let sc = null; try { sc = JSON.parse(u.sched); } catch (e) {}
  let away = []; try { away = JSON.parse(u.away || "[]") || []; } catch (e) {}
  const plan = gymDaysIn(sc, from, to, tz, away);
  if (kind === "cycle" && !cur.length && !plan) return null; // весь цикл в отъезде — писать не о чем
  const { results: recs } = await db.prepare("SELECT ex, w, r, e, (SELECT MAX(e) FROM records r2 WHERE r2.user_id = r.user_id AND r2.ex = r.ex AND r2.t < ?) AS pe FROM records r WHERE user_id = ? AND t >= ? AND t < ? ORDER BY e DESC").bind(from, u.id, from, to).all();
  const best = new Map(); recs.forEach(r => { if (!best.has(r.ex)) best.set(r.ex, r); });
  const top = [...best.values()].map(r => ({ ...r, g: r.pe ? pct(r.e, r.pe) : null })).sort((a, b) => (b.g || 0) - (a.g || 0) || b.e - a.e);
  // та же тренировка, что и в прошлый раз: как изменился тоннаж
  const same = cur.map(w => { const p = all.filter(x => x.t < w.t && x.name === w.name && w.t - x.t < 45 * DAY_MS).pop(); return p && p.vol > 0 && w.vol > 0 ? { name: w.name, d: pct(w.vol, p.vol), dur: w.dur } : null; }).filter(Boolean);
  const up = same.filter(x => x.d >= 5).sort((a, b) => b.d - a.d), down = same.filter(x => x.d <= -10).sort((a, b) => a.d - b.d);
  // ротация «Фулбади 1…N»: какие дни давно не делал
  const fam = new Map();
  all.forEach(w => { const m = /^(.*?)(\d+)\b/.exec(w.name || ""); if (!m) return; const k = m[1].trim(); const f = fam.get(k) || { max: 0, seen: new Map() }; f.max = Math.max(f.max, +m[2]); f.seen.set(+m[2], Math.max(f.seen.get(+m[2]) || 0, w.t)); fam.set(k, f); });
  let missing = [];
  for (const [k, f] of fam) { if (f.max < 3 || f.seen.size < 2) continue; for (let i = 1; i <= f.max; i++) { const tl = f.seen.get(i) || 0; if (to - tl > 18 * DAY_MS) missing.push(k + " " + i); } }
  // паузы
  const ts = cur.map(w => w.t); let gap = 0; for (let i = 1; i < ts.length; i++) gap = Math.max(gap, Math.round((ts[i] - ts[i - 1]) / DAY_MS));
  const longest = cur.filter(w => w.dur > 90).sort((a, b) => b.dur - a.dur)[0];
  const heavyReps = [...best.values()].find(r => r.r >= 20 && r.w > 0);

  const L = [], T = [];
  const range = dayLbl(from, tz) + " – " + dayLbl(to - DAY_MS, tz);
  L.push(kind === "week" ? "📊 <b>Твоя неделя</b> · " + range : kind === "cycle" ? "🔁 <b>Твой цикл " + sc.work + "/" + sc.off + "</b> · " + range : "📆 <b>Твой " + MONTHS[new Date(from + tz * 60000 + DAY_MS).getUTCMonth()] + "</b>");
  const n = cur.length;
  L.push("Тренировок: <b>" + n + "</b>" + (plan ? " из " + plan + " по графику" + (n >= plan ? " ✅" : "") : "") + (prev.length && kind === "month" ? " (в прошлом месяце " + prev.length + ")" : ""));
  if (n) {
    const dv = pct(vol, pvol);
    L.push("Тоннаж: <b>" + tons(vol) + "</b>" + (dv != null && pvol ? " (" + sgn(dv) + (kind === "week" ? " к прошлой неделе" : kind === "cycle" ? " к прошлому циклу" : " к прошлому месяцу") + ")" : "") + " · подходов " + sets + (durs.length ? " · в среднем " + Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) + " мин" : ""));
  }
  if (top.length) {
    const k = kind === "month" ? 5 : 3;
    L.push("", "🏆 Рекорды (" + best.size + "): " + top.slice(0, k).map(r => esc(r.ex) + " " + (r.w > 0 ? kg(r.w) + "×" + r.r : r.r + " раз") + (r.g > 0 ? " <i>(" + sgn(r.g) + ")</i>" : "")).join(", ") + (top.length > k ? " и ещё " + (top.length - k) : ""));
  }
  if (up.length) L.push("📈 Прогресс: " + up.slice(0, 2).map(x => esc(x.name) + " — тоннаж " + sgn(x.d) + " к прошлому разу").join("; "));
  // советы — не больше двух, самые важные первыми
  if (missing.length) T.push("Давно не было: " + missing.slice(0, 3).map(esc).join(", ") + ". Сделай " + (missing.length > 1 ? "их следующими" : "её следующей") + " — по кругу, чтобы не отставали ноги и спина. Просто жми «Начать» на главной.");
  if (plan && n < plan && n < (kind === "month" ? 8 : kind === "cycle" ? plan : 2)) T.push("По графику было " + plan + " " + plural(plan, "день", "дня", "дней") + " зала, получилось " + n + ". Даже короткая тренировка лучше пропуска.");
  if (gap >= 7) T.push("Была пауза " + gap + " " + plural(gap, "день", "дня", "дней") + ". После перерыва нормально чуть просесть — веса из приложения подскажут, где прибавить.");
  if (down.length && !(gap >= 7)) T.push(esc(down[0].name) + ": тоннаж " + sgn(down[0].d) + " к прошлому разу. Если устал или не выспался — это нормально; если повторяется, возьми лёгкую неделю.");
  if (heavyReps) T.push(esc(heavyReps.ex) + " на " + heavyReps.r + " повторов — пора добавить вес и вернуться в 8–15.");
  if (longest) T.push(esc(longest.name) + " заняла " + longest.dur + " мин. Сократи отдых в изоляции до 60–90 секунд.");
  if (kind === "month" && !T.length && pvol && vol > pvol * 1.15) T.push("Тоннаж вырос заметно. Через 4–6 недель такого роста сделай лёгкую неделю: те же упражнения, веса −30–40%.");
  if (!T.length && n) T.push(kind === "week" ? "Ровная неделя — продолжай в том же духе." : kind === "cycle" ? "Ровный цикл — продолжай в том же духе." : "Хороший месяц: регулярно и без провалов. Держи темп.");
  if (!n) T.push((kind === "cycle" ? "Цикл" : "Неделя") + " без зала. Начни с любой тренировки — приложение подставит веса с прошлого раза.");
  L.push("", ...T.slice(0, 2).map(x => "💡 " + x));
  if (kind === "cycle") {
    // дни зала следующего цикла: после смен легче спланировать, когда идти
    const nx = gymDatesIn(sc, to, to + (sc.work + sc.off) * DAY_MS, tz, away) || [];
    if (nx.length) L.push("", "📅 Дальше зал: " + nx.map(t => dayLbl(t, tz)).join(", ") + ". После долгой смены отметь в приложении «долгая» — тренировка будет короче или легче.");
  }
  L.push("", "Отключить сводки — /report");
  return L.join("\n");
}
async function personalReports(env, now) {
  const db = env.DB;
  const { results: us } = await db.prepare("SELECT u.id, u.tz, u.sched, u.away, u.reminded, u.lapse_at, (SELECT MAX(t) FROM workouts w WHERE w.user_id = u.id) AS last FROM users u WHERE u.bot = 1 AND COALESCE(u.reports, 1) = 1").all();
  for (const u of us) {
    const tz = u.tz != null ? u.tz : DEF_TZ, l = new Date(now + tz * 60000);
    if (l.getUTCHours() !== SUMMARY_HOUR) continue;
    try {
      if (l.getUTCDate() === 1) {
        const mr = monthRange(now, tz, -1);
        if (await once(db, "pm:" + mr.y + "-" + (mr.m + 1) + ":" + u.id)) { const t = await coachReport(db, u, mr.from, mr.to, "month", tz); if (t) await send(env, u.id, t); }
      }
      // сегодня уже ушло «давно не был» — недельная сводка повторила бы его
      const lapsed = u.reminded === l.toISOString().slice(0, 10) && u.last && now - u.last >= LAPSE_DAYS * DAY_MS;
      const ssc = shiftSched(u.sched);
      if (ssc) {
        const cr = cycleReportRange(ssc, now, tz);
        if (cr && !lapsed && await once(db, "pc:" + new Date(cr.to).toISOString().slice(0, 10) + ":" + u.id)) { const t = await coachReport(db, u, cr.from, cr.to, "cycle", tz, !!u.last && u.lapse_at === u.last); if (t) await send(env, u.id, t); }
      } else if (l.getUTCDay() === 1 && !lapsed) {
        const to = weekStart(now, tz), from = to - 7 * DAY_MS;
        if (await once(db, "pw:" + new Date(to).toISOString().slice(0, 10) + ":" + u.id)) { const t = await coachReport(db, u, from, to, "week", tz, !!u.last && u.lapse_at === u.last); if (t) await send(env, u.id, t); }
      }
    } catch (e) { console.error("report", u.id, e); }
  }
}

export async function runCron(env, now) {
  const db = env.DB;
  // дуэли: подвести итоги закончившихся, сжечь вызовы без ответа
  await finishDuels(env, now).catch(e => console.error("duels", e));
  // 1) напоминания в день зала, в REMIND_HOUR по местному времени
  // 0) кто пропал: 5+ дней без тренировки — одно мягкое сообщение на перерыв; кто не записал ни одной — не трогаем
  const { results: lp } = await db.prepare("SELECT u.id, u.next, u.tz, u.away, u.created, u.reminded, u.lapse_at, u.sched, (SELECT MAX(t) FROM workouts w WHERE w.user_id = u.id) AS last FROM users u WHERE u.remind = 1 AND u.bot = 1").all();
  for (const u of lp) {
    const tz = u.tz != null ? u.tz : DEF_TZ, l = new Date(now + tz * 60000);
    if (l.getUTCHours() !== REMIND_HOUR) continue;
    const day = l.toISOString().slice(0, 10);
    if (u.reminded === day) continue;
    let away = []; try { away = JSON.parse(u.away || "[]"); } catch (e) {}
    if (away.some(a => day >= a.f && day <= a.t)) continue;
    const last = u.last || 0, la = u.lapse_at == null ? null : u.lapse_at;
    let text = null;
    if (last && now - last >= LAPSE_DAYS * 864e5 && (la == null || la < last)) {
      const n = Math.floor((now - last) / 864e5);
      let sc = null; try { sc = JSON.parse(u.sched); } catch (e) {}
      const gym = sc && isGymDay(sc, l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate());
      text = (gym ? "💪 Сегодня день зала\n" : "👋 ") + "С последней тренировки прошло " + n + " " + plural(n, "день", "дня", "дней") + ". Ничего страшного: веса с прошлого раза уже подставлены, просто открой и жми «Начать»." +
        (u.next ? "\nСледующая: <b>" + esc(u.next) + "</b>" : "") + "\n\nОтключить напоминания — /remind";
    }
    if (!text) continue;
    await db.prepare("UPDATE users SET lapse_at = ?, reminded = ? WHERE id = ?").bind(last, day, u.id).run();
    await send(env, u.id, text);
  }
  const { results: us } = await db.prepare("SELECT id, name, sched, next, tz, reminded, away FROM users WHERE remind = 1 AND bot = 1 AND sched IS NOT NULL").all();
  for (const u of us) {
    const tz = u.tz != null ? u.tz : DEF_TZ, l = new Date(now + tz * 60000);
    if (l.getUTCHours() !== REMIND_HOUR) continue;
    const day = l.toISOString().slice(0, 10);
    if (u.reminded === day) continue;
    let sc = null; try { sc = JSON.parse(u.sched); } catch (e) {}
    if (!isGymDay(sc, l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate())) continue;
    let away = []; try { away = JSON.parse(u.away || "[]"); } catch (e) {}
    if (away.some(a => day >= a.f && day <= a.t)) continue; // в отъезде — не напоминаем
    const done = await db.prepare("SELECT 1 FROM workouts WHERE user_id = ? AND t >= ?").bind(u.id, Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - tz * 60000).first();
    await db.prepare("UPDATE users SET reminded = ? WHERE id = ?").bind(day, u.id).run();
    if (done) continue;
    await send(env, u.id, "💪 Сегодня день зала" + (u.next ? "\nПо плану: <b>" + esc(u.next) + "</b>" : "") + "\n\nОтключить напоминания — /remind");
  }

  // 2) итоги сезона и месяца: 1-го числа в SUMMARY_HOUR по UTC+5
  const l = new Date(now + DEF_TZ * 60000);
  if (l.getUTCDate() === 1 && l.getUTCHours() === SUMMARY_HOUR && [11, 2, 5, 8].includes(l.getUTCMonth())) {
    const se = seasonOf(now, DEF_TZ, -1);
    if (await once(db, "season:" + se.key)) {
      const pts = await seasonPoints(db, se.from, se.to);
      const ins = [...pts.values()].filter(r => r.pts > 0).map(r => db.prepare("INSERT OR REPLACE INTO season_results (season, user_id, pts, rank) VALUES (?, ?, ?, ?)").bind(se.key, r.id, r.pts, r.rank));
      if (ins.length) await db.batch(ins);
      const { results: gs } = await db.prepare("SELECT id, name FROM groups").all();
      for (const g of gs) {
        const { results: mem } = await db.prepare("SELECT user_id FROM members WHERE group_id = ?").bind(g.id).all();
        const rows = mem.map(x => pts.get(x.user_id)).filter(r => r && r.pts > 0).sort((a, b) => b.pts - a.pts);
        if (!rows.length) continue;
        const text = "🏆 <b>Сезон «" + se.name + "» завершён</b>\n\n" + rows.map((r, i) => (i + 1) + ". " + RANKS[r.rank].icon + " <b>" + esc(r.name) + "</b> — " + RANKS[r.rank].name + ", " + pts_(r.pts)).join("\n") +
          "\n\nПрошлый ранг останется значком в таблице сезона. Новый сезон «" + seasonOf(now, DEF_TZ).name + "» начался — все снова с нуля!";
        const t = await teamTargets(db, [g.id], 0);
        for (const id of [...t.users, ...t.chats]) await send(env, id, text);
      }
    }
  }
  if (l.getUTCDate() === 1 && l.getUTCHours() === SUMMARY_HOUR) {
    const mr = monthRange(now, DEF_TZ, -1);
    const { results: gs } = await db.prepare("SELECT id, name FROM groups").all();
    for (const g of gs) {
      if (!await once(db, "month:" + mr.y + "-" + (mr.m + 1) + ":" + g.id)) continue;
      const rows = await boardRows(db, g.id, mr.from, mr.to, 0);
      if (!rows.length || !rows[0].pts) continue;
      const tot = rows.reduce((a, r) => ({ w: a.w + r.workouts, v: a.v + r.vol, r: a.r + r.records }), { w: 0, v: 0, r: 0 });
      const gl = await teamGoal(db, g.id, mr);
      const text = "🏁 <b>Итоги " + MONTHS_G[mr.m] + "</b>\n\n👑 Чемпион " + MONTHS_G[mr.m] + ": <b>" + esc(rows[0].name) + "</b> — " + pts(rows[0].pts) + "\n\n" +
        boardText(g.name, rows, MONTHS[mr.m]) + "\n\nВся команда в " + MONTHS_P[mr.m] + ": " + tot.w + " " + plural(tot.w, "тренировка", "тренировки", "тренировок") + ", " + tons(tot.v) + ", " + tot.r + " " + plural(tot.r, "рекорд", "рекорда", "рекордов") + ".\n" + (gl.done >= gl.target ? "🎯 Цель команды выполнена: " + gl.done + " из " + gl.target + "!" : "🎯 Цель команды: " + gl.done + " из " + gl.target + " — в этот раз не дотянули.") + "\nНовый месяц — счёт с нуля. Погнали!";
      const t = await teamTargets(db, [g.id], 0);
      for (const id of [...t.users, ...t.chats]) await send(env, id, text);
    }
  }
  // 3a) командная неделя: в понедельник в SUMMARY_HOUR — итог прошлой недели в чаты команд
  if (l.getUTCHours() === SUMMARY_HOUR && l.getUTCDay() === 1) {
    const { results: gs } = await db.prepare("SELECT id, name FROM groups").all();
    for (const g of gs) {
      const t = await teamTargets(db, [g.id], 0);
      if (!t.chats.length) continue;
      if (!await once(db, "tweek:" + new Date(weekStart(now, DEF_TZ)).toISOString().slice(0, 10) + ":" + g.id)) continue;
      const wk = await teamWeek(db, g.id, now - 864e5);
      if (wk.total < 2) continue;
      const text = (wk.closed ? "🔥 <b>" + esc(g.name) + ": неделя закрыта!</b>\nВсе " + wk.total + " сделали по " + WEEK_NEED + "+ тренировки." + (wk.streak > 1 ? "\nСерия команды: " + wk.streak + " " + plural(wk.streak, "неделя", "недели", "недель") + " подряд." : "")
        : "📅 <b>" + esc(g.name) + ": неделя</b>\nЗакрыли " + wk.done + " из " + wk.total + ". Не хватило: " + wk.left.map(x => esc(x.name) + " (" + x.n + "/" + WEEK_NEED + ")").join(", ") + "." + (wk.prev ? "\nСерия в " + wk.prev + " " + plural(wk.prev, "неделю", "недели", "недель") + " прервалась." : "")) +
        "\n\nНовая неделя: каждому по " + WEEK_NEED + " тренировки — и серия растёт.";
      for (const id of t.chats) await send(env, id, text);
    }
  }
  // 3) канал: итоги недели по понедельникам и итоги месяца 1-го числа, в SUMMARY_HOUR по UTC+5
  if (l.getUTCHours() === SUMMARY_HOUR && await channelOf(db)) {
    if (l.getUTCDay() === 1) {
      const to = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - DEF_TZ * 60000, from = to - 7 * 864e5;
      if (await once(db, "chweek:" + new Date(to).toISOString().slice(0, 10))) {
        const st = await allStats(db, from, to, DEF_TZ);
        if (st.n) await chPost(env, weekText(st));
      }
    }
    if (l.getUTCDate() === 1) {
      const mr = monthRange(now, DEF_TZ, -1);
      if (await once(db, "chmonth:" + mr.y + "-" + (mr.m + 1))) {
        const st = await allStats(db, mr.from, mr.to, DEF_TZ);
        if (st.n) await chPost(env, monthPostText(st, mr));
      }
    }
  }
  // 4) личные сводки: понедельник — неделя, 1-е число — месяц, в SUMMARY_HOUR по местному времени
  await personalReports(env, now);
  // чистим журнал отправок старше 100 дней
  await db.prepare("DELETE FROM sent WHERE t < ?").bind(now - 100 * 864e5).run();
}

// ---------- inline-режим: @IronGymLog_bot в любом чате ----------
async function onInline(env, q, origin) {
  const db = env.DB, uid = q.from.id, now = Date.now();
  const me = { id: uid, name: tgName(q.from), username: q.from.username || null };
  await touch(db, me);
  const u = await db.prepare("SELECT tz FROM users WHERE id = ?").bind(uid).first();
  const tz = u && u.tz != null ? u.tz : DEF_TZ, mr = monthRange(now, tz);
  const results = [];
  const kb = { inline_keyboard: [[{ text: "Открыть Hashmark", url: APP_LINK }]] };
  // «поделиться программой»: приложение открывает inline-режим с запросом p_КОД
  const pq = /^p_([A-Za-z0-9]{6,12})$/.exec((q.query || "").trim());
  if (pq) {
    const pl = await db.prepare("SELECT p.code, p.name, p.data, u.name AS author FROM shared_plans p LEFT JOIN users u ON u.id = p.owner WHERE p.code = ?").bind(pq[1].toUpperCase()).first();
    if (pl) {
      const ws = JSON.parse(pl.data), nEx = ws.reduce((a, w) => a + w.e.length, 0);
      results.push({ type: "article", id: "plan" + pl.code, title: "Программа «" + pl.name + "»", description: ws.length + " " + plural(ws.length, "тренировка", "тренировки", "тренировок") + " · " + nEx + " " + plural(nEx, "упражнение", "упражнения", "упражнений"),
        input_message_content: { message_text: "📋 <b>" + esc(pl.name) + "</b>" + (pl.author ? " · от " + esc(pl.author) : "") + "\n\n" +
          ws.map(w => "<b>" + esc(w.n) + "</b>" + (w.m ? " — " + esc(w.m) : "") + "\n" + w.e.slice(0, 12).map(x => "• " + esc(x[0]) + (x[1] ? " " + esc(x[1]) : "")).join("\n") + (w.e.length > 12 ? "\n…" : "")).join("\n\n").slice(0, 3500) +
          "\n\nВеса у каждого свои — приложение подскажет и будет вести прогрессию.", parse_mode: "HTML" },
        reply_markup: { inline_keyboard: [[{ text: "📋 Взять программу", url: APP_LINK + "?startapp=p_" + pl.code }]] } });
    }
  }
  const { results: cards } = await db.prepare("SELECT id, t, n, vol, recs, dur FROM cards WHERE user_id = ? ORDER BY created DESC LIMIT 3").bind(uid).all();
  cards.forEach((c, i) => {
    const link = origin + "/card/" + c.id + ".jpg";
    if (/^Итог/.test(c.n || "")) {
      results.push({ type: "photo", id: "card" + c.id, photo_url: link, thumbnail_url: link, photo_width: 1080, photo_height: 1920,
        title: c.n, description: tons(c.vol || 0) + (c.recs ? " · " + c.recs + " " + plural(c.recs, "рекорд", "рекорда", "рекордов") : ""),
        caption: "📅 <b>" + esc(c.n) + "</b> · " + tons(c.vol || 0) + (c.recs ? " · 🏆 " + c.recs + " " + plural(c.recs, "рекорд", "рекорда", "рекордов") : ""), parse_mode: "HTML", reply_markup: kb });
      return;
    }
    results.push({ type: "photo", id: "card" + c.id, photo_url: link, thumbnail_url: link, photo_width: 1080, photo_height: 1920,
      title: (i ? "" : "Последняя тренировка · ") + (c.n || "Тренировка"), description: dayLabel(c.t, tz, now) + " · " + tons(c.vol || 0),
      caption: "💪 <b>" + esc(c.n || "Тренировка") + "</b> · " + tons(c.vol || 0) + (c.dur ? " · " + c.dur + " мин" : "") + (c.recs ? " · 🏆 " + c.recs + " " + plural(c.recs, "рекорд", "рекорда", "рекордов") : ""),
      parse_mode: "HTML", reply_markup: kb });
  });
  const mine = await myGroups(db, uid);
  for (const g of mine.slice(0, 2)) {
    const rows = await boardRows(db, g.id, mr.from, mr.to, uid), i = rows.findIndex(r => r.me);
    results.push({ type: "article", id: "top" + g.id, title: "Таблица месяца · " + g.name, description: i >= 0 ? "Я " + (i + 1) + "-й из " + rows.length + ", " + pts(rows[i].pts) : "",
      input_message_content: { message_text: boardText(g.name, rows, MONTHS[mr.m]), parse_mode: "HTML" }, reply_markup: kb });
  }
  const { results: recs } = await db.prepare("SELECT ex, w, r, d, t FROM records WHERE user_id = ? AND t >= ? ORDER BY d DESC LIMIT 5").bind(uid, mr.from).all();
  if (recs.length) results.push({ type: "article", id: "recs", title: "Мои рекорды за " + MONTHS[mr.m], description: recs.map(r => r.ex).slice(0, 3).join(", "),
    input_message_content: { message_text: "🏆 <b>" + esc(me.name) + "</b> · рекорды за " + MONTHS[mr.m] + "\n\n" + recs.map(r => "• " + esc(r.ex) + " — <b>" + kg(r.w) + " кг × " + r.r + "</b> (+" + kg(r.d) + ")").join("\n"), parse_mode: "HTML" }, reply_markup: kb });
  results.push({ type: "article", id: "invite", title: "Позвать в Hashmark", description: "Дневник тренировок с соревнованием",
    input_message_content: { message_text: "💪 Записываю тренировки в <b>Hashmark</b>: веса с прошлого раза, рекорды, прогресс и соревнование с друзьями прямо в Telegram.\n\nПопробуй: " + APP_LINK, parse_mode: "HTML" }, reply_markup: kb });
  await tg(env, "answerInlineQuery", { inline_query_id: q.id, results, cache_time: 5, is_personal: true });
}
