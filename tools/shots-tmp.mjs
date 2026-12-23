// Временный скрипт: скрины экрана тренировки для проверки ветки next-card-time. Не для main.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";
const ROOT = process.cwd(), TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const srv = createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const url = "http://127.0.0.1:" + srv.address().port + "/";
await mkdir("shots", { recursive: true });
const b = await chromium.launch();
for (const style of ["board", "board-n"]) {
  const pg = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: "Asia/Almaty" });
  const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.addInitScript(s => localStorage.setItem("trk2", s), JSON.stringify({ onb: 1, libV: 3, s: {}, alt: {}, style, h: [] }));
  await pg.goto(url); await pg.waitForTimeout(1200);
  const info = await pg.evaluate(() => {
    const w = W.find(x => x.e.length >= 5) || W[0];
    startWorkout(w.id); curEx = 2;
    const p = P(w.e[2][1]);
    for (let j = 0; j < Math.min(2, p.n); j++) S.s[w.id + ":2:" + j] = { w: "60", r: String(p.lo || 8), d: true };
    S.ws = S.ws || {}; S.ws[w.id] = Date.now() - (32 * 60 + 14) * 1000;
    renderActive();
    return [w.n, w.e.map(x => x[0]).join(" | "), document.getElementById("active-progress").textContent, document.getElementById("active-time").textContent, document.getElementById("nx-name").textContent, document.getElementById("nx-rx").textContent];
  });
  await pg.waitForTimeout(1500);
  console.log(style, JSON.stringify(info), errs);
  await pg.screenshot({ path: "shots/" + style + "-full.png", fullPage: true });
  await pg.screenshot({ path: "shots/" + style + "-top.png" });
  await pg.evaluate(() => { const w = wk(); curEx = w.e.length - 1; renderActive(); });
  await pg.screenshot({ path: "shots/" + style + "-last.png", fullPage: true });
  await pg.close();
}
await b.close(); srv.close();
