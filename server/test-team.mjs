// Командные функции: дуэль на неделю, командный босс, итог совместной тренировки.
// Мок Telegram на :9999, wrangler dev на :8787 (.dev.vars: BOT_TOKEN=test:token, TG_API=http://127.0.0.1:9999, DEV=1)
import http from "node:http";
import { createHmac, createHash } from "node:crypto";
const BASE = "http://127.0.0.1:8787", TOKEN = "test:token";
const sent = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => {
  const j = JSON.parse(b || "{}"); const m = req.url.split("/").pop(); sent.push({ m, ...j });
  res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ ok: true, result: {} })); }); }).listen(9999);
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
let fails = 0; const ok = (c, m, extra) => { console.log(c ? "ok  " : "FAIL", m); if (!c) { fails++; if (extra) console.log(JSON.stringify(extra, null, 1).slice(0, 1200)); } };

const R = Math.floor(Math.random() * 1e6) * 10 + 7000;
const A = { id: R, first_name: "Аня" }, B = { id: R + 1, first_name: "Боря" }, C = { id: R + 2, first_name: "Вова" }, X = { id: R + 4, first_name: "Чужой" };
let [s, j] = await call(A, "/groups", { name: "Тест" }); const g = j.groups[0];
await call(B, "/groups/join", { code: g.code }); await call(C, "/groups/join", { code: g.code });
const now = Date.now(), from = now - 40 * 864e5;
const W = (t, n = "Фулбади 1", sets = 15, vol = 4000) => ({ t, n, sets, vol, dur: 60, prs: 0 });
// история: всем по тренировке 10 дней назад (активны), у А и Б — жим
await call(A, "/sync", { from, workouts: [W(now - 10 * 864e5)], records: [], tops: [{ t: now - 10 * 864e5, ex: "Жим штанги лёжа", w: 80, r: 5, e: 93.3 }, { t: now - 10 * 864e5, ex: "Присед", w: 100, r: 5, e: 116.7 }], boss: { n: 40 }, tz: 300 });
await call(B, "/sync", { from, workouts: [W(now - 10 * 864e5)], records: [], tops: [{ t: now - 10 * 864e5, ex: "Жим штанги лёжа", w: 60, r: 8, e: 76 }], boss: { n: 30 }, tz: 300 });
await call(C, "/sync", { from, workouts: [W(now - 10 * 864e5)], records: [], tz: 300 });
await sleep(300); take();

