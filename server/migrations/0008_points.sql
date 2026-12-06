-- очки за тренировку считает приложение (регулярность + прогресс); NULL — старая версия приложения
ALTER TABLE workouts ADD COLUMN pts INTEGER;
