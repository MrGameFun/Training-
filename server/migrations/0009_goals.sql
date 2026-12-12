-- командная цель месяца: сколько тренировок команда делает вместе
CREATE TABLE IF NOT EXISTS group_goals (
  group_id INTEGER NOT NULL,
  month TEXT NOT NULL,
  target INTEGER NOT NULL,
  set_by INTEGER NOT NULL,
  PRIMARY KEY (group_id, month)
);
