CREATE TABLE players (
  person TEXT PRIMARY KEY,
  screen TEXT NOT NULL DEFAULT '',
  nameless INTEGER NOT NULL DEFAULT 0,
  learned INTEGER NOT NULL DEFAULT 0,
  patterns INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE games (
  person TEXT NOT NULL,
  kind TEXT NOT NULL,
  puzzle TEXT NOT NULL,
  pours TEXT NOT NULL,
  hinted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (person, kind)
);
CREATE TABLE solved (
  person TEXT NOT NULL,
  puzzle INTEGER NOT NULL,
  pours INTEGER NOT NULL,
  lights INTEGER NOT NULL,
  PRIMARY KEY (person, puzzle)
);
CREATE TABLE days (
  person TEXT NOT NULL,
  day TEXT NOT NULL,
  pours INTEGER NOT NULL,
  fewest INTEGER NOT NULL,
  points INTEGER NOT NULL,
  colour TEXT NOT NULL,
  PRIMARY KEY (person, day)
);
CREATE INDEX days_day ON days (day, pours);
