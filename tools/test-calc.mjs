// Проверка формул в настоящем браузере: тоннаж, рекорды, прогрессия, блины, слияние истории, восстановление копии,
// сбой сохранения. Данные синтетические. Запуск: см. tools/README.md (cd tools && npm install && npm test).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";
const ROOT = process.cwd(), TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const srv = createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const url = "http://127.0.0.1:" + srv.address().port + "/";
let fails = 0;
const ok = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c ? "" : "  → " + JSON.stringify(x))); if (!c) fails++; };
const day = (s, h = 12) => new Date(s + "T" + String(h).padStart(2, "0") + ":00:00").toISOString();
const H = (t, e, id = "f1", n = "Тест") => ({ id, n, t: day(t), e });
const STATE = {
  onb: 1, libV: 3, s: {}, alt: {}, style: "board",
  wt: [{ d: "2026-11-01", kg: 90 }, { d: "2026-12-01", kg: 80 }],
  h: [
    H("2026-11-10", [["Жим штанги лёжа", [["60", "8", true], ["60", "8", true], ["60", "8", true]]]]),
    H("2026-11-15", [["Жим штанги лёжа", [["60", "10", true], ["60", "10", true], ["60", "10", true]]]]),
    H("2026-11-20", [["Подтягивания в гравитроне", [["30", "10", true]]], ["Жим гантелей лёжа", [["20", "10", true]]], ["Выпады с гантелями", [["10", "10", true]]]]),
  ],
};
// браузер: свой путь в CHROME_PATH, иначе тот, что поставил `npx playwright install chromium`
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), pg = await b.newPage({ timezoneId: "Asia/Almaty" }), errs = []; // UTC+5, как в Павлодаре
pg.on("pageerror", e => errs.push(String(e).slice(0, 200)));
pg.on("dialog", d => d.accept());
await pg.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("trk2", s); sessionStorage.setItem("seeded", "1"); } }, JSON.stringify(STATE));
await pg.goto(url); await pg.waitForTimeout(800);
const ev = (f, a) => pg.evaluate(f, a);