// ---- дуэль ----
[s, j] = await call(A, "/duel/ex?group=" + g.id + "&uid=" + B.id); ok(s === 200 && j.ex.length === 1 && j.ex[0] === "Жим штанги лёжа", "common exercises", j);
[s, j] = await call(A, "/duel", { group: g.id, uid: A.id, kind: "workouts" }); ok(s === 400 && j.error === "self", "no duel with self");
[s, j] = await call(A, "/duel", { group: g.id, uid: X.id, kind: "workouts" }); ok(s === 400 && j.error === "not_member", "no duel with stranger", j);
[s, j] = await call(A, "/duel", { group: g.id, uid: B.id, kind: "steps" }); ok(s === 400 && j.error === "bad_kind", "bad kind");
[s, j] = await call(A, "/duel", { group: g.id, uid: B.id, kind: "workouts" }); ok(s === 200 && j.id, "challenge", j);
const d1 = j.id;
await sleep(300); let m = take();
const inv = m.find(x => x.chat_id === B.id);
ok(inv && /вызывает тебя на дуэль/.test(inv.text) && inv.reply_markup.inline_keyboard[0][0].callback_data === "d:y:" + d1, "bot sends challenge with buttons", m);
[s, j] = await call(B, "/duel", { group: g.id, uid: A.id, kind: "volume" }); ok(s === 400 && j.error === "duel_exists", "one duel per pair");
[s, j] = await call(B, "/duels?group=" + g.id); ok(s === 200 && j.duels.length === 1 && j.duels[0].incoming && j.duels[0].opp === "Аня" && j.mates.length === 2, "incoming duel visible", j);
// чужой не может принять
ok(await hook({ callback_query: { id: "q1", from: C, data: "d:y:" + d1, message: { message_id: 5, chat: { id: C.id } } } }) === 200, "hook stranger");
await sleep(300); m = take(); ok(m.some(x => x.m === "answerCallbackQuery" && /не тебе/.test(x.text)), "stranger can't accept", m);
ok(await hook({ callback_query: { id: "q2", from: B, data: "d:y:" + d1, message: { message_id: 6, chat: { id: B.id } } } }) === 200, "hook accept");
await sleep(400); m = take();
ok(m.some(x => x.chat_id === A.id && /принял вызов/.test(x.text)) && m.some(x => x.m === "editMessageReplyMarkup"), "accept by button → challenger told", m);
[s, j] = await call(A, "/duels?group=" + g.id); const v1 = j.duels[0];
ok(v1.status === "on" && v1.me === 0 && v1.them === 0 && v1.t1 > now + 2 * 864e5, "duel on, starts from zero", v1);
const t1 = v1.t1;
await sleep(1500); const tn = Date.now() - 900; // после начала дуэли, но не в будущем
// тренировки после начала: у Б две, у А одна
await call(A, "/sync", { from, workouts: [W(now - 10 * 864e5), W(tn, "x", 18, 5000)], records: [], tz: 300 });
await call(B, "/sync", { from, workouts: [W(now - 10 * 864e5), W(tn + 100, "x", 16, 3000), W(tn + 200, "y", 12, 2500)], records: [], tz: 300 });
[s, j] = await call(A, "/duels?group=" + g.id); ok(j.duels[0].me === 1 && j.duels[0].them === 2 && j.duels[0].lead === "them", "live score", j.duels[0]);
await sleep(300); take();
await fetch(BASE + "/__cron?now=" + (t1 + 60000)); await sleep(500); m = take();
const res = m.filter(x => /Дуэль недели/.test(x.text || ""));
ok(res.length === 2 && res.every(x => /победил <b>Боря<\/b>/.test(x.text)), "winner announced to both", m);
[s, j] = await call(A, "/duels?group=" + g.id); ok(j.duels[0].status === "done" && j.duels[0].result === "lose", "finished: A lost", j.duels[0]);
[s, j] = await call(B, "/duels?group=" + g.id); ok(j.duels[0].result === "win", "finished: B won");
await fetch(BASE + "/__cron?now=" + (t1 + 2 * 60000)); await sleep(300); ok(!take().some(x => /Дуэль недели/.test(x.text || "")), "announced once");

// дуэль на упражнение: прирост к своему лучшему
[s, j] = await call(B, "/duel", { group: g.id, uid: A.id, kind: "ex", ex: "Жим штанги лёжа" }); const d2 = j.id; ok(s === 200, "exercise duel");
[s, j] = await call(A, "/duel/answer", { id: d2, yes: true }); ok(s === 200 && j.status === "on", "accept in app");
await sleep(1500); const tA = Date.now() - 900;
// А: 82,5×5 (+2,9%), Б: 65×8 (+8,3%) — Б слабее, но прибавил больше
await call(A, "/sync", { from, workouts: [W(now - 10 * 864e5), W(tA)], records: [], tops: [{ t: now - 10 * 864e5, ex: "Жим штанги лёжа", w: 80, r: 5, e: 93.3 }, { t: tA, ex: "Жим штанги лёжа", w: 82.5, r: 5, e: 96.25 }], tz: 300 });
await call(B, "/sync", { from, workouts: [W(now - 10 * 864e5), W(tA)], records: [], tops: [{ t: now - 10 * 864e5, ex: "Жим штанги лёжа", w: 60, r: 8, e: 76 }, { t: tA, ex: "Жим штанги лёжа", w: 65, r: 8, e: 82.33 }], tz: 300 });
[s, j] = await call(A, "/duels?group=" + g.id); const v2 = j.duels.find(x => x.id === d2);
ok(v2 && v2.status === "on" && Math.abs(v2.me - 3.2) < 0.2 && Math.abs(v2.them - 8.3) < 0.2 && /82,5×5/.test(v2.meTxt), "exercise duel score in %", v2);
// отказ и отмена
[s, j] = await call(C, "/duel", { group: g.id, uid: A.id, kind: "volume" }); const d3 = j.id;
[s, j] = await call(A, "/duel/answer", { id: d3, yes: false }); ok(s === 200 && j.status === "no", "decline");
await sleep(300); m = take(); ok(m.some(x => x.chat_id === C.id && /не готов/.test(x.text)), "challenger told about decline", m);
[s, j] = await call(C, "/duel", { group: g.id, uid: B.id, kind: "volume" }); const d4 = j.id;
[s, j] = await call(B, "/duel/cancel", { id: d4 }); ok(s === 400, "only challenger cancels");
[s, j] = await call(C, "/duel/cancel", { id: d4 }); ok(s === 200, "challenger cancels");
// сгорает через 3 дня
[s, j] = await call(C, "/duel", { group: g.id, uid: B.id, kind: "workouts" }); const d5 = j.id; await sleep(200); take();
await fetch(BASE + "/__cron?now=" + (Date.now() + 3 * 864e5 + 3600e3)); await sleep(400); m = take();
ok(m.some(x => x.chat_id === C.id && /сгорел/.test(x.text)), "unanswered challenge expires", m);
[s, j] = await call(B, "/duel/answer", { id: d5, yes: true }); ok(s === 200 && j.status === "no", "expired can't be accepted", j);

