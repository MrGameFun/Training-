-- «Кто сейчас в зале»: когда человек последний раз отметился в тренировке и какой
ALTER TABLE users ADD COLUMN live_t INTEGER;
ALTER TABLE users ADD COLUMN live_n TEXT;
