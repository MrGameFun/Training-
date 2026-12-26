// Hashmark · карточки для сторис и чатов, итог месяца, «поделиться программой».
// Обычный (не модульный) скрипт: грузится после основного из index.html и делит с ним глобальные имена ($, S, W, FR, frCall…).
// Всё здесь вызывается только по действию пользователя, поэтому порядок загрузки безопасен.

// ---------- Workout card for Telegram stories (1080×1920), also sent by the bot's inline mode ----------
const CARD_ACC = { green: "#4ADE80", blue: "#60A5FA", purple: "#A78BFA", orange: "#FB923C", steel: "#FF7A47", gold: "#E6C27A", volt: "#C8FF3A", chalk: "#6D8BFF", board: "#6EE7A0", "board-n": "#6EE7A0" };
const CARD_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
function cardStats(entry) {
  let tot = 0, dn = 0, vol = 0;
  const best = [];
  entry.e.forEach(x => {
    let b = null;
    x[1].forEach(t => { tot++; if (t[2]) { dn++; const w = +t[0], r = +t[1]; if (w > 0 && r > 0) { vol += setVol(x[0], w, r, entry.t); const e = w * (1 + r / 30); if (!b || e > b.e) b = { n: x[0], w, r, e }; } } });
    if (b) best.push(b);
  });
  return { tot, dn, vol, best: best.sort((a, b) => b.e - a.e) };
}
function cardDraw(entry, recs) {
  const W = 1080, H = 1920, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d"), acc = CARD_ACC[styleOf() !== "std" ? styleOf() : S.accent || "green"] || CARD_ACC.green, st = cardStats(entry);
  const F = (w, px) => w + " " + px + "px " + CARD_FONT;
  // background
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0E1411"); bg.addColorStop(1, "#060807");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.85, 260, 0, W * 0.85, 260, 900); glow.addColorStop(0, acc + "55"); glow.addColorStop(1, acc + "00");
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  // diagonal plate stripes
  g.save(); g.globalAlpha = 0.05; g.strokeStyle = "#fff"; g.lineWidth = 2;
  for (let i = -H; i < W; i += 46) { g.beginPath(); g.moveTo(i, H); g.lineTo(i + H * 0.6, 0); g.stroke(); }
  g.restore();
  // logo: hexagon + HASHMARK
  const lx = 110, ly = 170;
  hexLogo(g, lx, ly, 56, acc);
  g.textBaseline = "middle"; g.font = F(900, 54); g.fillStyle = "#fff"; g.fillText("HASH", 186, ly);
  g.fillStyle = acc; g.fillText("MARK", 186 + g.measureText("HASH").width, ly);
  // date + workout name
  const d = new Date(entry.t);
  g.textBaseline = "alphabetic"; g.fillStyle = "#9CA3AF"; g.font = F(600, 40);
  g.fillText(d.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" }), 80, 360);
  g.fillStyle = "#fff"; g.font = F(800, 76);
  const words = String(entry.n || "Тренировка").split(" "); let line = "", y = 452;
  words.forEach(w => { const t = line ? line + " " + w : w; if (g.measureText(t).width > W - 160 && line) { g.fillText(line, 80, y); y += 88; line = w; } else line = t; });
  g.fillText(line, 80, y);
  // big tonnage
  y += 250;
  const big = st.vol >= 1000 ? fmtKg(Math.round(st.vol / 100) / 10) : String(Math.round(st.vol));
  g.font = F(900, 260); g.fillStyle = "#fff"; g.fillText(big, 72, y);
  const bw = g.measureText(big).width;
  g.font = F(800, 96); g.fillStyle = acc; g.fillText(st.vol >= 1000 ? "т" : "кг", 72 + bw + 24, y);
  g.font = F(600, 40); g.fillStyle = "#9CA3AF"; g.fillText("поднято за тренировку", 80, y + 64);
  // stat tiles
  y += 130;
  const tiles = [[st.dn + "/" + st.tot, "подходов"], [entry.dur ? entry.dur + " мин" : "—", "в зале"], [String(recs.length), plural(recs.length, "рекорд", "рекорда", "рекордов")]];
  const tw = (W - 160 - 40) / 3;
  tiles.forEach((t, i) => {
    const x = 80 + i * (tw + 20);
    g.fillStyle = "rgba(255,255,255,0.06)"; rr(g, x, y, tw, 190, 32); g.fill();
    g.font = F(800, 64); g.fillStyle = i === 2 && recs.length ? "#FBBF24" : "#fff"; g.fillText(t[0], x + 34, y + 96);
    g.font = F(600, 34); g.fillStyle = "#9CA3AF"; g.fillText(t[1], x + 34, y + 150);
  });
  // records or best sets
  y += 290;
  const list = recs.length ? recs.slice(0, 4).map(r => ({ n: r.n, v: fmtKg(r.w) + " кг × " + r.r, d: r.d })) : st.best.slice(0, 4).map(b => ({ n: b.n, v: fmtKg(b.w) + " кг × " + b.r, d: "" }));
  g.font = F(800, 38); g.fillStyle = recs.length ? "#FBBF24" : "#9CA3AF";
  g.fillText(recs.length ? "🏆  НОВЫЕ РЕКОРДЫ" : "ЛУЧШИЕ ПОДХОДЫ", 80, y); y += 40;
  list.forEach(r => {
    g.fillStyle = "rgba(255,255,255,0.06)"; rr(g, 80, y, W - 160, 128, 28); g.fill();
    g.font = F(800, 42); const vw = g.measureText(r.v).width, room = W - 116 - (r.d ? 170 : 0) - vw - 36 - 116;
    g.font = F(700, 40); g.fillStyle = "#fff"; let nm = r.n;
    while (g.measureText(nm + "…").width > room && nm.length > 4) nm = nm.slice(0, -1);
    if (nm !== r.n) nm = nm.trim() + "…";
    g.fillText(nm, 116, y + 78);
    g.textAlign = "right"; g.font = F(800, 42); g.fillStyle = "#fff"; g.fillText(r.v, W - 116 - (r.d ? 170 : 0), y + 78);
    if (r.d) { g.font = F(800, 36); g.fillStyle = acc; g.fillText(r.d.replace(" повт.", " пт").replace("новый 1ПМ", "1ПМ ↑"), W - 116, y + 78); }
    g.textAlign = "left"; y += 148;
  });
  // footer
  g.fillStyle = "#9CA3AF"; g.font = F(600, 36); g.textAlign = "center";
  g.fillText("Записываю тренировки в Hashmark", W / 2, H - 150);
  g.fillStyle = acc; g.font = F(800, 40); g.fillText("t.me/IronGymLog_bot", W / 2, H - 92);
  g.textAlign = "left";
  return c;
}
// Hashmark hexagon logo on a canvas: centre (cx, cy), radius R, coloured by the accent
function hexLogo(g, cx, cy, R, acc) {
  const P = (a, r) => [cx + Math.cos(a) * R * r, cy + Math.sin(a) * R * r], ang = i => -Math.PI / 2 + i * Math.PI / 3;
  const poly = pts => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); };
  g.fillStyle = acc; poly([0, 1, 2, 3, 4, 5].map(i => P(ang(i), 1)));
  const shade = ["rgba(255,255,255,.45)", "rgba(255,255,255,.22)", "rgba(0,0,0,.2)", "rgba(0,0,0,.45)", "rgba(0,0,0,.32)", "rgba(255,255,255,.14)"];
  for (let i = 0; i < 6; i++) { g.fillStyle = shade[i]; poly([P(ang(i), 1), P(ang(i + 1), 1), P(ang(i + 1), 0.75), P(ang(i), 0.75)]); }
  // tally marks: four sticks and a stroke across
  const u = R / 40; g.save(); g.strokeStyle = "#0E1110"; g.lineCap = "round"; g.lineWidth = 4.5 * u; g.beginPath();
  [-13, -4.5, 4, 12.5].forEach(x => { g.moveTo(cx + x * u, cy - 12 * u); g.lineTo(cx + x * u, cy + 12 * u); });
  g.moveTo(cx - 19 * u, cy + 9 * u); g.lineTo(cx + 19 * u, cy - 9 * u); g.stroke(); g.restore();
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

