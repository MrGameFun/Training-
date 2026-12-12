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




const R = Math.floor(Math.random() * 1e6) * 10 + 6000;
const A = { id: R, first_name: "Ник" };
let [s, j] = await call(A, "/groups", { name: "М" }); const g = j.groups[0];
const now = Date.now(), from = now - 30 * 864e5, W = (t, n) => ({ t, n, sets: 10, vol: 1000, dur: 50, prs: 0 });
const q = () => call(A, "/board?group=" + g.id + "&from=" + from + "&to=" + (now + 864e5));
// телефон: 3 тренировки
await call(A, "/sync", { sv: 2, from, del: [], workouts: [W(now - 5e8, "a"), W(now - 3e8, "b"), W(now - 1e8, "c")], records: [], tz: 300 });
[s, j] = await q(); ok(j.rows[0].workouts === 3, "phone synced 3", j.rows);
// старый ноутбук: знает только одну, старого формата (без del) — ничего не стирает
await call(A, "/sync", { from, workouts: [W(now - 5e8, "a")], records: [], tz: 300 });
[s, j] = await q(); ok(j.rows[0].workouts === 3, "stale device does not wipe", j.rows);
// телефон удалил «b»
await call(A, "/sync", { sv: 2, from, del: [now - 3e8], workouts: [W(now - 5e8, "a"), W(now - 1e8, "c")], records: [], tz: 300 });
[s, j] = await q(); ok(j.rows[0].workouts === 2, "explicit delete works", j.rows);
mock.close(); process.exit(fails ? 1 : 0);
