-- Дуэль на неделю: участник вызывает друга из своей команды; итог считает сервер, бот объявляет победителя
CREATE TABLE IF NOT EXISTS duels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL,
  a INTEGER NOT NULL,
  b INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ex TEXT,
  status TEXT NOT NULL,
  created INTEGER NOT NULL,
  t0 INTEGER,
  t1 INTEGER,
  winner INTEGER,
  sa REAL,
  sb REAL
);
CREATE INDEX IF NOT EXISTS duels_a ON duels(a, status);
CREATE INDEX IF NOT EXISTS duels_b ON duels(b, status);
CREATE INDEX IF NOT EXISTS duels_status ON duels(status, t1);
-- лучший подход каждого упражнения в тренировке: для дуэли на упражнение (прирост к своему лучшему)
CREATE TABLE IF NOT EXISTS tops (
  user_id INTEGER NOT NULL,
  t INTEGER NOT NULL,
  ex TEXT NOT NULL,
  w REAL NOT NULL,
  r INTEGER NOT NULL,
  e REAL NOT NULL,
  PRIMARY KEY (user_id, t, ex)
);
CREATE INDEX IF NOT EXISTS tops_ex ON tops(user_id, ex, t);
-- командный босс: сколько подходов на эту неделю у человека по плану (считает приложение) и с какой недели число
ALTER TABLE users ADD COLUMN boss_n INTEGER;
ALTER TABLE users ADD COLUMN boss_wk INTEGER;