const CARD = { url: null, blob: null, busy: false, for: null };
async function cardPrepare(entry, recs) {
  if (CARD.for === entry.t) return;
  CARD.for = entry.t; CARD.url = null; CARD.blob = null;
  const bgi = await boardAssets(), c = bgi ? boardWorkout(entry, recs, bgi) : cardDraw(entry, recs);
  const pv = $("dn-card-pv");
  if (pv) { pv.src = c.toDataURL("image/jpeg", 0.7); pv.hidden = false; }
  CARD.blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.88));
  if (frOn()) {
    try {
      const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(CARD.blob); });
      const st = cardStats(entry);
      const j = await frCall("/card", { jpg: b64, t: new Date(entry.t).getTime(), n: entry.n, vol: Math.round(st.vol), recs: recs.length, dur: entry.dur || 0 });
      if (CARD.for === entry.t) CARD.url = j.url;
    } catch (e) {}
  }
  cardButtons();
}
function cardButtons() {
  const story = $("dn-story"), send = $("dn-send");
  if (!story) return;
  const a = TG && TG.app, canStory = !!(a && a.shareToStory && a.isVersionAtLeast && a.isVersionAtLeast("7.8") && CARD.url);
  story.hidden = !canStory;
  send.hidden = !(a && a.switchInlineQuery && CARD.url);
}
function cardStory() {
  const a = TG.app; if (!a || !CARD.url) return;
  try { a.shareToStory(CARD.url, { text: "Тренировка в Hashmark 💪", widget_link: { url: BOT_LINK, name: "Hashmark" } }); } catch (e) { $("dn-msg").textContent = "Не получилось открыть сторис: обнови Telegram."; }
}
function cardSend() {
  try { TG.app.switchInlineQuery("", ["users", "groups", "channels"]); } catch (e) { $("dn-msg").textContent = "Включи inline-режим бота или обнови Telegram."; }
}
async function cardSave() {
  if (!CARD.blob) return;
  const f = new File([CARD.blob], "hashmark.jpg", { type: "image/jpeg" });
  try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { return; }
  if (TG && TG.app && TG.app.downloadFile && CARD.url) { try { TG.app.downloadFile({ url: CARD.url, file_name: "hashmark.jpg" }); return; } catch (e) {} }
  const a = document.createElement("a"); a.href = URL.createObjectURL(CARD.blob); a.download = "hashmark.jpg"; a.click();
}


