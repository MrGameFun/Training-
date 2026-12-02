CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  t INTEGER NOT NULL,
  n TEXT,
  vol INTEGER,
  recs INTEGER,
  dur INTEGER,
  data BLOB NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cards_user ON cards(user_id, created);
