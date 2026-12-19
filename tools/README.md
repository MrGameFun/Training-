# Проверки Hashmark

Один раз:

```
cd tools
npm install
npx playwright install chromium
```

Дальше вся проверка одной командой (из папки `tools`):

```
npm test
```

- `npm run check` — быстрая проверка без браузера: синтаксис скриптов, кеш service worker, ссылки на картинки и шрифты.
- `npm run calc` — формулы в настоящем браузере: тоннаж, рекорды, прогрессия, блины, слияние истории, восстановление копии.

Если Chrome уже установлен и скачивать браузер не хочется, укажи путь к нему:

```
CHROME_PATH=/usr/bin/google-chrome npm test
```

Те же проверки запускаются на GitHub при каждом изменении приложения (`.github/workflows/check-app.yml`).
