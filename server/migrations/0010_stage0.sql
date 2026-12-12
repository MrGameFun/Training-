-- Этап 0: аналитика (кто открывал приложение по дням), отзывы из приложения, заготовка под Premium
CREATE TABLE IF NOT EXISTS visits (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS visits_day ON visits(day);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  t INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_user ON feedback(user_id, t);
-- до какого момента (мс) действует Premium; NULL — бесплатная версия
ALTER TABLE users ADD COLUMN premium_until INTEGER;
