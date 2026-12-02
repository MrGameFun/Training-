CREATE TABLE IF NOT EXISTS season_results (
  season TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  pts INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  PRIMARY KEY (season, user_id)
);
