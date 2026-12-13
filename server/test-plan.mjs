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




const R = Math.floor(Math.random() * 1e6) * 10 + 8000;
const A = { id: R, first_name: "Автор" }, B = { id: R + 1, first_name: "Друг" };
const plan = [{ n: "День A", m: "грудь", e: [["Жим штанги лёжа", "4×6-8"], ["Тяга штанги в наклоне", "4×8"]] }, { n: "День B", e: [["Присед со штангой", "5×5"]] }];
let [s, j] = await call(A, "/plan", { name: "Сила 2×", plan });
ok(s === 200 && /^P[A-Z0-9]{8}$/.test(j.code) && j.link.endsWith("p_" + j.code), "plan shared", j);
const code = j.code;
[s, j] = await call(A, "/plan", { name: "Сила 2×", plan }); ok(j.code === code, "same plan → same code", j);
[s, j] = await call(B, "/plan/get", { code }); ok(s === 200 && j.name === "Сила 2×" && j.author === "Автор" && j.plan.length === 2 && j.plan[0].e[0][0] === "Жим штанги лёжа" && !j.mine, "friend sees plan", j);
[s, j] = await call(B, "/plan/take", { code }); ok(s === 200, "take");
await call(B, "/plan/take", { code });
[s, j] = await call(A, "/plan/get", { code }); ok(j.takes === 1 && j.mine, "takes counted once, mine flag", j);
[s, j] = await call(B, "/plan/get", { code: "PNOPE1234" }); ok(s >= 400, "unknown code rejected", [s, j]);
[s, j] = await call(A, "/plan", { name: "x", plan: [{ n: "пусто", e: [] }] }); ok(s >= 400, "empty plan rejected", [s, j]);
await sleep(300); const m = take(); ok(m.some(x => x.chat_id === A.id && /взял твою программу/.test(x.text)), "author notified", m);
// inline
await hook({ inline_query: { id: "q1", from: B, query: "p_" + code, offset: "" } }); await sleep(400);
const iq = take().find(x => x.m === "answerInlineQuery"); ok(iq && iq.results[0].id === "plan" + code && /Взять программу/.test(JSON.stringify(iq.results[0].reply_markup)), "inline plan card", iq && iq.results[0]);
[s, j] = await call(A, "/plan", { name: "<img src=x onerror=alert(1)>", plan: [{ n: "<b>A</b>", e: [["Жим\"><script>", "3×5"]] }] });
[s, j] = await call(B, "/plan/get", { code: j.code }); ok(!/[<>"]/.test(j.name + JSON.stringify(j.plan.map(w => [w.n, ...w.e.flat()])).replace(/\\?"/g, "")) && j.plan[0].e[0][0].startsWith("Жим"), "markup stripped from shared plans", j);
mock.close(); process.exit(fails ? 1 : 0);
