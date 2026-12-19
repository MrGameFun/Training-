-- Прокачка из приложения: уровень и всего XP (считаются на телефоне, сервер только показывает друзьям и в боте)
ALTER TABLE users ADD COLUMN lvl INTEGER;
ALTER TABLE users ADD COLUMN xp INTEGER;
