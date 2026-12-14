# Резервные копии базы Hashmark

## Что сохраняется
Серверная база (Cloudflare D1 `ironlog`): пользователи, команды, тренировки для таблицы,
очки, рекорды, цели, копии данных приложения.

## Два уровня защиты
1. **Time Travel в Cloudflare** — откат базы на любую минуту за последние 7 дней (бесплатный план).
2. **Ночная копия на GitHub** — `.github/workflows/backup-db.yml`, каждую ночь в 03:17 по Павлодару.
   Хранится 30 дней во вкладке *Actions → Nightly database backup → Artifacts*.
   Репозиторий публичный, поэтому файл зашифрован ключом `BACKUP_KEY` (секрет в GitHub).
   **Ключ храните отдельно (менеджер паролей). Без него копию не открыть.**

## Как восстановить

### Откат за последние 7 дней (быстро)
```
cd server
npx wrangler d1 time-travel info ironlog
npx wrangler d1 time-travel restore ironlog --timestamp=2026-12-12T20:00:00Z
```

### Из ночной копии
1. Скачать артефакт нужного дня из GitHub Actions, распаковать zip.
2. Расшифровать:
   ```
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in ironlog-ГГГГ-ММ-ДД.sql.gz.enc -pass pass:'КЛЮЧ' | gunzip > ironlog.sql
   ```
3. Проверить на копии: `npx wrangler d1 create ironlog-restore` и
   `npx wrangler d1 execute ironlog-restore --remote --file ironlog.sql`.
4. Только после проверки переключать Worker на восстановленную базу (database_id в `server/wrangler.toml`).
