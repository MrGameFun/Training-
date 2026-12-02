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

const R = Math.floor(Math.random() * 1e6) * 10 + 1000;
const A = { id: R, first_name: "Никита", last_name: "Северин" }, B = { id: R + 1, first_name: "Дима" }, X = { id: R + 3, first_name: "Блок" };
const now = Date.now(), from = now - 40 * 864e5;
let [s, j] = await call(A, "/groups", { name: "Зал" }); const g = j.groups[0];
take();
[s, j] = await call(B, "/groups/join", { code: g.code }); await sleep(400);
let m = take(); ok(m.some(x => x.chat_id === A.id && /Дима<\/b> теперь в команде/.test(x.text)), "join → owner notified", m);

// первая синхронизация не шлёт рекорды; вторая — шлёт только новый
await call(A, "/sync", { from, workouts: [{ t: now - 3 * 864e5, n: "Грудь", sets: 10, vol: 4000, prs: 1 }], records: [{ t: now - 3 * 864e5, ex: "Жим лёжа", w: 75, r: 8, e: 95, d: 4 }], sched: { mode: "week", gym: [0, 1, 2, 3, 4, 5, 6] }, next: "Фулбади 3", tz: 300 });
await sleep(300); ok(take().length === 0, "first sync → no spam");
await call(A, "/sync", { from, workouts: [{ t: now - 3 * 864e5, n: "Грудь", sets: 10, vol: 4000, prs: 1 }, { t: now - 600e3, n: "Ноги", sets: 12, vol: 7000, prs: 1 }], records: [{ t: now - 3 * 864e5, ex: "Жим лёжа", w: 75, r: 8, e: 95, d: 4 }, { t: now - 600e3, ex: "Присед", w: 100, r: 5, e: 116.7, d: 6.7 }], sched: { mode: "week", gym: [0, 1, 2, 3, 4, 5, 6] }, next: "Фулбади 3", tz: 300 });
await sleep(400); m = take();
ok(m.length === 1 && m[0].chat_id === B.id && /Никита С\.<\/b> побил рекорд/.test(m[0].text) && /Присед/.test(m[0].text) && !/Жим/.test(m[0].text), "new record → friend notified, old one not", m);
ok(m[0] && m[0].reply_markup && m[0].reply_markup.inline_keyboard[0][0].url.includes("IronGymLog_bot/app"), "message has Open button");

ok(await hook(msg(A, "/top"), "wrong") === 401, "webhook rejects wrong secret");
await hook(msg(B, "/start")); await sleep(300); m = take(); ok(m[0] && m[0].chat_id === B.id && /IronLog/.test(m[0].text), "/start", m);
await hook(msg(A, "/top")); await sleep(300); m = take(); ok(m[0] && /🥇 <b>Никита С\.<\/b> — 2[0-9] очк/.test(m[0].text) && /Дима/.test(m[0].text), "/top private", m);
console.log(m[0] && m[0].text);
await hook(msg(B, "/records")); await sleep(300); m = take(); ok(m[0] && /Присед/.test(m[0].text) && /Жим лёжа/.test(m[0].text), "/records", m);
await hook(msg(B, "/me")); await sleep(300); m = take(); ok(m[0] && /Тренировок: <b>0/.test(m[0].text) && /2-е место из 2/.test(m[0].text), "/me", m);
console.log(m[0] && m[0].text);
await hook(msg(A, "/remind")); await sleep(300); m = take(); ok(m[0] && /выключены/.test(m[0].text), "/remind off", m);
await hook(msg(A, "/remind")); await sleep(300); m = take(); ok(m[0] && /включены/.test(m[0].text), "/remind on", m);
await hook(msg(A, "просто текст")); await sleep(300); m = take(); ok(m[0] && /\/top/.test(m[0].text), "plain text → help");

