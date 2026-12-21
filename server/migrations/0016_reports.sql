-- Личные сводки от бота: недельная (пн) и месячная (1-го). 1 — присылать, 0 — выключено командой /report
ALTER TABLE users ADD COLUMN reports INTEGER DEFAULT 1;
