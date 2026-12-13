-- «Поделиться программой»: снимок тренировок автора (без весов и истории) под коротким кодом
CREATE TABLE IF NOT EXISTS shared_plans (
  code TEXT PRIMARY KEY,
  owner INTEGER NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  sig TEXT NOT NULL,
  created INTEGER NOT NULL,
  takes INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS shared_plans_owner ON shared_plans(owner, sig);