// групповой чат
const chat = { id: -100500 - R, type: "supergroup", title: "Качалка" };
await hook({ my_chat_member: { chat, from: A, new_chat_member: { status: "member" } } }); await sleep(300); m = take(); ok(m[0] && m[0].chat_id === chat.id && /\/top/.test(m[0].text), "added to group → greeting", m);
await hook(msg(B, "/top@IronGymLog_bot", chat)); await sleep(300); m = take(); ok(m[0] && m[0].chat_id === chat.id && /привязан/.test(m[0].text), "/top in group auto-links", m);
await hook(msg(B, "/top@OtherBot", chat)); await sleep(300); ok(take().length === 0, "commands for other bots ignored");
await call(B, "/sync", { from, workouts: [{ t: now - 3 * 864e5, n: "Спина", sets: 10, vol: 3000, prs: 0 }], records: [], tz: 300 });
await call(B, "/sync", { from, workouts: [{ t: now - 3 * 864e5, n: "Спина", sets: 10, vol: 3000, prs: 0 }, { t: now - 60e3, n: "Спина", sets: 10, vol: 3500, prs: 1 }], records: [{ t: now - 60e3, ex: "Тяга", w: 80, r: 8, e: 101, d: 3 }], tz: 300 });
await sleep(400); m = take(); ok(m.some(x => x.chat_id === A.id) && m.some(x => x.chat_id === chat.id), "record → friend + group chat", m);

// блокировка бота
await call(X, "/groups/join", { code: g.code }); await sleep(300); take();
await call(A, "/sync", { from, workouts: [], records: [{ t: now - 30e3, ex: "Жим стоя", w: 50, r: 5, e: 58, d: 2 }], tz: 300 }); await sleep(400);
m = take(); ok(m.some(x => x.chat_id === X.id), "tries blocked user once");
await call(A, "/sync", { from, workouts: [], records: [{ t: now - 30e3, ex: "Жим стоя", w: 50, r: 5, e: 58, d: 2 }, { t: now - 20e3, ex: "Подъём", w: 20, r: 10, e: 26, d: 1 }], tz: 300 }); await sleep(400);
m = take(); ok(!m.some(x => x.chat_id === X.id) && m.some(x => x.chat_id === B.id), "blocked user skipped afterwards", m);

// cron: напоминание в 10:00 по UTC+5 (A тренировался сегодня? — сделаем завтра)
const d = new Date(now + 300 * 60000); const tomorrow10 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 10) - 300 * 60000;
await fetch(BASE + "/__cron?now=" + tomorrow10); await sleep(300); m = take().filter(x => x.chat_id === A.id);
ok(m.length === 1 && /день зала/.test(m[0].text) && /Фулбади 3/.test(m[0].text), "gym-day reminder", m);
await fetch(BASE + "/__cron?now=" + (tomorrow10 + 60e3)); await sleep(300); ok(!take().some(x => x.chat_id === A.id), "reminder once per day");
await fetch(BASE + "/__cron?now=" + (tomorrow10 + 3600e3)); await sleep(300); ok(!take().some(x => /день зала/.test(x.text || "")), "no reminder at 11:00");
// итоги месяца: 1-е число следующего месяца, 10:00 UTC+5
const first10 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 10) - 300 * 60000;
await fetch(BASE + "/__cron?now=" + first10); await sleep(500); m = take().filter(x => /Итоги/.test(x.text || ""));
ok(m.some(x => x.chat_id === A.id) && m.some(x => x.chat_id === B.id) && m.some(x => x.chat_id === chat.id), "month summary to members + chat", m.map(x => x.chat_id));
console.log(m[0] && m[0].text);
await fetch(BASE + "/__cron?now=" + (first10 + 1000)); await sleep(300); ok(!take().some(x => /Итоги/.test(x.text || "")), "summary only once");
await hook({ my_chat_member: { chat, from: A, new_chat_member: { status: "kicked" } } });
mock.close(); process.exit(fails ? 1 : 0);
