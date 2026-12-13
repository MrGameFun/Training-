// Быстрая проверка приложения без браузера: синтаксис всех скриптов в порядке загрузки,
// повторные объявления между файлами, файлы из кеша service worker и ссылки на картинки/шрифты.
import { readFileSync, existsSync } from "node:fs";
const html = readFileSync("index.html", "utf8");
const errs = [];
// скрипты в том порядке, как их грузит страница: встроенный и внешние <script src>
const parts = [];
const re = /<script(\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g;
let m;
while ((m = re.exec(html))) {
  if (m[2]) { if (/^https?:/.test(m[2])) continue; if (!existsSync(m[2])) errs.push("нет файла скрипта " + m[2]); else parts.push([m[2], readFileSync(m[2], "utf8")]); }
  else if (m[3].trim()) parts.push(["index.html <script>", m[3]]);
}
for (const [name, code] of parts) { try { new Function(code); } catch (e) { errs.push(name + ": " + e.message); } }
// все классические скрипты делят одну глобальную область: склейка ловит повторные const/let
try { new Function(parts.map(p => p[1]).join("\n;\n")); } catch (e) { errs.push("склейка скриптов: " + e.message); }
// кеш service worker
const sw = readFileSync("sw.js", "utf8"), F = JSON.parse(/F=(\[[^\]]*\])/.exec(sw)[1]);
F.filter(f => f !== "./").forEach(f => { if (!existsSync(f)) errs.push("sw.js кеширует несуществующий " + f); });
parts.filter(p => p[0] !== "index.html <script>").forEach(p => { if (!F.includes(p[0])) errs.push(p[0] + " не в кеше sw.js — без сети не загрузится"); });
// локальные картинки и шрифты, на которые ссылается код
const all = html + parts.map(p => p[1]).join("\n");
new Set([...all.matchAll(/["'(]((?:img|fonts|brand)\/[\w.\-]+\.(?:png|jpe?g|webp|svg|woff2))/g)].map(x => x[1])).forEach(f => { if (!existsSync(f)) errs.push("нет файла " + f); });
if (errs.length) { console.error("ОШИБКИ:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("OK: " + parts.length + " скрипта, " + F.length + " файлов в кеше, ссылки на файлы целы");
