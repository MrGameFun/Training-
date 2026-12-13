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


const R = Math.floor(Math.random() * 1e6) * 10 + 2000;
const O = { id: 511400351, first_name: "Owner", username: "MrGameFun" }, U = { id: R + 1, first_name: "Чужой", username: "someone" };
const CH = { id: -100000 - R, type: "channel", title: "IronLog" };
let m;
// чужой добавил бота в канал — не привязываем
await hook({ my_chat_member: { chat: CH, from: U, new_chat_member: { status: "administrator" } } }); await sleep(300); take();
await hook(msg(O, "/channel")); await sleep(300); m = take(); ok(m[0] && /не подключён/.test(m[0].text), "stranger can't bind channel", m);
// владелец добавил — привязали
await hook({ my_chat_member: { chat: CH, from: O, new_chat_member: { status: "administrator" } } }); await sleep(300); m = take();
ok(m.some(x => x.chat_id === O.id && /подключён/.test(x.text)), "owner binds channel", m);
// /post от чужого — обычная справка
await hook(msg(U, "/post привет")); await sleep(300); m = take(); ok(m[0] && !/Черновик/.test(m[0].text), "stranger /post ignored", m);
await hook(msg(O, "/post Всем <b>привет</b> из зала")); await sleep(300); m = take();
const dr = m.find(x => /Черновик/.test(x.text || "")); ok(dr && /&lt;b&gt;/.test(dr.text), "draft sent and escaped", m);
const data = dr.reply_markup.inline_keyboard[0][0].callback_data;
await hook({ callback_query: { id: "1", from: U, data } }); await sleep(300); m = take(); ok(m.some(x => x.m === "answerCallbackQuery" && /владелец/.test(x.text)) && !m.some(x => x.chat_id === CH.id), "stranger can't publish", m);
await hook({ callback_query: { id: "2", from: O, data, message: { message_id: 5, chat: { id: O.id } } } }); await sleep(300); m = take();
ok(m.some(x => x.chat_id === CH.id && /привет/.test(x.text)), "owner publishes to channel", m);
await hook({ callback_query: { id: "3", from: O, data } }); await sleep(300); m = take(); ok(!m.some(x => x.chat_id === CH.id), "draft publishes once", m);
// автопосты: тренировка на прошлой неделе, потом понедельник 10:00 UTC+5
const now = Date.now();
await call(U, "/sync", { from: now - 20 * 864e5, workouts: [{ t: now - 2 * 864e5, n: "Грудь", sets: 12, vol: 4200, dur: 60, prs: 1 }], records: [], tz: 300 });
const l = new Date(now + 300 * 60000); let mon = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() + ((8 - l.getUTCDay()) % 7 || 7), 10) - 300 * 60000;
await fetch(BASE + "/__cron?now=" + mon); await sleep(500); m = take().filter(x => x.chat_id === CH.id);
ok(m.some(x => /Неделя в IronLog/.test(x.text)), "weekly post", m); if (m[0]) console.log(m[0].text);
await fetch(BASE + "/__cron?now=" + (mon + 1000)); await sleep(300); ok(!take().some(x => x.chat_id === CH.id), "weekly once");
// канал удалил бота — отвязали
await hook({ my_chat_member: { chat: CH, from: O, new_chat_member: { status: "left" } } }); await sleep(300); take();
await hook(msg(O, "/channel")); await sleep(300); m = take(); ok(m[0] && /не подключён/.test(m[0].text), "unbind on leave", m);
mock.close(); process.exit(fails ? 1 : 0);
