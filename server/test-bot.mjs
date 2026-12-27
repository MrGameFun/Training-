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
let fails = 0; const ok = (c, m, extra) => { console.log(c ? "ok  " : "FAIL", m); if (!c) { fails++; if (extra) console.log(typeof extra === "string" ? extra.slice(0, 1500) : JSON.stringify(extra, null, 1).slice(0, 800)); } };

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
ok(m[0] && m[0].reply_markup && m[0].reply_markup.inline_keyboard[0][0].callback_data === "r:0:" + A.id + ":" + (now - 600e3) && m[0].reply_markup.inline_keyboard[1][0].url.includes("IronGymLog_bot/app"), "record message has reactions + Open button", m[0] && m[0].reply_markup);

ok(await hook(msg(A, "/top"), "wrong") === 401, "webhook rejects wrong secret");
await hook(msg(B, "/start")); await sleep(300); m = take(); ok(m[0] && m[0].chat_id === B.id && /Hashmark/.test(m[0].text), "/start", m);
await hook(msg(A, "/top")); await sleep(300); m = take(); ok(m[0] && /🥇 <b>Никита С\.<\/b> — \d+ очк/.test(m[0].text) && /Дима/.test(m[0].text), "/top private", m);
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
// по воскресеньям «завтра» — понедельник, и в 10:00 приходит ещё недельная сводка: смотрим только напоминание
await fetch(BASE + "/__cron?now=" + tomorrow10); await sleep(300); m = take().filter(x => x.chat_id === A.id && !/Твоя неделя/.test(x.text || ""));
ok(m.length === 1 && /день зала/.test(m[0].text) && /Фулбади 3/.test(m[0].text), "gym-day reminder", m);
await fetch(BASE + "/__cron?now=" + (tomorrow10 + 60e3)); await sleep(300); ok(!take().some(x => x.chat_id === A.id), "reminder once per day");
await fetch(BASE + "/__cron?now=" + (tomorrow10 + 3600e3)); await sleep(300); ok(!take().some(x => /день зала/.test(x.text || "")), "no reminder at 11:00");
// итоги месяца: 1-е число следующего месяца, 10:00 UTC+5
const first10 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 10) - 300 * 60000;
await fetch(BASE + "/__cron?now=" + first10); await sleep(500); m = take().filter(x => /Итоги/.test(x.text || ""));
ok(m.some(x => x.chat_id === A.id) && m.some(x => x.chat_id === B.id) && m.some(x => x.chat_id === chat.id), "month summary to members + chat", m.map(x => x.chat_id));
console.log(m[0] && m[0].text);
await fetch(BASE + "/__cron?now=" + (first10 + 1000)); await sleep(300); ok(!take().some(x => /Итоги/.test(x.text || "")), "summary only once");
// реакции из Telegram
const rt = now - 20e3, cb = (from, k) => ({ callback_query: { id: "q" + Math.random(), from, data: "r:" + k + ":" + A.id + ":" + rt, message: { message_id: 77, chat: { id: from.id, type: "private" } } } });
take();
await hook(cb(B, 0)); await sleep(400); m = take();
ok(m.some(x => x.m === "answerCallbackQuery" && x.text === "Ты поставил 🔥"), "reaction toast", m);
ok(m.some(x => x.m === "editMessageReplyMarkup" && x.reply_markup.inline_keyboard[0][0].text === "🔥 1"), "buttons show count");
ok(m.some(x => x.m === "sendMessage" && x.chat_id === A.id && /Дима<\/b> оценил твой рекорд: Подъём/.test(x.text)), "author notified", m);
await hook(cb(B, 1)); await sleep(400); m = take();
ok(m.some(x => x.m === "editMessageReplyMarkup" && x.reply_markup.inline_keyboard[0][0].text === "🔥" && x.reply_markup.inline_keyboard[0][1].text === "💪 1") && !m.some(x => x.m === "sendMessage"), "change reaction, no second notification", m);
await hook(cb(B, 1)); await sleep(400); m = take(); ok(m.some(x => x.text === "Реакция убрана"), "same again removes");
await hook(cb(A, 0)); await sleep(400); m = take(); ok(m.some(x => x.text === "Это твой рекорд 😉"), "own record");
// реакции из приложения
[s, j] = await call(B, "/react", { author: A.id, t: rt, k: 2 }); ok(s === 200 && j.counts[2] === 1 && j.mine === 2, "react via API", j);
[s, j] = await call(B, "/feed?group=" + g.id); const it = j.items.find(x => x.ex === "Подъём");
ok(it && it.rx[2] === 1 && it.mine === 2 && it.uid === A.id, "feed has reactions", it);
// резервная копия
const data = JSON.stringify({ h: [{ n: "a" }, { n: "b" }], plan: null });
[s, j] = await call(A, "/backup", { data }); ok(s === 200 && j.n === 2, "backup saved", j);
[s, j] = await call(A, "/backup?meta=1"); ok(j.n === 2 && j.t > 0 && !j.data, "backup meta");
[s, j] = await call(A, "/backup"); ok(j.data === data, "backup restore");
[s, j] = await call(B, "/backup"); ok(j.n === 0 && !j.data, "other user's backup is separate");
[s, j] = await call(A, "/backup", { data: "x".repeat(1500001) }); ok(s === 400 && j.error === "too_big", "backup size limit");
[s, j] = await call(A, "/backup", { data: "{bad" }); ok(s === 400, "backup bad data");
// карточка + inline
const jpg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(5000, 7)]);
[s, j] = await call(A, "/card", { jpg: jpg.toString("base64"), t: now - 600e3, n: "Ноги", vol: 7000, recs: 1, dur: 55 }); ok(s === 200 && /\/card\/[A-Za-z0-9]{16}\.jpg$/.test(j.url), "card upload", j);
const cr = await fetch(j.url.replace(/^https?:\/\/[^/]+/, BASE)); const cb2 = Buffer.from(await cr.arrayBuffer());
ok(cr.status === 200 && cr.headers.get("content-type") === "image/jpeg" && cb2.equals(jpg), "card served as jpeg", { st: cr.status, len: cb2.length });
[s, j] = await call(A, "/card", { jpg: Buffer.from("notjpeg").toString("base64"), t: now }); ok(s === 400, "non-jpeg rejected");
take(); await hook({ inline_query: { id: "iq1", from: A, query: "" } }); await sleep(400); m = take().filter(x => x.m === "answerInlineQuery");
const res = m[0] && m[0].results || [];
ok(res[0] && res[0].type === "photo" && /Ноги/.test(res[0].caption) && res.some(r => r.id.startsWith("top")) && res.some(r => r.id === "invite"), "inline results", res.map(r => r.id + " " + (r.title || "")));
console.log(res.map(r => r.type + ": " + (r.title || "") + " — " + (r.description || "")).join("\n"));
// совместная тренировка
[s, j] = await call(A, "/session", {}); ok(s === 200 && j.code && j.members.length === 1 && j.friends.some(f => f.uid === B.id), "session created", j);
const sc = j.code;
[s, j] = await call(A, "/session", {}); ok(j.code === sc, "same session reused");
take(); [s, j] = await call(A, "/session/invite", { uid: B.id }); await sleep(300); m = take();
ok(s === 200 && m.some(x => x.chat_id === B.id && /зовёт тренироваться вместе/.test(x.text) && x.reply_markup.inline_keyboard[0][0].url.endsWith("startapp=s_" + sc)), "invite DM", m);
[s, j] = await call(B, "/session/join", { code: sc }); await sleep(300); m = take();
ok(s === 200 && j.members.length === 2 && m.some(x => x.chat_id === A.id && /присоединился/.test(x.text)), "join session + host notified", m);
[s, j] = await call(B, "/session/push", { state: { n: "Ноги", ex: "Присед", last: "Присед 100×5", sd: 3, st: 18, vol: 1500 } });
[s, j] = await call(A, "/session"); const bm = j.members.find(x => x.uid === B.id);
ok(bm && bm.st.sd === 3 && bm.st.ex === "Присед" && !bm.done, "partner progress visible", bm);
[s, j] = await call(B, "/session/push", { state: { n: "Ноги", sd: 18, st: 18, vol: 9000 }, done: true }); ok(j.members.find(x => x.me).done, "done flag");
[s, j] = await call(A, "/session/join", { code: "ZZZZZZ" }); ok(s === 400 && j.error === "no_session", "bad session code");
[s, j] = await call(B, "/session/leave", {}); [s, j] = await call(A, "/session"); ok(j.members.length === 1, "leave session");
// командная цель месяца
{
  const nowG = new Date(), mFrom = new Date(nowG.getFullYear(), nowG.getMonth(), 1).getTime(), mTo = new Date(nowG.getFullYear(), nowG.getMonth() + 1, 1).getTime();
  const [s0, b0] = await call(A, "/board?group=" + g.id + "&from=" + mFrom + "&to=" + mTo);
  ok(s0 === 200 && b0.goal && b0.goal.target >= 8 && b0.goal.done >= 1, "goal in board", b0.goal);
  const [s1, j1] = await call(A, "/goal", { group: g.id, target: 3, tz: 300 });
  ok(s1 === 200 && j1.goal.target === 3 && j1.goal.custom, "owner sets goal", j1);
  const [s2] = await call(B, "/goal", { group: g.id, target: 50, tz: 300 });
  ok(s2 === 403 || s2 === 400, "non-owner cannot set goal", s2);
  take();
  await call(A, "/sync", { from: now - 30 * 864e5, workouts: [{ t: now - 3 * 864e5, n: "A", sets: 10, vol: 1000, prs: 0 }, { t: now - 2 * 864e5, n: "B", sets: 10, vol: 1000, prs: 0 }, { t: now - 600e3, n: "C", sets: 10, vol: 1000, prs: 0, pts: 10, pv: 2 }], records: [], tz: 300 });
  await sleep(600); const mg = take();
  ok(mg.some(x => /закрыли цель/.test(x.text)), "goal reached → team notified", mg.map(x => x.text));
  await call(A, "/goal", { group: g.id, target: 0, tz: 300 });
}
// сезоны (очки: новая версия приложения присылает pts, старая — считается по прежней формуле)
await call(A, "/sync", { from, del: [now - 3 * 864e5], workouts: [{ t: now - 600e3, n: "Ноги", sets: 12, vol: 7000, prs: 1, pts: 23, pv: 2 }, { t: now - 864e5, n: "Спина", sets: 10, vol: 2000, prs: 0, pts: 999, pv: 2 }, { t: now - 2 * 864e5, n: "Старое", sets: 10, vol: 3000, prs: 1 }], records: [], tz: 300 });
[s, j] = await call(A, "/season?group=" + g.id); ok(s === 200 && /^Зима|^Весна|^Лето|^Осень/.test(j.season.name) && j.rows.length >= 2 && j.ranks.length === 5, "season view", j.season);
ok(j.me.pts === 23 + 40 + 18, "points: app pts + cap 40 + legacy 10+5+3", j.me.pts);
console.log("season:", j.season.name, "me:", JSON.stringify(j.me));
take(); await hook(msg(A, "/season")); await sleep(400); m = take(); ok(m[0] && /сезон «/.test(m[0].text) && /Твой ранг/.test(m[0].text), "/season command", m); console.log(m[0] && m[0].text);
const sd = new Date(j.season.to + 300 * 60000); const seasonEnd = Date.UTC(sd.getUTCFullYear(), sd.getUTCMonth(), 1, 10) - 300 * 60000;
await fetch(BASE + "/__cron?now=" + seasonEnd); await sleep(800); m = take().filter(x => /Сезон «.*» завершён/.test(x.text || ""));
ok(m.some(x => x.chat_id === A.id), "season results sent", m.length); if (m[0]) console.log(m[0].text);
[s, j] = await call(A, "/season?group=" + g.id); // текущий сезон не тот, но проверим что запрос жив
// отъезд: в эти дни бот не напоминает
const dayAt = n => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n, 10) - 300 * 60000;
const keyOf = t => new Date(t + 300 * 60000).toISOString().slice(0, 10);
await call(A, "/sync", { from, workouts: [], records: [], away: [{ f: keyOf(dayAt(3)), t: keyOf(dayAt(3)) }], sched: { mode: "week", gym: [0, 1, 2, 3, 4, 5, 6] }, tz: 300 });
take(); await fetch(BASE + "/__cron?now=" + dayAt(3)); await sleep(300); ok(!take().some(x => x.chat_id === A.id && /день зала/.test(x.text || "")), "no reminder while away");
await fetch(BASE + "/__cron?now=" + dayAt(4)); await sleep(300); ok(take().some(x => x.chat_id === A.id && /день зала/.test(x.text || "")), "reminder resumes after trip");
// пропал на 5+ дней: одно мягкое сообщение на перерыв; без единой тренировки — не пишем
const L = { id: R + 5, first_name: "Лёша" }, N = { id: R + 6, first_name: "Новичок" };
await call(L, "/sync", { from, workouts: [{ t: now - 864e5, n: "Грудь", sets: 8, vol: 3000, prs: 0 }], records: [], next: "Фулбади 2", tz: 300 });
await call(N, "/sync", { from, workouts: [], records: [], tz: 300 });
await hook(msg(L, "/start")); await hook(msg(N, "/start")); await sleep(300); take();
await fetch(BASE + "/__cron?now=" + dayAt(6)); await sleep(400); m = take();
ok(m.some(x => x.chat_id === L.id && /прошло \d+ (день|дня|дней)/.test(x.text) && /Фулбади 2/.test(x.text)), "lapsed user nudged once", m.filter(x => x.chat_id === L.id));
ok(m.filter(x => x.chat_id === L.id).length === 1, "lapse: one message, not two");
ok(!m.some(x => x.chat_id === N.id), "never-trained user is not nudged", m.filter(x => x.chat_id === N.id));
await fetch(BASE + "/__cron?now=" + dayAt(7)); await sleep(400); m = take();
ok(!m.some(x => (x.chat_id === L.id && /С последней тренировки прошло/.test(x.text || "")) || x.chat_id === N.id), "lapse nudge not repeated", m.map(x => (x.chat_id === L.id ? "L" : x.chat_id === N.id ? "N" : x.chat_id) + ": " + (x.text || "").slice(0, 120).replace(/\n/g, " ")).join(" || "));
await call(L, "/sync", { from, workouts: [{ t: now - 864e5, n: "Грудь", sets: 8, vol: 3000, prs: 0 }, { t: now - 600e3, n: "Ноги", sets: 8, vol: 3000, prs: 0 }], records: [], tz: 300 });
take(); await fetch(BASE + "/__cron?now=" + dayAt(14)); await sleep(400);
ok(take().some(x => x.chat_id === L.id && /прошло/.test(x.text || "")), "new break → new nudge");
// новый уровень прокачки: друзьям в личку, без чата команды; первый уровень и скачок не шлются
const U1 = { id: R + 7, first_name: "Уровень" }, U2 = { id: R + 8, first_name: "Друг" };
[s, j] = await call(U1, "/groups", { name: "Уровни" }); await call(U2, "/groups/join", { code: j.groups[0].code });
await hook(msg(U2, "/start")); await sleep(300); take();
await call(U1, "/sync", { from, workouts: [], records: [], rpg: { l: 4, xp: 5000 }, tz: 300 }); await sleep(300);
ok(!take().some(x => /уровень/.test(x.text || "")), "level: first known level is not announced");
await call(U1, "/sync", { from, workouts: [], records: [], rpg: { l: 5, xp: 6000 }, tz: 300 }); await sleep(300); m = take();
ok(m.length === 1 && m[0].chat_id === U2.id && /Уровень<\/b> взял 5-й уровень · Новичок/.test(m[0].text), "level up → friend notified", m);
await call(U1, "/sync", { from, workouts: [], records: [], rpg: { l: 6, xp: 7000 }, tz: 300 }); await sleep(300); m = take();
ok(m.length === 1 && /6-й уровень и новое звание — <b>Завсегдатай/.test(m[0].text), "level up with new title", m);
await call(U1, "/sync", { from, workouts: [], records: [], rpg: { l: 6, xp: 7100 }, tz: 300 }); await sleep(300);
ok(take().length === 0, "same level → nothing");
await call(U1, "/sync", { from, workouts: [], records: [], rpg: { l: 15, xp: 90000 }, tz: 300 }); await sleep(300);
ok(take().length === 0, "level jump (restore, recalculation) → nothing");
await hook({ my_chat_member: { chat, from: A, new_chat_member: { status: "kicked" } } });
mock.close(); process.exit(fails ? 1 : 0);