// тоннаж
ok(await ev(() => setVol("Жим штанги лёжа", 60, 10)) === 600, "штанга: вес × повторы");
ok(await ev(() => setVol("Жим гантелей лёжа", 20, 10)) === 400, "гантели парой: ×2");
ok(await ev(() => setVol("Выпады с гантелями", 10, 10)) === 400, "выпады с гантелями: пара × на каждую ногу");
ok(await ev(() => setVol("Подтягивания в гравитроне", 30, 10, new Date("2026-11-20T12:00").getTime())) === 600, "гравитрон: (вес тела 90 на дату − противовес 30) × 10");
ok(await ev(() => setVol("Подтягивания в гравитроне", 30, 10, new Date("2026-12-10T12:00").getTime())) === 500, "гравитрон позже: вес тела 80 → (80 − 30) × 10");
ok(await ev(() => setVol("Жим штанги лёжа", "", 10) + setVol("Жим штанги лёжа", 60, 0)) === 0, "пустой вес или 0 повторов → 0");
// вес тела по местной дате
ok(await ev(() => bodyKgAt(new Date("2026-12-01T00:30:00").getTime())) === 80, "вес тела в 00:30 местного времени берётся за этот день, не за вчера по UTC");
ok(await ev(() => bodyKgAt(new Date("2026-10-01T12:00").getTime())) === 90, "до первого взвешивания — первое значение");
// рекорды
ok(await ev(() => prOf(S.h[1])) >= 1, "больше повторов с тем же весом — рекорд");
// прогрессия
// «сегодня» для прогрессии фиксируем: иначе через 3 недели после дат в STATE сработал бы перерыв
const NOW = new Date("2026-11-21T12:00").getTime();
const q = await ev(n => Q("Жим штанги лёжа", "3×8-10", n), NOW);
ok(q.kind === "up" && q.w === 62.5, "все подходы по верхней границе → +2,5 кг", q);
const q2 = await ev(n => { const h = S.h[1]; h.e[0][2] = 3; const r = Q("Жим штанги лёжа", "3×8-10", n); delete h.e[0][2]; return r; }, NOW);
ok(q2.kind === "push" && q2.w === 60, "«тяжело» после верхней границы → закрепить вес", q2);
// возвращение после перерыва: 3–6 недель → ~−10%, 6+ недель → ~−20%
const at = s => new Date(s + "T12:00").getTime();
const qb = await ev(a => [Q("Жим штанги лёжа", "3×8-10", a[0]), Q("Жим штанги лёжа", "3×8-10", a[1]), Q("Жим штанги лёжа", "3×8-10", a[2])], [at("2026-12-04"), at("2026-12-10"), at("2027-01-05")]);
ok(qb[0].kind === "up" && !qb[0].back, "19 дней без жима — ещё обычная прогрессия", qb[0]);
ok(qb[1].back && qb[1].kind === "down" && qb[1].w === 55 && qb[1].r === 8, "перерыв 3,5 недели: 60 → 55 кг на нижнюю границу", qb[1]);
ok(qb[2].back && qb[2].w === 47.5, "перерыв 7 недель: 60 → 47,5 кг", qb[2]);
const qd = await ev(n => [Q("Жим гантелей лёжа", "3×8-10", n), Q("Подтягивания в гравитроне", "3×8-10", n)], at("2026-12-20"));
ok(qd[0].back && qd[0].w === 18, "гантели после перерыва — ближайшие в ряду: 20 → 18", qd[0]);
ok(qd[1].back && qd[1].w === 35, "гравитрон после перерыва — больше противовеса: 30 → 35", qd[1]);
const st = await ev(a => { const pt = (d, e) => ({ d: new Date(d + "T12:00"), e }); return [stallOf("Жим штанги лёжа", [pt("2026-10-01", 100), pt("2026-11-20", 90), pt("2026-11-25", 92), pt("2026-11-30", 94)], a), stallOf("Жим штанги лёжа", [pt("2026-11-15", 100), pt("2026-11-20", 99), pt("2026-11-25", 100), pt("2026-11-30", 100)], a)]; }, at("2026-12-01"));
ok(st[0] === 0 && st[1] === 60, "застой: возвращение после перерыва им не считается, обычный застой находится", st);
// восстановление: объём и «Тяжело» продлевают отдых группы
const rec = await ev(() => {
  const keep = S.h, t0 = new Date("2026-12-10T12:00").getTime(), at = new Date("2026-12-12T12:00").getTime();
  const run = (n, fl) => { S.h = [{ id: "f1", n: "Тест", t: new Date(t0).toISOString(), e: [fl ? ["Жим штанги лёжа", Array.from({ length: n }, () => ["60", "8", true]), fl] : ["Жим штанги лёжа", Array.from({ length: n }, () => ["60", "8", true])]] }]; const d = recoveryData(at); const x = d.rest.find(y => y[0] === "Грудь"); return x ? Math.round(x[1]) : 0; };
  const r = [run(4), run(9), run(4, 3)];
  S.h = keep; return r;
});
ok(rec[0] === 24 && rec[1] === 48 && rec[2] === 36, "восстановление груди через 48 ч: 4 подхода → ещё 24 ч, 9 подходов → 48 ч, «Тяжело» → 36 ч", rec);
// разминка перед первым рабочим подходом базовых
const wu = await ev(() => [warmupOf("Жим штанги лёжа", 80), warmupOf("Жим гантелей лёжа", 24), warmupOf("Жим штанги лёжа", 35)].map(x => JSON.stringify(x)));
ok(wu[0] === "[[20,10],[40,8],[55,5],[67.5,3]]" && wu[1] === "[[12,10],[18,5]]" && wu[2] === "[]", "разминка: штанга 80 → гриф, 40, 55, 67,5; гантели 24 → 12, 18; лёгкий вес — без разминки", wu);
// таймер отдыха: базовые дольше, подход ниже цели и «Тяжело» в прошлый раз — ещё дольше
const rs = await ev(() => { const r = [restFor("Жим штанги лёжа", "3×8-10", 9), restFor("Жим штанги лёжа", "3×8-10", 6), restFor("Молотки с гантелями", "3×12-15", 12)]; const h = S.h[1]; h.e[0][2] = 3; r.push(restFor("Жим штанги лёжа", "3×8-10", 9)); delete h.e[0][2]; return r.map(x => x[0]); });
ok(JSON.stringify(rs) === "[120,150,60,150]", "отдых: жим 8–10 → 2:00, подход ниже цели → 2:30, молотки 12–15 → 1:00, после «Тяжело» → 2:30", rs);
// оценка «Как прошло?» видна в истории и правится там
const fe = await ev(() => {
  const h = S.h[1], nm = h.e[0][0], out = [];
  h.e[0][2] = 3; renderProgress(); out.push(document.getElementById("history-list").textContent.includes(nm + ": ") && document.getElementById("history-list").textContent.includes(" · тяжело"));
  heOpen(1); document.querySelector('#he-panel [data-fe="0:1"]').click(); document.getElementById("he-save").click(); out.push(FE(nm));
  heOpen(1); document.querySelector('#he-panel [data-fe="0:1"]').click(); document.getElementById("he-save").click(); out.push(S.h[1].e[0].length);
  return out;
});
ok(fe[0] === true && fe[1] === 1 && fe[2] === 2, "оценка в истории: видно «тяжело», правка на «Легко» сохраняется, повторное нажатие убирает оценку", fe);
// ориентир подходов в неделю на группу мышц
const lw = await ev(() => {
  const keep = S.h, now = Date.now(), D = 864e5, ses = d => ({ t: new Date(now - d * D).toISOString(), n: "Тест", e: [["Жим штанги лёжа", Array.from({ length: 12 }, () => ["60", "8", 1])], ["Присед со штангой", Array.from({ length: 12 }, () => ["80", "8", 1])]] });
  S.h = [ses(20), ses(10), ses(3)];
  const r = lowWeek(now); mfDays = 7; renderMuscleFocus(); const txt = document.getElementById("mf").textContent; mfDays = 30; S.h = keep; renderMuscleFocus();
  return [r && r.g, r && r.avg, txt.includes("из 10–20"), txt.includes("Ниже ориентира на неделю")];
});
ok(lw[0] === "Спина" && lw[1] === 0 && lw[2] && lw[3], "неделя: спина без подходов ниже ориентира 10–20, в «7 дней» видно «12 из 10–20»", lw);
// блины
ok(JSON.stringify(await ev(() => platesOf(82.5).map(p => p[0]))) === "[25,5,1.25]", "82,5 кг: гриф 20 + 25 + 5 + 1,25 на сторону");
ok(await ev(() => platesOf(61)) === null, "вес, который не собрать блинами, не рисуется");
ok(JSON.stringify(await ev(() => platesOf(20))) === "[]", "20 кг: пустой гриф");
// слияние истории из облака Telegram
const m = await ev(() => { const o = { h: [S.h[0]], wt: [] }; const before = S.h.length; const add = cloudMerge(o); return [add > 0, o.h.length === before, o.wt.length === 2]; });
ok(m.every(Boolean), "облако: тренировки и вес только с этого телефона не теряются", m);
const d2 = await ev(() => { S.hDel = [new Date(S.h[0].t).getTime()]; const o = { h: S.h.map(x => ({ ...x })), wt: [] }; cloudMerge(o); S.hDel = []; return o.h.length; });
ok(d2 === 2, "облако: удалённая тренировка не воскресает", d2);
// восстановление копии: битые записи отсеиваются, прежние данные можно вернуть
const r = await ev(() => {
  const n0 = S.h.length;
  const n = applyBackup({ h: [{ t: "2026-12-05T10:00:00Z", n: "Из копии", e: [["Присед со штангой", [["100", "5", 1]]]] }, { t: "мусор", e: [] }, null, { t: "2026-12-06T10:00:00Z", e: "не массив" }] });
  const prev = bkPrevRead();
  return [n, applyBackup.skipped, S.h[0].e[0][1][0][2] === true, !!prev && prev.s.h.length === n0, n0];
});
ok(r[0] === 1 && r[1] === 3 && r[2] && r[3], "восстановление: 1 запись из 4, 3 битых пропущено, снимок «до» сохранён", r);
await pg.click("#bk-prev-go").catch(() => ev(() => document.getElementById("bk-prev-go").click()));
await pg.waitForTimeout(100);
// вопрос теперь в окне приложения, а не в confirm() браузера
ok(await ev(() => !!document.querySelector(".ui-dlg")), "«Вернуть как было» спрашивает в окне приложения");
await ev(() => document.querySelector('.ui-dlg [data-v="1"]').click());
await pg.waitForTimeout(200);
ok(await ev(() => S.h.length) === r[4], "«Вернуть как было» возвращает прежнюю историю");
// сбой сохранения
const w = await ev(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; const res = save(); Storage.prototype.setItem = o; const vis = !document.getElementById("save-warn").hidden; save(); return [res, vis, document.getElementById("save-warn").hidden]; });
ok(w[0] === false && w[1] && w[2], "переполнение памяти: save() сообщает о сбое, плашка видна и пропадает после удачного сохранения", w);
// прокачка: XP из истории, задания дня на главной, прокачка во вкладке «Прогресс», итог после тренировки
const rp = await ev(() => {
  const R0 = rpgCalc(), lv = R0.lvl, n0 = R0.total;
  showView("home"); renderHome();
  const card = document.getElementById("rpg-q"), rows = card.querySelectorAll(".rq-row");
  const btn = [...rows].find(b => !b.disabled);
  const id = btn && btn.dataset.q; if (btn) btn.click();
  const key = ymd(new Date()), marked = !!(S.q && S.q[key] && S.q[key][id]);
  const n1 = rpgCalc().total;
  pgOpen("telo");
  const body = document.getElementById("view-progress").textContent;
  showView("home");
  renderRpgDone(S.h[S.h.length - 1]);
  const dx = document.getElementById("dn-xp");
  return [lv.l >= 1, R0.works.size, !card.hidden, rows.length, marked, n1 > n0, /Босс недели/.test(body) && /Персонаж/.test(body) && /Значки/.test(body), !dx.hidden && /XP/.test(dx.textContent), !document.getElementById("rpg-boss").hidden];
});
ok(rp[0] && rp[1] >= 1 && rp[2] && rp[3] === 3 && rp[4] && rp[5] && rp[6] && rp[7] && rp[8], "прокачка: уровень из истории, 3 задания на главной, отметка даёт XP, экран прокачки и итог XP", rp);
const live = await ev(() => {
  pgOpen("telo");
  const box = document.getElementById("view-progress");
  const polys = box.querySelectorAll(".rf-svg [data-g]").length;
  const chip = [...box.querySelectorAll(".rf-chip")].find(b => b.dataset.g === "Ноги"); chip.click();
  const det = document.getElementById("rf-det").textContent;
  const leg = box.querySelector('.rf-m[data-g="Ноги"]');
  const sel = leg && leg.classList.contains("sel");
  box.querySelector('.rf-m[data-g="Спина"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const det2 = document.getElementById("rf-det").textContent;
  const r = [polys > 30, /Ноги/.test(det), sel, /Спина/.test(det2), box.querySelectorAll(".rb-b").length, box.querySelectorAll(".rw-d").length, !!box.querySelector(".rh-val"), box.querySelectorAll(".rb-b:not(.got) .rb-pg em").length];
  showView("home");
  return r;
});
ok(live[0] && live[1] && live[2] && live[3] && live[4] === 12 && live[5] === 7 && live[6] && live[7] >= 1, "прокачка: персонаж по нажатию на мышцу и чип, 12 значков с прогрессом, неделя из 7 дней, кольцо уровня", live);
const lvup = await ev(() => {
  rpgLevelUp({ l: 6, cur: 0, need: 4700 });
  const ov = document.querySelector(".rpg-lvup"), txt = ov ? ov.textContent : "";
  if (ov) ov.querySelector(".lu-ok").click();
  return [!!ov, /Новый уровень/.test(txt) && /6/.test(txt), !document.querySelector(".rpg-lvup")];
});
ok(lvup[0] && lvup[1] && lvup[2], "прокачка: экран нового уровня открывается и закрывается кнопкой", lvup);
const qc = await ev(() => {
  const keepQ = JSON.stringify(S.q || {}), keepC = S.qCfg;
  const past = ymd(new Date(Date.now() - 3 * 864e5)); S.q = S.q || {}; S.q[past] = { sl: 1, pr: 1 };
  const before = qDay(new Date(Date.now() - 3 * 864e5)).ids.join(",");
  pgOpen("telo");
  const box = document.getElementById("rp-qc");
  const kinds = box.querySelectorAll(".qc-k").length;
  const ns = box.querySelector('.qc-c[data-k="rest"][data-id="ns"]'); if (ns) ns.click();
  const st = box.querySelector('.qc-st[data-id="pr"][data-d="1"]'); if (st) st.click();
  const cfgOk = S.qCfg && S.qCfg.sets.rest.includes("ns") && qTg("pr") === 140;
  const after = qDay(new Date(Date.now() - 3 * 864e5)).ids.join(",");
  showView("home"); renderHome();
  const lbl = document.getElementById("rpg-q").textContent;
  showView("home");
  S.q = JSON.parse(keepQ); S.qCfg = keepC; save();
  return [kinds === 3, !!cfgOk, before === after, /140 г/.test(lbl) || !/Белок/.test(lbl)];
});
ok(qc[0] && qc[1] && qc[2] && qc[3], "прокачка: свои задания и цели, прошлые дни не меняются", qc);
const pay = await ev(() => { const p = frPayload(); return [!!p.rpg, p.rpg && p.rpg.l >= 1, p.rpg && p.rpg.xp >= 0]; });
ok(pay[0] && pay[1] && pay[2], "прокачка: уровень уходит друзьям вместе с тренировками", pay);
const intro = await ev(() => {
  const keep = S.rpgIntro; delete S.rpgIntro;
  pgOpen("telo");
  const box = document.getElementById("view-progress"), shown = !!box.querySelector(".rp-intro");
  document.getElementById("rp-intro-ok").click();
  const gone = !box.querySelector(".rp-intro");
  showView("home"); pgOpen("telo");
  const again = !!document.getElementById("view-progress").querySelector(".rp-intro");
  showView("home"); S.rpgIntro = keep || 1; save();
  return [shown, gone, !again];
});
ok(intro[0] && intro[1] && intro[2], "прокачка: объяснение при первом входе, после «Понятно» больше не показывается", intro);
const cap = await ev(() => { const keep = S.h; S.h = [{ id: "f1", n: "Т", t: new Date().toISOString(), e: [["Жим штанги лёжа", Array.from({ length: 30 }, () => ["40", "10", true])]] }]; const w = [...rpgCalc().works.values()][0]; S.h = keep; return [w.setXp, w.base]; });
ok(cap[0] === 200 && cap[1] === 100, "прокачка: подходы на грудь сверх 20 в неделю XP не дают", cap);
const bal = await ev(() => {
  const keep = S.h, t0 = Date.now() - 864e5, iso = d => new Date(t0 + d * 3600e3).toISOString();
  S.h = [{ id: "b1", n: "Т", t: iso(0), e: [["Жим штанги лёжа", [["60", "8", true], ["", "", false], ["", "", false], ["", "", false]]]] },
         { id: "b2", n: "Т", t: iso(-30), e: [["Жим штанги лёжа", [["50", "8", true], ["50", "8", true]]]] }];
  const R_ = rpgCalc(), w = [...R_.works.values()], last = w[w.length - 1];
  S.h = keep;
  return [last.base, R_.week.kill === null || R_.week.kill === undefined, lvlOf(1199).l, lvlOf(1200).l];
});
ok(bal[0] === 25 && bal[1] && bal[2] === 1 && bal[3] === 2, "прокачка: выход в зал в доле плана, рекорд в базе не убивает босса сразу, уровень 2 с 1200 XP", bal);
const wu1 = await ev(() => {
  // a barbell exercise with a known working weight: one warm-up row, a tap marks it done
  const w = W.find(x => x.e.some(e => isBarbell(e[0]) && warmupOf(e[0], 80).length)); if (!w) return [false];
  const i = w.e.findIndex(e => isBarbell(e[0]) && warmupOf(e[0], 80).length), nm = w.e[i][0];
  const keepS = S.s; S.s = {}; S.s[w.id + ":" + i + ":0"] = { w: "80" };
  startWorkout(w.id); curEx = i; renderActive();
  const blk = document.getElementById("wu-block"), old = document.getElementById("warmup");
  const n = blk.querySelectorAll(".wu-set").length, first = blk.querySelector(".wu-set");
  first.click();
  const marked = !!(S.s[w.id + ":" + i + ":w0"] && S.s[w.id + ":" + i + ":w0"].d);
  const still = document.getElementById("wu-block").querySelector(".wu-set.on");
  S.s = keepS; showView("home");
  return [!blk.hidden, old.hidden, n === warmupOf(nm, 80).length, marked, !!still];
});
ok(wu1.every(Boolean), "разминка: один ряд шагов, нажатие отмечает шаг", wu1);
const wt1 = await ev(() => {
  const keep = S.wt; S.wt = []; showView("home"); renderHome();
  const a = document.getElementById("wt-home").hidden;
  S.wt = keep; renderHome();
  const b = document.getElementById("wt-home").hidden;
  return [a, !b, /упражнени[ея] |упражнений /.test(document.getElementById("lib-count").textContent)];
});
ok(wt1.every(Boolean), "вес: без записей блок в «Ещё» скрыт, с записями виден; «141 упражнение» без ошибки в падеже", wt1);
const pc = await ev(() => {
  // plan card: preview first, nothing starts; cancel drops marks and goes home
  showView("workouts"); renderWorkouts();
  const w = W[0], card = document.querySelector("#workouts-list .w-card"); card.click();
  const sheet = !document.getElementById("cat-sheet").hidden, rows = document.querySelectorAll("#cat-body .sx-m").length, stayed = currentView === "workouts";
  document.getElementById("pl-go").click();
  const started = currentView === "active" && cur === w.id;
  S.s[w.id + ":0:0"] = { w: "50", r: "5", d: true }; S.ws = S.ws || {}; S.ws[w.id] = Date.now();
  const n0 = S.h.length; cancelWorkout();
  const cleared = !Object.keys(S.s).some(k => k.startsWith(w.id + ":")) && !(S.ws && S.ws[w.id]);
  return [sheet, rows === w.e.length, stayed, started, cleared, S.h.length === n0, currentView === "home", !document.getElementById("btn-cancel").hidden];
});
ok(pc.every(Boolean), "план: карточка показывает состав и ничего не запускает, «Отменить» убирает отметки без записи в историю", pc);
const sg = await ev(() => {
  // main lifts first; home and Progress count gain the same way
  const order = strengthOrder({ "Болгарские сплит-приседы": [1, 2, 3], "Становая тяга": [1], "Жим штанги лёжа": [1, 2], "Присед со штангой": [1], "Сгибания со штангой": [1, 2, 3, 4] });
  const d = (n, e) => ({ d: new Date(Date.now() - n * 864e5), e });
  const pts = [d(40, 80), d(20, 83), d(5, 86)];
  const g = [strengthGain(pts, Date.now() - 30 * 864e5), strengthGain(pts, Date.now() - 10 * 864e5), strengthGain([d(3, 50)], 0)];
  showView("home"); renderHome();
  const badges = [...document.querySelectorAll("#rec-home .res-badge")].map(b => b.textContent);
  return [order.slice(0, 3).join("|") === "Присед со штангой|Жим штанги лёжа|Становая тяга", g[0] === 6 && g[1] === 3 && g[2] === null, badges.every(x => /за мес\.|рекорд/.test(x)), badges];
});
ok(sg[0] && sg[1] && sg[2], "сила: присед, жим и становая первыми; прирост считается одной функцией за период", sg);
const bb = await ev(() => {
  // boss on home says what is left; manual backup is open without a server copy; recovery rows carry the partly-ready flag
  showView("home"); renderHome();
  const bs = document.getElementById("rpg-boss"), w = rpgCalc().week;
  const txt = bs.textContent, killed = !!w.kill;
  const d = recoveryData(), shapeOk = d.rest.every(x => x.length === 3 && typeof x[2] === "boolean");
  return [killed || (/осталось \d+ из \d+ HP/.test(txt) && /Добей: /.test(txt)), document.getElementById("bk-man").open, shapeOk, txt];
});
ok(bb[0] && bb[1] && bb[2], "босс: на главной «осталось N из M HP» и чем добить; ручная копия открыта; карта отдыха знает про частично готовые группы", bb);
const gh = await ev(() => {
  // gym day (here: a workout in progress): the workout first, tasks and boss under it, cycle and «Ещё» folded
  const w = W[0], k = w.id + ":0:0", had = S.s[k], hm = S.homeMore;
  S.homeMore = true; S.s[k] = { w: "40", r: "5", d: true };
  showView("home"); renderHome();
  const tb = document.getElementById("today-block"), q = document.getElementById("rpg-q");
  const first = q.hidden || !!(tb.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING);
  const r = [document.body.classList.contains("gymday"), first, document.getElementById("home-more").hidden, getComputedStyle(document.getElementById("cyc")).display === "none"];
  if (had) S.s[k] = had; else delete S.s[k];
  S.homeMore = hm; renderHome();
  r.push(!document.body.classList.contains("gymday") || !!resumeInfo() || !!(dayInfo(new Date()) && dayInfo(new Date()).kind === "gym"));
  return r;
});
ok(gh.every(Boolean), "главная в день зала: тренировка первой, задания под ней, цикл и «Ещё» свёрнуты", gh);
const xd = await ev(() => {
  // a workout on a shift day or a day off: the day counts as a gym day, tasks marked before it stay
  const d = new Date(); d.setDate(d.getDate() - 400);
  const key = ymd(d), hq = S.q, hh = S.h;
  S.q = Object.assign({}, S.q || {}); S.h = S.h.slice();
  const before = qDay(d);
  S.q[key] = { sl: true, pr: true, _s: Q_BIT("sl") | Q_BIT("pr") | Q_BIT("wa"), _n: 2 };
  const marked = qDay(d);
  S.h.push({ id: W[0].id, t: d.toISOString(), e: [["Присед со штангой", [["50", "5", true]]]] });
  const after = qDay(d);
  delete S.q[key]; const fresh = qDay(d);
  S.q = hq; S.h = hh;
  return [before.kind !== "gym" || !!dayInfo(d), after.kind === "gym", after.ids[0] === "tr" && after.ids.includes("sl"), marked.closed === after.closed, fresh.kind === "gym" && fresh.ids.includes("tr"), after.ids.join(",")];
});
ok(xd.slice(1, 5).every(Boolean), "задания: тренировка в день смены или выходной делает его днём зала, отметки остаются", xd);
const xn = await ev(() => {
  // no snapshot on a day off: marks from the rest set still count after a workout, the day stays closed
  const hs = S.sched, hq = S.q, hh = S.h, hc = S.qCfg;
  S.sched = { mode: "week", gym: [0] }; S.qCfg = null; S.q = Object.assign({}, S.q || {}); S.h = S.h.slice();
  const d = new Date(); d.setDate(d.getDate() - 400);
  while (!dayInfo(d) || dayInfo(d).kind !== "rest") d.setDate(d.getDate() + 1);
  const key = ymd(d);
  S.q[key] = { st: true, mo: true, sl: true };
  const before = qDay(d);
  S.h.push({ id: W[0].id, t: d.toISOString(), e: [["Присед со штангой", [["50", "5", true]]]] });
  const after = qDay(d);
  S.sched = hs; S.q = hq; S.h = hh; S.qCfg = hc;
  return [before.closed, after.kind === "gym", after.closed, after.xp >= before.xp, after.ids.join(","), before.xp, after.xp];
});
ok(xn.slice(0, 4).every(Boolean), "задания: без снимка отметки выходного остаются после тренировки, закрытый день не раскрывается", xn);
const lg = await ev(() => {
  // library «Все»: a heading per muscle group, every exercise under its own group, basic lifts first
  lvG = "Все"; lvQ = ""; showView("library"); renderLibView();
  const kids = [...document.getElementById("lv-list").children];
  const heads = kids.filter(x => x.classList.contains("lv-gh")).map(x => x.querySelector("h2").textContent);
  let g = "", ok = true, seen = {};
  kids.forEach(x => {
    if (x.classList.contains("lv-gh")) { g = x.querySelector("h2").textContent; return; }
    const e = LIBMAP[x.querySelector(".info b").textContent];
    if (!e || e.g !== g) ok = false;
    if (e) { if (e.k !== "b" && !seen[g]) seen[g] = 1; if (e.k === "b" && seen[g]) ok = false; }
  });
  const cards = kids.filter(x => !x.classList.contains("lv-gh")).length;
  lvG = "Грудь"; renderLibView();
  const one = !document.querySelector("#lv-list .lv-gh");
  lvG = "Все"; renderLibView(); showView("home");
  return [heads.join(",") === LIB_GROUPS.slice(1).join(","), ok, cards === LIB.length, one, heads.join(",")];
});
ok(lg.slice(0, 4).every(Boolean), "справочник: заголовки групп, каждое упражнение в своей группе, базовые первыми", lg);
const bc = await ev(() => {
  // rollback after restore: hidden when the saved data has no workouts; the cap hint is not offered on a barbell
  const key = BK_PREV, had = localStorage.getItem(key);
  localStorage.setItem(key, JSON.stringify({ t: Date.now(), s: { h: [] } })); bkPrevNote();
  const hiddenEmpty = document.getElementById("bk-prev").hidden;
  localStorage.setItem(key, JSON.stringify({ t: Date.now(), s: { h: [{ t: new Date().toISOString(), e: [] }] } })); bkPrevNote();
  const shownFull = !document.getElementById("bk-prev").hidden;
  if (had === null) localStorage.removeItem(key); else localStorage.setItem(key, had); bkPrevNote();
  return [hiddenEmpty, shownFull, isBarbell("Присед со штангой"), !isBarbell("Жим в тренажёре на плечи")];
});
ok(bc.every(Boolean), "копия: откат к пустым данным спрятан; подсказка про максимум тренажёра не для штанги", bc);
const pm = await ev(() => {
  // прокачка и прогресс в одной вкладке: босс с главной открывает «Неделю», схема «Тела» переключает режимы, старая «Мышцы» переезжает на «Тело»
  const pt = S.pgTab, pf = S.pgFig;
  showView("home"); renderHome(); document.getElementById("rpg-boss").click();
  const toNed = currentView === "progress" && S.pgTab === "ned" && !document.querySelector('#view-progress .pg-p[data-p="ned"]').hidden && !!document.querySelector("#rpg-week .rp-boss2");
  pgOpen("telo"); document.querySelector('#pg-mseg [data-m="rec"]').click();
  const rec = document.getElementById("rpg-fig").hidden && !document.getElementById("rec-map").hidden;
  document.querySelector('#pg-mseg [data-m="str"]').click();
  const rank = !document.getElementById("rpg-fig").hidden && !!document.querySelector("#rpg-fig .rf-svg");
  S.pgTab = "mysh"; S.pgMus = "load"; renderProgress();
  const mig = S.pgTab === "telo" && S.pgFig === "load" && !document.getElementById("mf-card").hidden;
  const hero = !!document.querySelector("#rpg-hero .rp-hero") && !document.querySelector('.pf-row[data-pf="rpg"]');
  S.pgTab = pt; S.pgFig = pf; save(); renderProgress(); showView("home");
  return [toNed, rec, rank, mig, hero];
});
ok(pm.every(Boolean), "прогресс + прокачка: босс ведёт на «Неделю», режимы схемы «Тела», переезд со старой «Мышцы», уровень сверху и без строки в профиле", pm);
const hs = await ev(() => {
  // history: empty sets left out, a skipped exercise reads «не делал»
  const hh = S.h;
  S.h = S.h.concat([{ id: W[0].id, n: "Тест", t: new Date().toISOString(), e: [["Присед со штангой", [["50", "5", true], ["", "", false]]], ["Жим штанги лёжа", [["", "", false], ["", "", false]]]] }]);
  const pt = S.pgTab; showView("progress"); renderProgress();
  const txt = document.getElementById("history-list").textContent;
  S.h = hh; S.pgTab = pt; renderProgress(); showView("home");
  return [!/\?×\?/.test(txt), /не делал/.test(txt), /50×5/.test(txt.replace(/\s/g, "")) || /50 × 5/.test(txt)];
});
ok(hs[0] && hs[1], "история: без «?×?», пропущенное упражнение — «не делал»", hs);
const qw = await ev(() => {
  // quest week on the progress tab: today's cell is not dressed as the home hero card; an empty bar draws no fill
  const qq = S.q, key = ymd(new Date());
  S.q = Object.assign({}, S.q || {}); delete S.q[key];
  renderRpgProfile();
  const cell = document.querySelector(".rp-wk .rw-d.now");
  const st = cell ? getComputedStyle(cell) : null;
  const plain = !!st && st.paddingTop === "0px" && st.marginBottom === "0px";
  const box = document.createElement("div"); box.innerHTML = xpBar(0, 100) + xpBar(30, 100);
  const bars = box.querySelectorAll(".rpg-bar");
  S.q = qq; renderRpgProfile();
  return [!!cell, plain, !cell || !cell.classList.contains("today"), !bars[0].querySelector("i"), !!bars[1].querySelector("i")];
});
ok(qw.every(Boolean), "прокачка: клетка сегодняшнего дня без стиля главной, пустая полоска без заливки", qw);
const hc = await ev(async () => {
  // history: an opened workout shows its own card; its records match the trophy count in the row
  const hh = S.h, pt = S.pgTab;
  S.h = S.h.concat([{ id: W[0].id, n: "Тест карточки", t: new Date().toISOString(), e: [["Присед со штангой", [["60", "5", true], ["60", "5", true]]], ["Жим штанги лёжа", [["", "", false]]]] }]);
  showView("progress"); renderProgress();
  const det = document.querySelector("#history-list .h-item");
  det.open = true; det.dispatchEvent(new Event("toggle"));
  const img = det.querySelector(".h-card-pv");
  for (let i = 0; i < 50 && img.hidden; i++) await new Promise(r => setTimeout(r, 100));
  const recOk = S.h.every(h => histRecs(h).length === prOf(h));
  S.h = hh; S.pgTab = pt; renderProgress(); showView("home");
  return [!img.hidden, /^data:image\/jpeg/.test(img.src || ""), recOk];
});
ok(hc.every(x => x === true), "история: карточка тренировки рисуется при раскрытии, рекорды совпадают со строкой", hc);
const hd = await ev(() => {
  // history: each exercise says what changed against the last time it was done
  const nm = "Присед со штангой", d0 = new Date(), mk = (days, sets) => ({ id: W[0].id, n: "Тест", t: new Date(d0.getTime() - days * 864e5).toISOString(), e: [[nm, sets], ["Планка", [["", "40", true]]]] });
  const a = mk(9, [["60", "5", true]]), b = mk(5, [["62.5", "5", true]]), c = mk(1, [["62.5", "7", true], ["", "", false]]);
  a.e[1][1][0][1] = "40"; b.e[1][1][0][1] = "50"; c.e[1][1][0][1] = "50";
  const hh = S.h; S.h = [a, b, c];
  const r = [histDelta(a, nm), histDelta(b, nm), histDelta(c, nm), histDelta(b, "Планка"), histDelta(c, "Планка")];
  showView("progress"); renderProgress();
  const chip = !!document.querySelector("#history-list .pl-d");
  S.h = hh; renderProgress(); showView("home");
  return [r[0].t === "впервые", r[1].t === "+2,5 кг" && r[1].c === "up", r[2].t === "+2 повт", r[3].t === "+10 сек", r[4].c === "same" && r[4].t === "=", chip, r.map(x => x && x.t).join("|")];
});
ok(hd.slice(0, 6).every(Boolean), "история: изменение к прошлому разу у каждого упражнения", hd);
const hr = await ev(() => {
  // history row: a small figure with the worked muscles and a bar of done sets
  const hh = S.h;
  S.h = S.h.concat([{ id: W[0].id, n: "Тест строки", t: new Date().toISOString(), e: [["Присед со штангой", [["60", "5", true], ["60", "5", false]]], ["Жим штанги лёжа", [["", "", false]]]] }]);
  showView("progress"); renderProgress();
  const row = document.querySelector("#history-list .h-item summary");
  const fig = row && row.querySelector(".h-fig svg"), bar = row && row.querySelector(".h-bar i");
  const lit = Object.keys(histFills(S.h[S.h.length - 1])).length, none = Object.keys(histFills({ e: [["Жим штанги лёжа", [["", "", false]]]] })).length;
  const w = bar ? bar.style.width : "";
  S.h = hh; renderProgress(); showView("home");
  return [!!fig, w === "33%", lit > 0, none === 0, w];
});
ok(hr.slice(0, 4).every(Boolean), "история: в строке фигурка с мышцами и полоска подходов", hr);
const hw = await ev(() => {
  // history: a heading for each week, with that week's workouts and tonnage
  const hh = S.h, now = new Date(), mk = (days, w) => ({ id: W[0].id, n: "Тест недели", t: new Date(now.getTime() - days * 864e5).toISOString(), e: [["Присед со штангой", [[String(w), "10", true]]]] });
  S.h = [mk(15, 100), mk(8, 50), mk(7, 50), mk(0, 60)];
  showView("progress"); renderProgress();
  const heads = [...document.querySelectorAll("#history-list .h-wk")].map(x => x.textContent);
  S.h = hh; renderProgress(); showView("home");
  return [heads.length >= 2, /^Эта неделя/.test(heads[0]), heads.some(x => /^Прошлая неделя/.test(x)), /1 тренировка/.test(heads[0]) && /600 кг/.test(heads[0]), heads.join(" | ")];
});
ok(hw.slice(0, 4).every(Boolean), "история: заголовки недель с числом тренировок и тоннажем", hw);
const sb = await ev(() => {
  // small fixes: plank shows seconds, one dot after a short date, same weight step in both views
  const plank = rxStr("Планка", "3×45"), squat = rxStr("Присед со штангой", "3×5");
  const d = shortDate(new Date(2026, 11, 16)).replace(/\.$/, "") + ".";
  return [plank === "3 × 45 сек", squat === "3 × 5", !/\.\.$/.test(d), plank, d];
});
ok(sb.slice(0, 3).every(Boolean), "мелочи: планка в секундах, одна точка после даты", sb);
const rl = await ev(() => {
  // the rest of the list: calendar summary, catalog without plan workouts, technique on «ты», team row
  drawMonthCal();
  const sum = (document.querySelector("#month-cal .mc-sum") || {}).textContent || "";
  const was = [catShow, catG]; catShow = true; catG = "Все"; renderWorkouts();
  const cards = [...document.querySelectorAll("#workouts-list .cat-card")].length;
  const inPlanShown = [...document.querySelectorAll("#workouts-list .cat-card .info span")].some(x => /в плане/.test(x.textContent));
  catShow = was[0]; catG = was[1]; renderWorkouts();
  const tech = Object.values(TECH).map(x => x.join(" ")).join(" ");
  const vy = /(?:^|[^А-Яа-яЁё])(?:[А-Яа-яЁё]+(?:йте|ьте|йтесь|итесь)|Опускайте|Тяните|Сгибайте)(?=[^А-Яа-яЁё]|$)/.test(tech);
  return [/^Сделано \d/.test(sum) && !/дней зала по графику:/.test(sum), cards === CATALOG.filter(w => !W.some(x => x.id === w.id)).length, !inPlanShown, !vy, sum, cards];
});
ok(rl.slice(0, 4).every(Boolean), "остаток списка: понятная сводка графика, каталог без плана, техника на «ты»", rl);
const fw = await ev(() => {
  // friends: week slots fill the row and empty ones stay visible
  const box = document.createElement("div"); box.style.width = "320px"; box.className = "card";
  box.innerHTML = frWeekHTML({ total: 4, done: 2, need: 2, ends: Date.now() + 2 * 864e5, left: [{ name: "a", n: 1 }] });
  document.body.appendChild(box);
  const dots = [...box.querySelectorAll(".fw-dots i")], w = dots.map(d => d.getBoundingClientRect().width);
  const empty = getComputedStyle(dots[3]).backgroundColor;
  box.remove();
  return [dots.length === 4, w.every(x => x > 50), !/rgba?\(0, 0, 0, 0\)/.test(empty), w, empty];
});
ok(fw.slice(0, 3).every(Boolean), "друзья: клетки недели во всю ширину, пустые видны", fw);
const nx = await ev(() => {
  // active workout: «дальше» card shows the next exercise (with its replacement), «завершить» on the last; time in the header after the first set
  const w = W.find(x => x.e.length >= 3); if (!w) return [false];
  const keepS = S.s, keepWs = S.ws, keepAlt = S.alt[w.id + ":1"];
  S.s = {}; S.ws = {}; S.alt[w.id + ":1"] = "Тестовая замена";
  startWorkout(w.id); showView("active"); curEx = 0; renderActive();
  const card = document.getElementById("nx-card"), tm = document.getElementById("active-time");
  const shown = !card.hidden, name = document.getElementById("nx-name").textContent, rx = document.getElementById("nx-rx").textContent;
  const noTime = tm.hidden;
  S.ws[w.id] = Date.now() - (32 * 60 + 14) * 1000; renderActive();
  const t1 = tm.hidden ? "" : tm.textContent;
  S.ws[w.id] = Date.now() - (75 * 60 + 5) * 1000; woTime();
  const t2 = tm.textContent;
  curEx = w.e.length - 1; renderActive();
  const lastHidden = !card.hidden && document.getElementById("nx-name").textContent === "Завершить тренировку";
  EDIT = true; renderActive(); const editHidden = card.hidden && tm.hidden; EDIT = false;
  S.s = keepS; S.ws = keepWs; if (keepAlt) S.alt[w.id + ":1"] = keepAlt; else delete S.alt[w.id + ":1"]; curEx = 0; showView("home");
  return [shown, name === "Тестовая замена", rx === rxStr("Тестовая замена", w.e[1][1]), noTime, t1 === "32:14", t2 === "1:15:05", lastHidden, editHidden, name, rx, t1, t2];
});
ok(nx.slice(0, 8).every(Boolean), "тренировка: карточка «дальше» со следующим упражнением, на последнем «Завершить тренировку», время в шапке после первого подхода", nx);
const nq = await ev(() => {
  // «дальше» sheet: tap on the card opens the queue; next exercise large, the rest with their status, done ones folded; a row jumps there
  const w = W.find(x => x.e.length >= 4); if (!w) return [false];
  const keepS = S.s, keepAlt = S.alt[w.id + ":1"], sh = document.getElementById("nq-sheet"), body = document.getElementById("nq-body");
  const mark = (i, n) => { for (let j = 0; j < n; j++) S.s[w.id + ":" + i + ":" + j] = { w: "20", r: "10", d: true }; };
  S.s = {}; S.alt[w.id + ":1"] = "Тестовая замена";
  startWorkout(w.id); showView("active"); curEx = 0; renderActive();
  document.getElementById("nx-card").click();
  const open = !sh.hidden, big = body.querySelector(".nq-next .nq-nm").textContent, sub = body.querySelector(".nq-next .nq-sub") && body.querySelector(".nq-next .nq-sub").textContent;
  const rows0 = body.querySelectorAll(".nq-list .nq-row").length, left0 = body.querySelector(".nq-left").textContent, cur0 = !body.querySelector(".nq-row.cur");
  document.getElementById("nq-close").click();
  const closed = sh.hidden;
  // middle: first exercise done, fourth one started, on the second
  mark(0, P(w.e[0][1]).n); S.s[w.id + ":3:0"] = { w: "20", r: "10", d: true }; curEx = 1; renderActive(); nqOpen();
  const n = w.e.length, part = [...body.querySelectorAll(".nq-row.part .nq-st")].map(x => x.textContent).join(), fold = body.querySelector("#nq-done-t b").textContent;
  const left1 = body.querySelector(".nq-left").textContent;
  document.getElementById("nq-done-t").click(); const unfolded = body.querySelectorAll(".nq-row.done").length;
  body.querySelector('.nq-row[data-go="3"]').click();
  const jumped = curEx === 3 && sh.hidden;
  // last exercise: «это последнее», unfinished earlier ones listed
  curEx = n - 1; renderActive(); nqOpen();
  const last = body.querySelector(".nq-last") && body.querySelector(".nq-last").textContent, lastList = body.querySelectorAll(".nq-list .nq-row:not(.nq-done)").length, lastCur = !!body.querySelector(".nq-row.cur");
  nqClose();
  S.s = keepS; if (keepAlt) S.alt[w.id + ":1"] = keepAlt; else delete S.alt[w.id + ":1"]; curEx = 0; showView("home");
  return [open, big === "Тестовая замена", sub === "вместо " + w.e[1][0], rows0 === n - 2, left0 === "осталось " + n + " " + plural(n, "упражнение", "упражнения", "упражнений"), cur0,
    closed, part === "1 из " + P(w.e[3][1]).n, fold === "Сделано: 1", left1 === "осталось " + (n - 1) + " " + plural(n - 1, "упражнение", "упражнения", "упражнений"), unfolded === 1, jumped,
    last === "Это последнее упражнение" && lastCur, lastList === n - 1, big, sub, rows0, left0, part, fold, left1, lastList];
});
ok(nq.slice(0, 14).every(Boolean), "лист «дальше»: открывается с карточки, следующее крупно с заменой, очередь со статусами, сделанные свёрнуты, строка ведёт к упражнению, на последнем «Это последнее упражнение»", nq);
// после долгой смены: вопрос в день зала сразу после смен, «короче» — на подход меньше, «легче» — вес −10%, прибавка от прошлой полной
const tw = await ev(() => {
  const keep = { sched: S.sched, tired: S.tired, h: S.h, s: S.s, q: S.q, ws: S.ws }, today = new Date();
  const y = new Date(today); y.setDate(y.getDate() - 3);
  S.sched = { mode: "shift", work: 3, off: 3, gym: [0, 2], start: ymd(today) }; S.tired = {}; S.s = {}; S.q = {}; S.ws = {};
  const d = k => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + k); return x.toISOString(); };
  const sets = (w, r) => [[String(w), String(r), true], [String(w), String(r), true], [String(w), String(r), true]];
  S.h = [{ id: "z1", n: "Z", t: d(-6), e: [["Жим штанги лёжа", sets(60, 8)]] }];
  const out = {};
  out.ask = tiredAsk(); renderHome();
  out.homeQ = !document.getElementById("today-tw").hidden && /долгой/.test(document.getElementById("today-tw").textContent);
  // a rest day (day 1 of the off block) is not "after shift"
  const t1 = new Date(today); t1.setDate(t1.getDate() + 1); out.notNext = !afterShift(t1);
  const w = { id: "z1", n: "Z", e: [["Жим штанги лёжа", "3×8-12"], ["Сгибания рук со штангой", "2×10-12"]] };
  setTired("short");
  out.short = [setsN(w, 0), setsN(w, 1), rxN(w, 0)];
  out.homeChoice = (renderHome(), /Короче/.test(document.getElementById("today-tw").textContent));
  out.noAsk = !tiredAsk();
  setTired("light");
  out.lite = [liteW("Жим штанги лёжа", 62.5), liteW("Жим гантелей лёжа", 24), liteW("Подтягивания", 10)];
  // a light workout saved with lt: the next weight hint comes from the last full one (60×8 → push, not 56×…)
  S.h.push({ id: "z1", n: "Z", t: d(-1), lt: "light", e: [["Жим штанги лёжа", sets(55, 12)]] });
  const q1 = Q("Жим штанги лёжа", "3×8-12");
  out.skip = q1 && q1.w === 60;
  // a short workout (2 of 3 sets at the top) still earns the weight step
  S.h.push({ id: "z1", n: "Z", t: d(0), lt: "short", e: [["Жим штанги лёжа", [["60", "12", true], ["60", "12", true]]]] });
  const q2 = Q("Жим штанги лёжа", "3×8-12");
  out.shortUp = q2 && q2.kind === "up";
  // quests: sleep is added on a day after a long shift
  S.h = S.h.slice(0, 1); setTired("short");
  out.sleep = qDay(new Date()).ids.includes("sl") && qDay(new Date()).tired;
  setTired("no"); out.normal = !tiredNow() && !tiredAsk() && setsN(w, 0) === 3;
  out.exp = JSON.parse(JSON.stringify(expo())).tired && JSON.parse(JSON.stringify(expo())).tired[ymd(today)] === "no";
  Object.assign(S, keep); renderHome();
  return out;
});
ok(tw.ask && tw.homeQ && tw.notNext, "смена: в день зала после смен спрашивает про долгую смену, в следующий выходной — нет", tw);
ok(tw.short[0] === 2 && tw.short[1] === 2 && tw.short[2] === "2×8-12" && tw.homeChoice && tw.noAsk, "смена «короче»: 3 подхода → 2, 2 остаются 2, выбор на главной", tw);
ok(tw.lite[0] === 57.5 && tw.lite[1] === 20 && tw.lite[2] === 10, "смена «легче»: около −10% по блинам и ряду гантелей, свой вес не трогаем", tw);
ok(tw.skip && tw.shortUp, "смена: прогрессия пропускает «легче», «короче» не мешает прибавке", tw);
ok(tw.sleep && tw.normal && tw.exp, "смена: в такой день в заданиях есть сон; «как обычно» снимает режим; ответ попадает в копию", tw);
// мелочи журнала: заметка к упражнению, отметки «до отказа» и «дроп», дроп-сет сверх плана, суперсеты
const jb = await ev(() => {
  const keep = { h: S.h, s: S.s, ws: S.ws, xs: S.xs, note: S.note, alt: S.alt }, out = {};
  const d = k => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + k); return x.toISOString(); };
  const st = (w, r, x) => x ? [String(w), String(r), true, x] : [String(w), String(r), true];
  S.s = {}; S.ws = {}; S.xs = {}; S.alt = {};
  // заметка: видна на экране упражнения, не больше 120 знаков, попадает в копию
  setNote("Жим штанги лёжа", "  сиденье   на 4  ");
  out.note = noteOf("Жим штанги лёжа") === "сиденье на 4";
  setNote("Жим ногами", "x".repeat(300)); out.noteMax = noteOf("Жим ногами").length === 120; setNote("Жим ногами", "");
  out.noteGone = !("Жим ногами" in S.note);
  out.noteExp = JSON.parse(JSON.stringify(expo())).note["Жим штанги лёжа"] === "сиденье на 4";
  // отказ: все по верху, но до отказа уже на 1-м подходе → вес держим; отказ только на последнем → прибавка
  S.h = [{ id: "z1", n: "Z", t: d(-3), e: [["Жим штанги лёжа", [st(60, 10, "f"), st(60, 10), st(60, 10)]]] }];
  const qa = Q("Жим штанги лёжа", "3×8-10");
  out.failHold = qa.kind === "push" && qa.w === 60 && /до отказа уже на 1-м/.test(qa.why);
  S.h = [{ id: "z1", n: "Z", t: d(-3), e: [["Жим штанги лёжа", [st(60, 10), st(60, 10), st(60, 10, "f")]]] }];
  out.failLastUp = Q("Жим штанги лёжа", "3×8-10").kind === "up";
  // свой вес: отказ на 1-м из 3 по верху → цель та же
  S.h = [{ id: "z1", n: "Z", t: d(-3), e: [["Отжимания от пола", [st("", 15, "f"), st("", 15), st("", 15)]]] }];
  const qb2 = Q("Отжимания от пола", "3×10-15"); out.failBw = qb2.kind === "push" && qb2.r === 15;
  // дроп-сет в истории не мешает прибавке и не попадает в «прошлый раз»
  S.h = [{ id: "z1", n: "Z", t: d(-3), e: [["Жим штанги лёжа", [st(60, 10), st(60, 10), st(60, 10), st(47.5, 6, "d")]]] }];
  out.dropUp = Q("Жим штанги лёжа", "3×8-10").kind === "up" && L("z1", "Жим штанги лёжа").length === 3;
  out.restFail = restFor("Жим штанги лёжа", "3×8-10", 8, true)[0] === restFor("Жим штанги лёжа", "3×8-10", 8)[0] + 30;
  out.dropW = [dropW("Жим штанги лёжа", 60), dropW("Жим гантелей лёжа", 20)];
  // копия: отметка подхода сохраняется, мусор в ней отбрасывается
  const ch = cleanHistory([{ id: "z1", n: "Z", t: d(-1), ss: [0, 5], e: [["A", [["50", "8", true, "df"], ["50", "8", true, "<b>"]]], ["B", [["10", "10", true]]]] }]);
  out.clean = ch[0].e[0][1][0][3] === "df" && ch[0].e[0][1][1].length === 3 && JSON.stringify(ch[0].ss) === "[0]";
  // экран тренировки: заметка, отметки на подходе, «+ Дроп-сет», суперсет
  S.h = [{ id: "z1", n: "Z", t: d(-3), e: [["Жим штанги лёжа", [st(60, 8), st(60, 8), st(60, 8)]]] }];
  const w = { id: "zj", n: "Журнал", e: [["Жим штанги лёжа", "3×8-10"], ["Тяга штанги в наклоне", "2×8-10"], ["Сгибания рук со штангой", "2×10-12"]] };
  W.push(w);
  startWorkout(w.id); showView("active"); curEx = 0; FOCUS = null; renderActive();
  const nt = document.getElementById("ex-note");
  out.noteShown = !nt.hidden && /сиденье на 4/.test(nt.textContent) && document.getElementById("btn-note").hidden;
  document.getElementById("note-t").click(); const ni = document.getElementById("note-in");
  out.noteEdit = !!ni && ni.value === "сиденье на 4";
  ni.value = "сиденье на 5"; ni.oninput(); document.getElementById("note-ok").click();
  out.noteSaved = noteOf("Жим штанги лёжа") === "сиденье на 5" && /сиденье на 5/.test(document.getElementById("ex-note").textContent);
  const tags = [...document.querySelectorAll(".fz-tag")].map(b => b.textContent);
  out.tags = tags.join("|") === "До отказа|Дроп-сет";
  document.querySelector('.fz-tag[data-tg="f"]').click();
  out.tagSet = S.s["zj:0:0"] && S.s["zj:0:0"].x === "f";
  document.getElementById("fz-w").value = "60"; document.getElementById("fz-r").value = "8"; document.getElementById("fz-rec").click();
  out.restAfterFail = !document.getElementById("rest-bar").hidden && /до отказа/.test(document.getElementById("rest-lab").textContent);
  out.noDropBefore = !!document.getElementById("fz-drop");
  document.getElementById("fz-drop").click();
  out.drop = setsN(w, 0) === 4 && S.s["zj:0:3"].x === "d" && S.s["zj:0:3"].w === "47.5" && document.getElementById("rest-bar").hidden && /Дроп-сет/.test(document.querySelector(".fz-lab").textContent) && rxN(w, 0) === "3×8-10";
  document.getElementById("fz-xdel").click();
  out.dropDel = setsN(w, 0) === 3 && !S.s["zj:0:3"];
  // суперсет 0+1: после подхода первого — сразу второе без отдыха; после второго — отдых и снова первое
  ssSet(w, 0, true);
  out.ssCan = !ssCan(w, 1) && ssCan(w, 2) === false && JSON.stringify(ssPair(w, 1)) === "[0,1]";
  S.s = {}; stopT(false); curEx = 0; FOCUS = null; renderActive();
  out.ssChip = /суперсет · 1 из 2/.test(document.getElementById("ex-chips").textContent) && /по суперсету/.test(document.getElementById("nx-card").textContent) && /без отдыха/.test(document.getElementById("nx-rx").textContent);
  out.ssSegs = document.querySelector("#segs button.ss-a") && document.querySelector("#segs button.ss-b");
  document.getElementById("fz-w").value = "60"; document.getElementById("fz-r").value = "8"; document.getElementById("fz-rec").click();
  out.ssGo = curEx === 1 && document.getElementById("rest-bar").hidden && !document.getElementById("ss-msg").hidden;
  document.getElementById("fz-w").value = "50"; document.getElementById("fz-r").value = "10"; document.getElementById("fz-rec").click();
  out.ssBack = curEx === 0 && !document.getElementById("rest-bar").hidden && /суперсет/.test(document.getElementById("rest-lab").textContent);
  // правка: перестановка разбирает пару, удаление сдвигает
  const w2 = { id: "zk", e: [["A", "3×10"], ["B", "3×10"], ["C", "3×10"], ["D", "3×10"]], ss: [2] };
  ssDel(w2, 0); out.ssDel = JSON.stringify(w2.ss) === "[1]";
  ssMove(w2, 1, 0); out.ssMove = !w2.ss;
  // история: суперсет и отметки видны
  out.histLine = (() => { stopT(false); const ss = ssList(w); return ss.length === 1; })();
  W.splice(W.indexOf(w), 1);
  Object.assign(S, keep); stopT(false); curEx = 0; FOCUS = null; showView("home");
  return out;
});
ok(jb.note && jb.noteMax && jb.noteGone && jb.noteExp, "журнал: заметка к упражнению чистится, режется до 120 знаков, удаляется и попадает в копию", jb);
ok(jb.failHold && jb.failLastUp && jb.failBw, "журнал: отказ не на последнем подходе — вес держим, отказ на последнем — прибавка", jb);
ok(jb.dropUp && jb.restFail && jb.dropW[0] === 47.5 && jb.dropW[1] === 16 && jb.clean, "журнал: дроп-сет не мешает прибавке, после отказа отдых длиннее, вес дропа −20%, копия хранит отметки", jb);
ok(jb.noteShown && jb.noteEdit && jb.noteSaved && jb.tags && jb.tagSet && jb.restAfterFail, "журнал: заметка на экране упражнения правится на месте, отметки на подходе", jb);
ok(jb.noDropBefore && jb.drop && jb.dropDel, "журнал: «+ Дроп-сет» добавляет подход −20% без отдыха, его можно убрать", jb);
ok(jb.ssCan && jb.ssChip && jb.ssSegs && jb.ssGo && jb.ssBack && jb.ssDel && jb.ssMove, "журнал: суперсет — второе сразу без отдыха, после него отдых и снова первое; правка тренировки чинит пары", jb);
ok(!errs.length, "без ошибок JS", errs);
await b.close(); srv.close();
console.log(fails ? "FAILED: " + fails : "ALL CALC TESTS PASSED");
process.exit(fails ? 1 : 0);
