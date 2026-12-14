// Этап 0: визиты, отзывы, /stats (мок Telegram на :9999; .dev.vars: BOT_TOKEN=test:token, TG_API=http://127.0.0.1:9999, DEV=1, ADMIN_USERNAME=Boss_Test)
import http from "node:http";
import { createHmac, createHash } from "node:crypto";
const BASE = "http://127.0.0.1:8787", TOKEN = "test:token", ADMIN = { id: 777, first_name: "Админ", username: "boss_test" };
const sent = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => { sent.push({ m: req.url.split("/").pop(), ...JSON.parse(b || "{}") }); res.setHeader("Content-Type", "application/json"); res.end('{"ok":true,"result":{}}'); }); }).listen(9999);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function initData(user) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
  p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update(TOKEN).digest()).update(dcs).digest("hex"));
  return p.toString();
}
const call = async (u, path, body) => { const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { Authorization: "tma " + initData(u), "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
const SECRET = createHash("sha256").update("ironlog-webhook:" + TOKEN).digest("hex").slice(0, 40);
const hook = upd => fetch(BASE + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify(upd) });
const msg = (from, text) => ({ message: { message_id: 1, from, chat: { id: from.id, type: "private" }, text } });
let fails = 0; const ok = (c, m, x) => { console.log(c ? "ok  " : "FAIL", m); if (!c) { fails++; if (x) console.log(JSON.stringify(x).slice(0, 600)); } };

await call(ADMIN, "/me");
const U = { id: Math.floor(Math.random() * 1e6) * 10 + 5000, first_name: "Тест", username: "tester" };
let [s, j] = await call(U, "/me"); ok(s === 200 && j.premium === false && j.premiumUntil === null, "me → premium false");
[s, j] = await call(U, "/feedback", { text: "x" }); ok(s === 400 && j.error === "empty", "feedback too short rejected");
sent.splice(0);
[s, j] = await call(U, "/feedback", { text: "Хочу <график> жима" }); await sleep(300);
ok(s === 200 && j.ok, "feedback saved");
ok(sent.some(x => x.chat_id === 777 && /Отзыв/.test(x.text) && /&lt;график&gt;/.test(x.text) && /@tester/.test(x.text)), "feedback forwarded to admin, escaped", sent);
for (let i = 0; i < 4; i++) await call(U, "/feedback", { text: "ещё " + i });
[s, j] = await call(U, "/feedback", { text: "шестое" }); ok(s === 400 && j.error === "too_many", "feedback daily limit");
sent.splice(0); await hook(msg(U, "/stats")); await sleep(400);
ok(sent.length === 1 && !/Hashmark · статистика/.test(sent[0].text), "non-admin /stats → help only", sent);
sent.splice(0); await hook(msg(ADMIN, "/stats")); await sleep(500);
ok(sent.length === 1 && /статистика/.test(sent[0].text) && /Открывали сегодня: <b>[1-9]/.test(sent[0].text) && /Отзывов за 7 дней: ([5-9]|\d{2,})/.test(sent[0].text), "admin /stats", sent);
console.log(sent[0] && sent[0].text);
mock.close(); process.exitCode = fails ? 1 : 0;
