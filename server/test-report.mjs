// Личные сводки: недельная по понедельникам и месячная 1-го числа (мок Telegram на :9999, wrangler dev на :8787)
import http from "node:http";
import { createHmac, createHash } from "node:crypto";
const BASE = "http://127.0.0.1:8787", TOKEN = "test:token";
const sent = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => { const j = JSON.parse(b || "{}"); sent.push(j); res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ ok: true, result: {} })); }); }).listen(9999);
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
const hook = async upd => (await fetch(BASE + "/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify(upd) })).status;
const msg = (from, text) => ({ message: { message_id: 1, from, chat: { id: from.id, type: "private" }, text } });
let fails = 0; const ok = (c, m, extra) => { console.log(c ? "ok  " : "FAIL", m); if (!c) { fails++; if (extra) console.log(JSON.stringify(extra, null, 1).slice(0, 1500)); } };
const cron = async t => { await fetch(BASE + "/__cron?now=" + t); await sleep(500); };

const R = Math.floor(Math.random() * 1e6) * 10 + 7001, D = 864e5, TZ = 300;
const P = { id: R, first_name: "Фархат" }, Q = { id: R + 1, first_name: "Тихий" };
// понедельник этой недели, 00:00 по UTC+5
const l = new Date(Date.now() + TZ * 60000), M = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - (l.getUTCDay() + 6) % 7) - TZ * 60000;
const mon10 = M + 10 * 3600e3;
const W = [
  { t: M - 35 * D, n: "Фулбади 5: рельеф и руки", sets: 28, vol: 8000, prs: 0 },
  { t: M - 13 * D, n: "Фулбади 3: плечи и подтягивания", sets: 28, vol: 12800, dur: 86, prs: 0 },
  { t: M - 11 * D, n: "Фулбади 4: объём груди и спины", sets: 28, vol: 10300, dur: 80, prs: 0 },
  { t: M - 6 * D, n: "Фулбади 4: объём груди и спины", sets: 28, vol: 9400, dur: 95, prs: 1 },
  { t: M - 2 * D, n: "Фулбади 3: плечи и подтягивания", sets: 29, vol: 14100, dur: 70, prs: 2 },
];
const RC = [
  { t: M - 13 * D, ex: "Жим штанги лёжа", w: 55, r: 8, e: 69.7, d: 4 },
  { t: M - 2 * D, ex: "Жим штанги лёжа", w: 60, r: 8, e: 76, d: 4 },
  { t: M - 6 * D, ex: "Жим ногами", w: 80, r: 20, e: 133, d: 4 },
];
await call(P, "/sync", { from: M - 60 * D, workouts: W, records: RC, tz: TZ, sched: { mode: "week", gym: [1, 3, 5] } });
await call(Q, "/sync", { from: M - 60 * D, workouts: [{ t: M - 50 * D, n: "Ноги", sets: 10, vol: 3000, prs: 0 }], records: [], tz: TZ });
await hook(msg(P, "/start")); await hook(msg(Q, "/start")); await sleep(300); take();

await cron(mon10);
let m = take(), p = m.filter(x => x.chat_id === P.id);
ok(p.length === 1 && /Твоя неделя/.test(p[0].text), "weekly report sent", m);
const tx = p[0] ? p[0].text : ""; if (process.env.SHOW) console.log("<<<" + tx + ">>>");
ok(/Тренировок: <b>2<\/b> из 3 по графику/.test(tx), "workouts vs schedule", tx);
ok(/Тоннаж: <b>23,5 т<\/b> \(\+2% к прошлой неделе\)/.test(tx), "tonnage and change", tx);
ok(/Жим штанги лёжа 60×8 <i>\(\+9%\)<\/i>/.test(tx), "record with gain", tx);
ok(/Давно не было: Фулбади 1, Фулбади 2/.test(tx), "skipped rotation days flagged", tx);
ok(/Фулбади 3: плечи и подтягивания — тоннаж \+10% к прошлому разу/.test(tx), "same-workout progress", tx);
ok(tx.split("💡").length - 1 <= 2 && /\/report/.test(tx), "at most two tips + opt-out", tx);
ok(!m.some(x => x.chat_id === Q.id && /Твоя неделя/.test(x.text || "")), "inactive for weeks → no report", m.filter(x => x.chat_id === Q.id));
await cron(mon10 + 60e3);
ok(!take().some(x => x.chat_id === P.id && /Твоя неделя/.test(x.text || "")), "not sent twice");
// месячная: 1-е число текущего месяца в 10:00 — разбор прошлого месяца
const ml = new Date(M + TZ * 60000), m1 = Date.UTC(ml.getUTCFullYear(), ml.getUTCMonth() + 1, 1) - TZ * 60000 + 10 * 3600e3;
await cron(m1); m = take().filter(x => x.chat_id === P.id);
ok(m.some(x => /📆 <b>Твой /.test(x.text)), "monthly report on the 1st", m);
// выключить
await hook(msg(P, "/report")); await sleep(300); m = take();
ok(m.some(x => x.chat_id === P.id && /Сводки выключены/.test(x.text)), "/report turns off", m);
await cron(mon10 + 7 * D); 
ok(!take().some(x => x.chat_id === P.id && /Твоя неделя/.test(x.text || "")), "off → no weekly report");
await hook(msg(P, "/report")); await sleep(300);
ok(take().some(x => x.chat_id === P.id && /Сводки включены/.test(x.text)), "/report turns back on");
mock.close(); process.exit(fails ? 1 : 0);
