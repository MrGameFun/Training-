-- Напоминание тем, кто пропал: last workout t, по которому уже напомнили (-1 — напомнили «ни одной тренировки»)
ALTER TABLE users ADD COLUMN lapse_at INTEGER;
