// Проверка бота и уведомлений: мок Telegram на :9999, wrangler dev на :8787 (.dev.vars: BOT_TOKEN=test:token, TG_API=http://127.0.0.1:9999, DEV=1)
import http from "node:http";
import { createHmac, createHash } from "node:crypto";
const BASE = "http://127.0.0.1:8787", TOKEN = "test:token";
const sent = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => {
  const j = JSON.parse(b || "{}"); const m = req.url.split("/").pop(); sent.push({ m, ...j });
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(j.chat_id % 10 === 3 ? { ok: false, error_code: 403 } : { ok: true, result: {} })); }); }).listen(9999);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const take = () => sent.splice(0);
function initData(user) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
  p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update(TOKEN).digest()).update(dcs).digest("hex"));
  return p.toString();
}
const call = async (u, path, body) => { const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { Authorization: "tma " + initData(u), "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
const SECRET = createHash("sha256").update("ironlog-webhook:" + TOKEN).digest("hex").slice(0, 40);
const hook = async (upd, secret = SECRET) => (await fetch(BASE + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(upd) })).status;
const msg = (from, text, chat) => ({ message: { message_id: 1, from, chat: chat || { id: from.id, type: "private" }, text } });
let fails = 0; const ok = (c, m, extra) => { console.log(c ? "ok  " : "FAIL", m); if (!c) { fails++; if (extra) console.log(JSON.stringify(extra, null, 1).slice(0, 800)); } };



const R = Math.floor(Math.random() * 1e6) * 10 + 4000;
const A = { id: R, first_name: "Аня" }, B = { id: R + 1, first_name: "Боря" }, C = { id: R + 2, first_name: "Вова" };
let [s, j] = await call(A, "/groups", { name: "Тест" }); const g = j.groups[0];
await call(B, "/groups/join", { code: g.code }); await call(C, "/groups/join", { code: g.code });
[s, j] = await call(A, "/live", { on: true, n: "Фулбади 2: становая" }); ok(s === 200, "live on", j);
[s, j] = await call(B, "/board?group=" + g.id + "&from=" + (Date.now() - 20 * 864e5) + "&to=" + (Date.now() + 864e5));
const a = j.rows.find(r => r.name === "Аня"); ok(a && a.live && a.live.n === "Фулбади 2: становая" && a.live.m === 0, "teammate sees live", j.rows);
ok(!j.rows.some(r => "live_t" in r), "no raw columns leaked");
await call(A, "/live", { on: false }); [s, j] = await call(B, "/board?group=" + g.id + "&from=" + (Date.now() - 20 * 864e5) + "&to=" + (Date.now() + 864e5)); ok(!j.rows.find(r => r.name === "Аня").live, "live off");
const now = Date.now(), l = new Date(now + 300 * 60000), w0 = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - (l.getUTCDay() + 6) % 7) - 300 * 60000;
const t1 = Math.min(now - 60000, w0 + 3600e3), t2 = Math.min(now - 30000, w0 + 7200e3);
const wk = ts => ts.map(t => ({ t, n: "x", sets: 10, vol: 1000, dur: 50, prs: 0 }));
await call(A, "/sync", { from: w0 - 864e5, workouts: wk([t1, t2]), records: [], tz: 300 });
await call(B, "/sync", { from: w0 - 864e5, workouts: wk([t1, t2]), records: [], tz: 300 });
await call(C, "/sync", { from: w0 - 864e5, workouts: wk([t1]), records: [], tz: 300 });
[s, j] = await call(A, "/board?group=" + g.id + "&from=" + (Date.now() - 20 * 864e5) + "&to=" + (Date.now() + 864e5)); console.log(JSON.stringify(j.week));
ok(j.week && j.week.total === 3 && j.week.done === 2 && !j.week.closed && j.week.left[0].name === "Вова", "team week 2/3");
await call(C, "/sync", { from: w0 - 864e5, workouts: wk([t1, t2]), records: [], tz: 300 });
[s, j] = await call(A, "/board?group=" + g.id + "&from=" + (Date.now() - 20 * 864e5) + "&to=" + (Date.now() + 864e5)); ok(j.week.closed && j.week.streak === 1, "team week closed", j.week);
mock.close(); process.exit(fails ? 1 : 0);