// ---------- the same card for any workout in the history: drawn when its row is opened, saved on a tap ----------
// records are counted against every earlier workout, the same way the summary screen counts them
function histRecs(entry) {
  const run = {}, recs = [];
  S.h.slice().sort((a, b) => new Date(a.t) - new Date(b.t)).some(h => {
    const mine = h === entry;
    h.e.forEach(x => {
      if (exKind(x[0]) === "assist") return;
      let b = null;
      x[1].forEach(t => { const w = +t[0], r = +t[1]; if (t[2] && w > 0 && r > 0) { const e = w * (1 + r / 30); if (!b || e > b.e) b = { e, w, r }; } });
      if (!b) return;
      const p = run[x[0]];
      if (mine && p && b.e > p.e + 0.01) recs.push({ n: x[0], w: b.w, r: b.r, d: b.w > p.w ? "+" + fmtKg(b.w - p.w) + " кг" : b.r > p.r ? "+" + (b.r - p.r) + " повт." : "новый 1ПМ" });
      if (!p || b.e > p.e) run[x[0]] = b;
    });
    return mine;
  });
  return recs;
}
const HCARD = new WeakMap();
async function histCard(entry, img) {
  if (HCARD.has(entry)) { img.src = HCARD.get(entry).src; img.hidden = false; return; }
  const recs = histRecs(entry), bgi = await boardAssets().catch(() => null), c = bgi ? boardWorkout(entry, recs, bgi) : cardDraw(entry, recs);
  const it = { src: c.toDataURL("image/jpeg", 0.7), blob: null, url: null, recs: recs.length };
  it.blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.88));
  HCARD.set(entry, it);
  img.src = it.src; img.hidden = false;
}
async function histCardSave(entry, msg) {
  const it = HCARD.get(entry); if (!it || !it.blob) return;
  const f = new File([it.blob], "hashmark.jpg", { type: "image/jpeg" });
  try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { return; }
  if (TG && TG.app && TG.app.downloadFile && frOn()) {
    try {
      if (!it.url) {
        if (msg) msg.textContent = "Готовлю картинку…";
        const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(it.blob); });
        const st = cardStats(entry);
        const j = await frCall("/card", { jpg: b64, t: new Date(entry.t).getTime(), n: entry.n, vol: Math.round(st.vol), recs: it.recs, dur: entry.dur || 0 });
        it.url = j.url;
      }
      if (msg) msg.textContent = "";
      TG.app.downloadFile({ url: it.url, file_name: "hashmark.jpg" }); return;
    } catch (e) { if (msg) msg.textContent = "Не получилось сохранить, попробуй ещё раз."; return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(it.blob); a.download = "hashmark.jpg"; a.click();
}

