CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  host INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS session_members (
  sid INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  joined INTEGER NOT NULL,
  state TEXT,
  updated INTEGER,
  done INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (sid, user_id)
);
CREATE INDEX IF NOT EXISTS session_members_user ON session_members(user_id);
