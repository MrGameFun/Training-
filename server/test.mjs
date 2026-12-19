// Локальная проверка: wrangler dev --local должен быть запущен с BOT_TOKEN=test:token в .dev.vars
import { createHmac } from "node:crypto";
const BASE = process.env.API || "http://127.0.0.1:8787", TOKEN = "test:token";
function initData(user) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: "q", user: JSON.stringify(user) });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  p.set("hash", createHmac("sha256", secret).update(dcs).digest("hex"));
  return p.toString();
}
const call = async (u, path, body) => {
  const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { Authorization: "tma " + initData(u), "Content-Type": "application/json", Origin: "https://mrgamefun.github.io" }, body: body && JSON.stringify(body) });
  return [r.status, await r.json()];
};
const ok = (c, m) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok ", m); };
const R = Math.floor(Math.random() * 1e6) * 10 + 1000;
const A = { id: R, first_name: "Никита", last_name: "Северин" }, B = { id: R + 1, first_name: "Дима" };
let [s, j] = await call(A, "/me"); ok(s === 200 && j.user.name === "Никита С.", "me");
[s] = await fetch(BASE + "/me", { headers: { Authorization: "tma " + initData(A).replace(/hash=(\w)/, (m, c) => "hash=" + (c === "0" ? "1" : "0")) } }).then(r => [r.status]); ok(s === 401, "bad signature rejected");
[s, j] = await call(A, "/groups", { name: "Зал на Торайгырова" }); ok(s === 200 && j.groups.length === 1, "create group");
const g = j.groups[0];
[s, j] = await call(B, "/groups/join", { code: g.code.toLowerCase() }); ok(s === 200 && j.groups[0].n === 2, "join by code");
[s, j] = await call(B, "/groups/join", { code: "ZZZZZZ" }); ok(s === 400 && j.error === "no_group", "wrong code");
const now = Date.now(), from = now - 40 * 864e5;
[s] = await call(A, "/sync", { from, workouts: [{ t: now - 3600e3, n: "Грудь", sets: 18, vol: 5200, dur: 70, prs: 1 }, { t: now - 2 * 864e5, n: "Спина", sets: 16, vol: 6100, prs: 0 }], records: [{ t: now - 3600e3, ex: "Жим штанги лёжа", w: 80, r: 6, e: 96, d: 2.5 }] }); ok(s === 200, "sync A");
[s] = await call(B, "/sync", { from, workouts: [{ t: now - 5 * 3600e3, n: "Ноги", sets: 20, vol: 9800, prs: 2 }], records: [{ t: now - 5 * 3600e3, ex: "Присед", w: 100, r: 5, e: 116.7, d: 5 }, { t: now - 5 * 3600e3, ex: "Жим ногами", w: 200, r: 10, e: 266, d: 10 }] }); ok(s === 200, "sync B");
// повторная синхронизация не дублирует
[s] = await call(B, "/sync", { from, workouts: [{ t: now - 5 * 3600e3, n: "Ноги", sets: 20, vol: 9800, prs: 2 }], records: [{ t: now - 5 * 3600e3, ex: "Присед", w: 100, r: 5, e: 116.7, d: 5 }, { t: now - 5 * 3600e3, ex: "Жим ногами", w: 200, r: 10, e: 266, d: 10 }] });
const m0 = now - 30 * 864e5;
[s, j] = await call(A, `/board?group=${g.id}&from=${m0}&to=${now + 1000}`); console.log(JSON.stringify(j.rows));
ok(s === 200 && j.rows.length === 2 && j.rows[0].workouts + j.rows[1].workouts === 3, "board");
ok(j.rows.find(r => r.me).name === "Никита С.", "board marks me");
[s] = await call(A, "/sync", { from, workouts: [], records: [], rpg: { l: 4, xp: 5000 } }); ok(s === 200, "sync level");
[s, j] = await call(A, `/board?group=${g.id}&from=${m0}&to=${now + 1000}`);
ok(s === 200 && j.rows.find(r => r.me).lvl === 4 && j.rows.find(r => !r.me).lvl == null, "board shows level");
[s, j] = await call(B, `/feed?group=${g.id}`); ok(s === 200 && j.items.length === 3, "feed");
[s, j] = await call({ id: R + 2, first_name: "Чужой" }, `/feed?group=${g.id}`); ok(s === 403, "stranger blocked");
[s, j] = await call(B, "/groups/members", { id: g.id }); ok(s === 403 && j.error === "not_owner", "members: only owner");
[s, j] = await call(A, "/groups/members", { id: g.id }); ok(s === 200 && j.members.length === 1 && j.members[0].k === B.id && j.members[0].name === "Дима", "members list for owner");
[s, j] = await call(B, "/groups/kick", { id: g.id, uid: A.id }); ok(s === 403, "member can't kick");
[s, j] = await call(A, "/groups/kick", { id: g.id, uid: A.id }); ok(s === 400 && j.error === "self", "owner can't kick self");
[s, j] = await call(A, "/groups/kick", { id: g.id, uid: B.id }); ok(s === 200 && j.groups[0].n === 1, "owner kicks member");
[s, j] = await call(B, `/feed?group=${g.id}`); ok(s === 403, "kicked member loses access");
[s, j] = await call(A, "/groups/kick", { id: g.id, uid: B.id }); ok(s === 400 && j.error === "no_member", "kick twice");
[s, j] = await call(B, "/groups/join", { code: g.code }); ok(s === 200, "kicked member can rejoin by code");
[s, j] = await call(B, "/groups/leave", { id: g.id }); ok(s === 200 && j.groups.length === 0, "leave");