// ---- командный босс ----
[s, j] = await call(C, "/board?group=" + g.id + "&from=" + (now - 20 * 864e5) + "&to=" + (now + 864e5));
const b = j.boss;
ok(b && b.hp === 40 + 30 + 30 && b.by.length === 3 && b.name, "team boss: HP = plans of active members (default 30)", b);
const w0 = b.ends - 7 * 864e5, inWeek = x => x.t >= w0;
ok(b.dmg === b.by.reduce((a, r) => a + r.dmg, 0), "damage = sum of members' sets", b);
// добить: С делает большую тренировку → вся команда получает сообщение
await sleep(300); take();
await call(C, "/sync", { from, workouts: [W(now - 10 * 864e5), W(Date.now() + 6000, "Добивание", 120, 9000)], records: [], tz: 300 });
await sleep(600); m = take();
ok(m.filter(x => /победили босса недели/.test(x.text || "")).length === 3 && m.some(x => /Последний удар — <b>Вова<\/b>/.test(x.text || "")), "boss kill → whole team told once", m);
[s, j] = await call(A, "/board?group=" + g.id + "&from=" + (now - 20 * 864e5) + "&to=" + (now + 864e5)); ok(j.boss.kill && j.boss.left === 0, "boss shown defeated", j.boss);
await call(C, "/sync", { from, workouts: [W(now - 10 * 864e5), W(Date.now() + 6000, "Добивание", 121, 9000)], records: [], tz: 300 });
await sleep(400); ok(!take().some(x => /победили босса/.test(x.text || "")), "kill message not repeated");

// ---- итог совместной тренировки ----
[s, j] = await call(A, "/session", {}); const code = j.code;
[s, j] = await call(B, "/session/join", { code }); ok(s === 200 && j.members.length === 2, "joined session");
[s, j] = await call(A, "/session/push", { state: { n: "Фулбади", ex: "Жим", sd: 3, st: 12, vol: 1800, rs: 90, sn: "3/4", recs: ["Жим лёжа 85×5"] } });
const me = j.members.find(x => x.me); ok(me.st.rs === 90 && me.st.sn === "3/4" && me.st.recs[0] === "Жим лёжа 85×5" && me.st.rec === 1 && me.ago != null && me.ago < 5000, "push keeps rest, set and records", me);
await sleep(300); take();
await call(A, "/session/push", { state: { n: "Фулбади", sd: 12, st: 12, vol: 6200, recs: ["Жим лёжа 85×5"] }, done: true });
await sleep(300); ok(!take().some(x => /Итог совместной/.test(x.text || "")), "no summary until everyone is done");
await call(B, "/session/push", { state: { n: "Фулбади", sd: 10, st: 12, vol: 4100 }, done: true });
await sleep(500); m = take().filter(x => /Итог совместной/.test(x.text || ""));
ok(m.length === 2 && /На всех: <b>10,3 т<\/b> · 22 подхода/.test(m[0].text) && /🥇 Аня/.test(m[0].text) && /Аня: Жим лёжа 85×5/.test(m[0].text), "summary to both: total, order, records", m);
await call(B, "/session/push", { state: { n: "Фулбади", sd: 10, st: 12, vol: 4100 }, done: true }); await sleep(300);
ok(!take().some(x => /Итог совместной/.test(x.text || "")), "summary sent once");

mock.close();
console.log(fails ? "TEAM TESTS FAILED: " + fails : "team tests passed");
process.exit(fails ? 1 : 0);