// ---------- share cards on the chalkboard: the gym wall photo as background, numbers written in chalk ----------
let BOARD_A = null, BOARD_MARK = null;
function boardAssets() {
  if (!BOARD_A) BOARD_A = Promise.all([
    new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = "img/board-story.jpg"; }),
    new Promise(ok => { const im = new Image(); im.onload = () => { BOARD_MARK = im; ok(); }; im.onerror = () => ok(); im.src = "img/mark-chalk.png"; }),
    document.fonts ? Promise.all([document.fonts.load('700 80px "IL Oswald"', "ДЕКАБРЬ 0123"), document.fonts.load('400 44px "IL Marker"', "HASHMARK"), document.fonts.load('500 40px "IL Caveat"', "итог месяца Hashmark 0123")]).catch(() => null) : null
  ]).then(r => r[0]).catch(() => { BOARD_A = null; return null; });
  return BOARD_A;
}
// the dark board inside the photo (1080×1920): content lives in this box
const BRD = { x: 162, y: 300, r: 936, b: 1440 };
const CHALK = "#EEE9DC", CHALK2 = "rgba(238,233,220,.62)", CHALK_REC = "#F6D36B";
function boardBase(img, acc) {
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, W, H);
  g.shadowColor = "rgba(255,255,255,.22)"; g.shadowBlur = 3;
  if (BOARD_MARK) g.drawImage(BOARD_MARK, BRD.x - 8, BRD.y - 8, 76, 76); else hexLogo(g, BRD.x + 30, BRD.y + 30, 30, acc);
  g.save(); g.translate(BRD.x + 78, BRD.y + 32); g.rotate(-0.035);
  g.textBaseline = "middle"; g.font = '400 40px "IL Marker",' + CARD_FONT; g.fillStyle = CHALK; g.fillText("HASH", 0, 0);
  g.fillStyle = acc; g.fillText("MARK", g.measureText("HASH").width + 2, 0); g.restore();
  g.textBaseline = "alphabetic";
  // footer on the floor under the board
  g.save(); g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 10;
  g.textAlign = "center"; g.fillStyle = CHALK; g.font = '500 42px "IL Caveat",' + CARD_FONT; g.fillText("Тихий зал, полная доска.", W / 2, 1838);
  g.fillStyle = acc; g.font = '600 38px "IL Oswald",' + CARD_FONT; g.fillText("t.me/IronGymLog_bot", W / 2, 1888);
  g.restore(); g.textAlign = "left";
  return { c, g };
}
const OS = (w, px) => w + ' ' + px + 'px "IL Oswald",' + CARD_FONT, CV = (px) => '500 ' + px + 'px "IL Caveat",' + CARD_FONT;
function chalkBox(g, x, y, w, h) {
  g.save(); g.shadowBlur = 0; g.strokeStyle = "rgba(238,233,220,.38)"; g.lineWidth = 3; g.setLineDash([14, 9]);
  g.beginPath(); g.moveTo(x + 2, y); g.lineTo(x + w, y + 3); g.lineTo(x + w - 2, y + h); g.lineTo(x, y + h - 2); g.closePath(); g.stroke(); g.restore();
}
function chalkRule(g, y) { g.save(); g.shadowBlur = 0; g.strokeStyle = "rgba(238,233,220,.22)"; g.lineWidth = 2; g.setLineDash([10, 10]); g.beginPath(); g.moveTo(BRD.x, y); g.lineTo(BRD.r, y + 2); g.stroke(); g.restore(); }
function fitText(g, t, max) { let s = t; while (g.measureText(s + "…").width > max && s.length > 4) s = s.slice(0, -1); return s === t ? t : s.trim() + "…"; }
function boardRows(g, list, y, maxY) {
  list.forEach(r => {
    if (y + 56 > maxY) return;
    g.font = OS(600, 40); const vw = g.measureText(r.v).width;
    g.font = OS(600, 34); const dw = r.d ? g.measureText(r.d).width + 22 : 0;
    g.font = CV(44); g.fillStyle = CHALK; g.fillText(fitText(g, r.n, BRD.r - BRD.x - vw - dw - 30), BRD.x, y + 40);
    g.textAlign = "right"; g.font = OS(600, 40); g.fillStyle = CHALK; g.fillText(r.v, BRD.r - dw, y + 40);
    if (r.d) { g.font = OS(600, 34); g.fillStyle = r.dc || CHALK_REC; g.fillText(r.d, BRD.r, y + 40); }
    g.textAlign = "left"; chalkRule(g, y + 60); y += 74;
  });
  return y;
}
function boardWorkout(entry, recs, img) {
  const acc = CARD_ACC[styleOf() !== "std" ? styleOf() : S.accent || "green"] || CARD_ACC.green, st = cardStats(entry);
  const { c, g } = boardBase(img, acc);
  let y = BRD.y + 130;
  const d = new Date(entry.t);
  g.font = CV(48); g.fillStyle = CHALK2; g.fillText(d.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" }), BRD.x, y);
  const [nm1, nm2] = nameParts(entry.n || "Тренировка");
  y += 84; g.font = OS(700, 70); g.fillStyle = CHALK;
  const words = String(nm1).toUpperCase().split(" "); let line = "", n = 0;
  words.forEach(w => { const t = line ? line + " " + w : w; if (g.measureText(t).width > BRD.r - BRD.x && line && n < 1) { g.fillText(line, BRD.x, y); y += 76; line = w; n++; } else line = t; });
  g.fillText(fitText(g, line, BRD.r - BRD.x), BRD.x, y);
  if (nm2) { y += 58; g.font = CV(52); g.fillStyle = CHALK2; g.fillText(fitText(g, nm2, BRD.r - BRD.x), BRD.x, y); y -= 20; }
  // big tonnage
  y += 236;
  const big = st.vol >= 1000 ? fmtKg(Math.round(st.vol / 100) / 10) : String(Math.round(st.vol));
  g.font = OS(700, 230); g.fillStyle = CHALK; g.fillText(big, BRD.x - 6, y);
  const bw = g.measureText(big).width; g.font = CV(110); g.fillStyle = acc; g.fillText(st.vol >= 1000 ? "т" : "кг", BRD.x + bw + 18, y);
  g.font = CV(46); g.fillStyle = CHALK2; g.fillText("подняли за тренировку", BRD.x, y + 62);
  // tiles
  y += 110;
  const tiles = [[st.dn + "/" + st.tot, "подходов"], [entry.dur ? entry.dur + " мин" : "—", "в зале"], [String(recs.length), plural(recs.length, "рекорд", "рекорда", "рекордов")]];
  const tw = (BRD.r - BRD.x - 36) / 3;
  tiles.forEach((t, i) => {
    const x = BRD.x + i * (tw + 18); chalkBox(g, x, y, tw, 150);
    g.font = OS(600, 62); g.fillStyle = i === 2 && recs.length ? CHALK_REC : CHALK; g.fillText(t[0], x + 24, y + 80);
    g.font = CV(40); g.fillStyle = CHALK2; g.fillText(t[1], x + 24, y + 126);
  });
  // records or best sets
  y += 230;
  g.font = OS(600, 32); g.fillStyle = recs.length ? CHALK_REC : CHALK2;
  g.fillText(recs.length ? "НОВЫЕ РЕКОРДЫ" : "ЛУЧШИЕ ПОДХОДЫ", BRD.x, y); chalkRule(g, y + 22); y += 22;
  const list = recs.length ? recs.map(r => ({ n: r.n, v: fmtKg(r.w) + " × " + r.r, d: r.d.replace(" повт.", " пт").replace("новый 1ПМ", "1ПМ ↑") })) : st.best.map(b => ({ n: b.n, v: fmtKg(b.w) + " × " + b.r }));
  boardRows(g, list, y, BRD.b);
  return c;
}
function boardMonth(st, img) {
  const acc = CARD_ACC[styleOf() !== "std" ? styleOf() : S.accent || "green"] || CARD_ACC.green;
  const { c, g } = boardBase(img, acc);
  let y = BRD.y + 136;
  g.font = CV(52); g.fillStyle = CHALK2; g.fillText("итог месяца", BRD.x, y);
  y += 104; g.font = OS(700, 104); g.fillStyle = CHALK; g.fillText((MONTHS[st.m] + " " + st.y).toUpperCase(), BRD.x - 4, y);
  // 2×2 tiles
  y += 44;
  const tiles = [[String(st.n), plural(st.n, "тренировка", "тренировки", "тренировок")], [st.vol >= 1000 ? fmtKg(Math.round(st.vol / 100) / 10) + " т" : Math.round(st.vol) + " кг", "поднято"], [st.mins ? Math.round(st.mins / 6) / 10 + " ч" : "—", "в зале"], [String(st.prs), plural(st.prs, "рекорд", "рекорда", "рекордов")]];
  const tw = (BRD.r - BRD.x - 18) / 2;
  tiles.forEach((t, i) => {
    const x = BRD.x + (i % 2) * (tw + 18), yy = y + Math.floor(i / 2) * 146; chalkBox(g, x, yy, tw, 130);
    g.font = OS(600, 64); g.fillStyle = i === 3 && st.prs ? CHALK_REC : CHALK; g.fillText(t[0], x + 24, yy + 74);
    g.font = CV(38); g.fillStyle = CHALK2; g.fillText(t[1], x + 24, yy + 114);
  });
  // calendar of the month
  y += 146 * 2 + 40;
  g.font = OS(600, 30); g.fillStyle = CHALK2; g.fillText("ДНИ В ЗАЛЕ", BRD.x, y); y += 20;
  const nd = new Date(st.y, st.m + 1, 0).getDate(), off = (new Date(st.y, st.m, 1).getDay() + 6) % 7, cw = (BRD.r - BRD.x) / 7, rh = 50;
  g.textAlign = "center";
  for (let dd = 1; dd <= nd; dd++) {
    const k = off + dd - 1, cx = BRD.x + (k % 7) * cw + cw / 2, cy = y + 30 + Math.floor(k / 7) * rh, on = st.days.has(dd);
    g.save(); g.shadowBlur = 0; g.beginPath(); g.arc(cx, cy, 21, 0, 7);
    if (on) { g.fillStyle = acc; g.globalAlpha = 0.9; g.fill(); } else { g.strokeStyle = "rgba(238,233,220,.25)"; g.lineWidth = 2; g.stroke(); }
    g.restore();
    g.font = OS(600, 22); g.fillStyle = on ? "#11160F" : "rgba(238,233,220,.5)"; g.fillText(String(dd), cx, cy + 8);
  }
  g.textAlign = "left";
  y += 30 + Math.ceil((off + nd) / 7) * rh;
  // strength growth, then weight
  const list = st.gain.map(r => ({ n: r.n, v: "1ПМ " + fmtKg(Math.round(r.e)), d: "+" + fmtKg(Math.round(r.d)) + " кг", dc: acc }));
  if (st.wt && st.wt.a != null) list.push({ n: "Вес тела", v: fmtKg(Math.round(st.wt.a * 10) / 10) + " → " + fmtKg(Math.round(st.wt.b * 10) / 10), d: signed(Math.round((st.wt.b - st.wt.a) * 10) / 10) + " кг", dc: acc });
  if (list.length && y + 110 < BRD.b + 40) {
    g.font = OS(600, 30); g.fillStyle = CHALK2; g.fillText(st.gain.length ? "РОСТ СИЛЫ" : "ТЕЛО", BRD.x, y + 24); chalkRule(g, y + 44);
    boardRows(g, list, y + 44, BRD.b + 40);
  }
  return c;
}


// ---------- share a program: only workout and exercise names with set schemes, never weights or history ----------
const plEsc = homeEsc;
function plClose() { $("pl-sheet").hidden = true; }
$("pl-sheet").onclick = e => { if (e.target.id === "pl-sheet") plClose(); };
function plMyName() { try { const u = TG.app.initDataUnsafe.user; return u.first_name || u.username || ""; } catch (e) { return ""; } }
function plShare() {
  const nm = S.planName || ("Программа" + (plMyName() ? " от " + plMyName() : ""));
  $("pl-body").innerHTML = '<div class="sx-h">Поделиться программой</div>' +
    '<p class="hint" style="margin:0 0 12px">Уйдут только тренировки, упражнения и схемы подходов. Твои веса и история останутся у тебя.</p>' +
    '<label class="pl-lab">Название<input id="pl-name" maxlength="60" value="' + plEsc(nm) + '"></label>' +
    '<div class="pl-lab">Какие тренировки</div><div class="pl-ws">' +
    W.map((w, i) => '<label class="pl-w"><input type="checkbox" data-i="' + i + '" checked><span><b>' + plEsc(w.n) + '</b>' + exCount(w.e.length) + '</span></label>').join("") + '</div>' +
    '<p class="hint" id="pl-msg" style="margin:10px 0 0"></p>' +
    '<div class="sx-acts"><button class="btn" type="button" id="pl-x">Закрыть</button><button class="btn pri" type="button" id="pl-go">Создать ссылку</button></div>';
  $("pl-sheet").hidden = false;
  $("pl-x").onclick = plClose;
  $("pl-go").onclick = async () => {
    const pick = [...document.querySelectorAll("#pl-body .pl-w input:checked")].map(x => W[+x.dataset.i]).filter(Boolean);
    if (!pick.length) { $("pl-msg").textContent = "Отметь хотя бы одну тренировку."; return; }
    if (!frOn()) { $("pl-msg").textContent = "Делиться можно из Telegram: открой приложение через бота @IronGymLog_bot."; return; }
    const name = $("pl-name").value.trim() || nm;
    S.planName = name; save();
    $("pl-go").disabled = true; $("pl-msg").textContent = "Создаю ссылку…";
    try {
      const j = await frCall("/plan", { name, plan: pick.map(w => ({ n: w.n, m: w.m || "", e: w.e.map(x => [x[0], x[1]]) })) });
      plShared(j, name, pick.length);
    } catch (e) { $("pl-go").disabled = false; $("pl-msg").textContent = "Не получилось: " + (frErr(e) || "нет связи") + ". Попробуй ещё раз."; }
  };
}
function plShared(j, name, n) {
  const a = TG && TG.app;
  $("pl-body").innerHTML = '<div class="sx-h">Ссылка готова</div>' +
    '<p class="hint" style="margin:0 0 10px">«' + plEsc(name) + '» · ' + n + ' ' + plural(n, "тренировка", "тренировки", "тренировок") + '. Кто откроет ссылку, увидит программу и сможет добавить её себе.</p>' +
    '<div class="pl-link" id="pl-link">' + plEsc(j.link) + '</div>' +
    '<div class="sx-acts pl-acts">' +
    (a && a.switchInlineQuery ? '<button class="btn pri" type="button" id="pl-chat">Отправить в чат</button>' : '') +
    '<button class="btn" type="button" id="pl-copy">Скопировать</button></div>' +
    '<div class="sx-acts"><button class="btn" type="button" id="pl-x">Готово</button></div>';
  $("pl-x").onclick = plClose;
  if ($("pl-chat")) $("pl-chat").onclick = () => { try { a.switchInlineQuery("p_" + j.code, ["users", "groups", "channels"]); } catch (e) {} };
  $("pl-copy").onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(j.link); ok = true; } catch (e) {}
    if (!ok) { const r = document.createRange(); r.selectNodeContents($("pl-link")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { ok = document.execCommand("copy"); } catch (e) {} }
    $("pl-copy").textContent = ok ? "Скопировано ✓" : "Выдели и скопируй";
  };
}
async function plOpen(code) {
  $("pl-body").innerHTML = '<div class="sx-h">Программа</div><p class="hint">Загружаю…</p>';
  $("pl-sheet").hidden = false;
  let d;
  try { d = await frCall("/plan/get", { code }); }
  catch (e) { $("pl-body").innerHTML = '<div class="sx-h">Программа не найдена</div><p class="hint">Ссылка устарела или в ней ошибка. Попроси прислать её ещё раз.</p><div class="sx-acts"><button class="btn" type="button" id="pl-x">Закрыть</button></div>'; $("pl-x").onclick = plClose; return; }
  const ws = d.plan || [], nEx = ws.reduce((a, w) => a + w.e.length, 0);
  $("pl-body").innerHTML = '<div class="sx-h">' + plEsc(d.name) + '</div>' +
    '<p class="hint" style="margin:0 0 10px">' + (d.author ? "от " + plEsc(d.author) + " · " : "") + ws.length + ' ' + plural(ws.length, "тренировка", "тренировки", "тренировок") + ' · ' + exCount(nEx) + (d.takes ? ' · взяли ' + d.takes + ' ' + plural(d.takes, "человек", "человека", "человек") : '') + '</p>' +
    ws.map(w => '<details class="pl-pv"><summary><b>' + plEsc(w.n) + '</b><span>' + (w.m ? plEsc(w.m) + " · " : "") + exCount(w.e.length) + '</span><div class="g-tags">' + groupsOf(w).map(g => '<i>' + g + '</i>').join("") + '</div></summary>' +
      '<ol>' + w.e.map(x => '<li>' + plEsc(x[0]) + (x[1] ? ' <em>' + plEsc(x[1]) + '</em>' : '') + '</li>').join("") + '</ol></details>').join("") +
    (d.mine ? '<p class="hint" style="margin:10px 0 0">Это твоя программа — так её увидят друзья.</p>' : '<p class="hint" style="margin:10px 0 0">Веса у каждого свои: приложение подскажет стартовые и дальше поведёт прогрессию.</p>') +
    '<p class="hint" id="pl-msg" style="margin:6px 0 0"></p>' +
    '<div class="sx-acts pl-acts"><button class="btn" type="button" id="pl-add">Добавить к моему плану</button><button class="btn pri" type="button" id="pl-rep">Заменить мой план</button></div>' +
    '<div class="sx-acts"><button class="btn" type="button" id="pl-x">Закрыть</button></div>';
  $("pl-x").onclick = plClose;
  const safe = v => String(v == null ? "" : v).replace(/[<>"'`&\\]/g, "").slice(0, 80);
  const fresh = () => ws.map((w, i) => ({ id: "w" + Date.now().toString(36) + i, n: safe(w.n) || "Тренировка", m: safe(w.m), e: w.e.map(x => [safe(x[0]), safe(x[1]) || "3×10"]).filter(x => x[0]) })).filter(w => w.e.length);
  const done = (txt) => { if (!d.mine) frCall("/plan/take", { code: d.code }).catch(() => {}); save(); renderWorkouts(); renderHome(); $("pl-body").innerHTML = '<div class="sx-h">Готово ✓</div><p class="hint">' + txt + '</p><div class="sx-acts"><button class="btn pri" type="button" id="pl-x">К программам</button></div>'; $("pl-x").onclick = () => { plClose(); showView("workouts"); }; buzz("set"); };
  $("pl-add").onclick = () => { ensurePlan(); const add = fresh(); W.push(...add); done("Добавил " + add.length + " " + plural(add.length, "тренировку", "тренировки", "тренировок") + " в конец твоего плана."); };
  $("pl-rep").onclick = async () => {
    if (!(await uiAsk("Заменить твой план программой «" + d.name + "»? Прежний план можно будет вернуть в течение 30 дней. История тренировок не пострадает.", "Заменить"))) return;
    S.planPrev = { t: Date.now(), plan: S.plan ? JSON.parse(JSON.stringify(S.plan)) : null };
    S.plan = fresh(); W = S.plan;
    done("Теперь твой план — «" + d.name + "». Прежний можно вернуть в «Программах».");
  };
}
async function plUndo() {
  if (!S.planPrev || !(await uiAsk("Вернуть план, который был до замены?", "Вернуть"))) return;
  S.plan = S.planPrev.plan; W = S.plan || DEF; delete S.planPrev;
  save(); renderWorkouts(); renderHome();
}
// ---------- Month summary: a 1080×1920 picture for the team chat and stories ----------
const MONTHS_P = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
function monthStats(y, m) {
  const from = new Date(y, m, 1).getTime(), to = new Date(y, m + 1, 1).getTime();
  const hs = S.h.filter(h => { const t = new Date(h.t).getTime(); return t >= from && t < to; });
  let vol = 0, sets = 0, mins = 0, prs = 0;
  const days = new Set();
  hs.forEach(h => { days.add(new Date(h.t).getDate()); mins += +h.dur || 0; prs += prOf(h); h.e.forEach(x => x[1].forEach(t => { if (t[2]) { sets++; vol += setVol(x[0], t[0], t[1], h.t); } })); });
  const ss = strengthSeries(), gain = [];
  Object.keys(ss).forEach(n => {
    const before = ss[n].filter(p => p.d.getTime() < from), inM = ss[n].filter(p => p.d.getTime() >= from && p.d.getTime() < to);
    if (!before.length || !inM.length) return;
    const b0 = Math.max(...before.map(p => p.e)), b1 = Math.max(...inM.map(p => p.e));
    if (b1 - b0 >= 1) gain.push({ n, d: b1 - b0, e: b1 });
  });
  gain.sort((a, b) => b.d - a.d);
  let wt = null;
  try { const ser = wtSeries().filter(p => p.date.getTime() >= from && p.date.getTime() < to); if (ser.length >= 2) wt = { a: ser[0].tr, b: ser[ser.length - 1].tr }; else if (ser.length) wt = { b: ser[0].kg }; } catch (e) {}
  return { y, m, n: hs.length, vol, sets, mins, prs, days, gain: gain.slice(0, 3), wt };
}
function monthDraw(st) {
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), acc = CARD_ACC[styleOf() !== "std" ? styleOf() : S.accent || "green"] || CARD_ACC.green;
  const F = (w, px) => w + " " + px + "px " + CARD_FONT;
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0E1411"); bg.addColorStop(1, "#060807");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.85, 240, 0, W * 0.85, 240, 900); glow.addColorStop(0, acc + "55"); glow.addColorStop(1, acc + "00");
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  hexLogo(g, 110, 170, 56, acc);
  g.textBaseline = "middle"; g.font = F(900, 54); g.fillStyle = "#fff"; g.fillText("HASH", 186, 170);
  g.fillStyle = acc; g.fillText("MARK", 186 + g.measureText("HASH").width, 170);
  g.textBaseline = "alphabetic";
  g.font = F(600, 40); g.fillStyle = "#9CA3AF"; g.fillText("Итог месяца", 80, 350);
  g.font = F(900, 120); g.fillStyle = "#fff"; g.fillText(MONTHS[st.m] + " " + st.y, 76, 470);
  // tiles
  const tiles = [[String(st.n), plural(st.n, "тренировка", "тренировки", "тренировок")], [st.vol >= 1000 ? fmtKg(Math.round(st.vol / 100) / 10) + " т" : Math.round(st.vol) + " кг", "поднято"], [st.mins ? Math.round(st.mins / 6) / 10 + " ч" : "—", "в зале"], [String(st.prs), plural(st.prs, "рекорд", "рекорда", "рекордов")]];
  const tw = (W - 160 - 24) / 2;
  tiles.forEach((t, i) => {
    const x = 80 + (i % 2) * (tw + 24), y = 530 + Math.floor(i / 2) * 204;
    g.fillStyle = "rgba(255,255,255,0.06)"; rr(g, x, y, tw, 184, 32); g.fill();
    g.font = F(900, 80); g.fillStyle = i === 3 && st.prs ? "#FBBF24" : "#fff"; g.fillText(t[0], x + 36, y + 102);
    g.font = F(600, 34); g.fillStyle = "#9CA3AF"; g.fillText(t[1], x + 36, y + 152);
  });
  // calendar of the month: a dot for every day, filled on gym days
  let y = 1000;
  g.font = F(800, 36); g.fillStyle = "#9CA3AF"; g.fillText("ДНИ В ЗАЛЕ", 80, y); y += 36;
  const nd = new Date(st.y, st.m + 1, 0).getDate(), off = (new Date(st.y, st.m, 1).getDay() + 6) % 7, cw = (W - 160) / 7;
  for (let d = 1; d <= nd; d++) {
    const k = off + d - 1, cx = 80 + (k % 7) * cw + cw / 2, cy = y + 36 + Math.floor(k / 7) * 64;
    g.fillStyle = st.days.has(d) ? acc : "rgba(255,255,255,0.08)"; g.beginPath(); g.arc(cx, cy, 26, 0, 7); g.fill();
    g.font = F(700, 24); g.textAlign = "center"; g.fillStyle = st.days.has(d) ? "#0B1A10" : "#6B7280"; g.fillText(String(d), cx, cy + 8); g.textAlign = "left";
  }
  y += 36 + Math.ceil((off + nd) / 7) * 64 + 20;
  // strength growth or weight
  if (st.gain.length) {
    g.font = F(800, 36); g.fillStyle = "#9CA3AF"; g.fillText("РОСТ СИЛЫ · 1ПМ", 80, y); y += 24;
    st.gain.forEach(r => {
      if (y + 104 > H - 200) return;
      g.fillStyle = "rgba(255,255,255,0.06)"; rr(g, 80, y, W - 160, 104, 26); g.fill();
      const v = "+" + fmtKg(Math.round(r.d)) + " кг";
      g.font = F(800, 42); const vw = g.measureText(v).width;
      g.font = F(700, 38); g.fillStyle = "#fff"; let nm = r.n;
      while (g.measureText(nm + "…").width > W - 232 - vw - 30 && nm.length > 4) nm = nm.slice(0, -1);
      if (nm !== r.n) nm = nm.trim() + "…";
      g.fillText(nm, 116, y + 66);
      g.textAlign = "right"; g.font = F(800, 42); g.fillStyle = acc; g.fillText(v, W - 116, y + 66); g.textAlign = "left";
      y += 120;
    });
  }
  if (st.wt && st.wt.a != null && y + 60 < H - 200) {
    const d = st.wt.b - st.wt.a;
    g.font = F(700, 40); g.fillStyle = "#fff";
    g.fillText("Вес: " + fmtKg(Math.round(st.wt.a * 10) / 10) + " → " + fmtKg(Math.round(st.wt.b * 10) / 10) + " кг", 80, y + 50);
    g.textAlign = "right"; g.fillStyle = acc; g.fillText(signed(Math.round(d * 10) / 10) + " кг", W - 80, y + 50); g.textAlign = "left";
  }
  g.fillStyle = "#9CA3AF"; g.font = F(600, 36); g.textAlign = "center";
g.fillText("Записываю тренировки в Hashmark", W / 2, H - 120);
  g.fillStyle = acc; g.font = F(800, 40); g.fillText("t.me/IronGymLog_bot", W / 2, H - 64);
  g.textAlign = "left";
  return c;
}
const MO = { y: 0, m: 0, blob: null, url: null, key: "" };
function moMonths() {
  const now = new Date(), first = S.h.length ? new Date(Math.min(...S.h.map(h => new Date(h.t).getTime()).filter(isFinite))) : now, out = [];
  for (let d = new Date(now.getFullYear(), now.getMonth(), 1); d >= new Date(first.getFullYear(), first.getMonth(), 1); d.setMonth(d.getMonth() - 1)) out.push([d.getFullYear(), d.getMonth()]);
  return out;
}
async function moOpen(y, m) {
  const ms = moMonths();
  if (y === undefined) { const n = new Date(); [y, m] = n.getDate() <= 7 && ms.length > 1 ? ms[1] : ms[0]; }
  MO.y = y; MO.m = m; MO.blob = null; MO.url = null; const key = MO.key = y + "-" + m;
  const i = ms.findIndex(x => x[0] === y && x[1] === m), st = monthStats(y, m);
  const bgi = await boardAssets(); if (MO.key !== key) return;
  const c = bgi ? boardMonth(st, bgi) : monthDraw(st), a = TG && TG.app;
  $("mo-body").innerHTML = '<div class="mo-nav"><button type="button" id="mo-prev" aria-label="Прошлый месяц"' + (i >= ms.length - 1 ? " disabled" : "") + '>‹</button><div class="sx-h" style="margin:0">' + MONTHS[m] + ' ' + y + '</div><button type="button" id="mo-next" aria-label="Следующий месяц"' + (i <= 0 ? " disabled" : "") + '>›</button></div>' +
    '<img class="mo-pv" alt="Итог месяца: картинка" src="' + c.toDataURL("image/jpeg", 0.72) + '">' +
    '<p class="hint" id="mo-msg" style="margin:8px 0 0">' + (st.n ? "В " + MONTHS_P[m] + " — " + st.n + " " + plural(st.n, "тренировка", "тренировки", "тренировок") + "." : "В этом месяце тренировок ещё нет.") + '</p>' +
    '<div class="sx-acts"><button class="btn" id="mo-x" type="button">Закрыть</button><button class="btn" id="mo-save" type="button">Сохранить</button>' +
    '<button class="btn" id="mo-send" type="button" hidden>В чат</button><button class="btn pri" id="mo-story" type="button" hidden>Сторис</button></div>';
  $("mo-sheet").hidden = false;
  $("mo-x").onclick = () => { $("mo-sheet").hidden = true; };
  $("mo-prev").onclick = () => { const p = ms[i + 1]; if (p) moOpen(p[0], p[1]); };
  $("mo-next").onclick = () => { const p = ms[i - 1]; if (p) moOpen(p[0], p[1]); };
  MO.blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.88));
  $("mo-save").onclick = async () => {
    const f = new File([MO.blob], "hashmark-" + y + "-" + String(m + 1).padStart(2, "0") + ".jpg", { type: "image/jpeg" });
    try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { return; }
    if (a && a.downloadFile && MO.url) { try { a.downloadFile({ url: MO.url, file_name: f.name }); return; } catch (e) {} }
    const l = document.createElement("a"); l.href = URL.createObjectURL(f); l.download = f.name; l.click();
  };
  if (!st.n || !(typeof frOn === "function" && frOn())) return;
  try {
    const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(MO.blob); });
    const j = await frCall("/card", { jpg: b64, t: new Date(y, m, 1, 12).getTime(), n: "Итог: " + MONTHS[m] + " " + y, vol: Math.round(st.vol), recs: st.prs, dur: Math.round(st.mins) });
    if (MO.key !== key) return;
    MO.url = j.url;
    if (a && a.switchInlineQuery) { $("mo-send").hidden = false; $("mo-send").onclick = () => { try { a.switchInlineQuery("", ["users", "groups", "channels"]); } catch (e) {} }; }
    if (a && a.shareToStory && a.isVersionAtLeast && a.isVersionAtLeast("7.8")) { $("mo-story").hidden = false; $("mo-story").onclick = () => { try { a.shareToStory(MO.url, { text: "Мой " + MONTHS[m].toLowerCase() + " в Hashmark 💪", widget_link: { url: BOT_LINK, name: "Hashmark" } }); } catch (e) { $("mo-msg").textContent = "Не получилось открыть сторис: обнови Telegram."; } }; }
  } catch (e) {}
}
$("mo-open").onclick = () => moOpen();
$("mo-sheet").onclick = e => { if (e.target.id === "mo-sheet") $("mo-sheet").hidden = true; };
