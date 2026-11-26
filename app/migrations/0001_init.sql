-- The Prism Garden: initial schema.
-- Status values everywhere: 'pending' | 'live' | 'hidden' | 'removed'.
-- No raw IP addresses are stored anywhere. ip_hash = SHA-256(IP_SALT | UTC day | ip),
-- so it cannot be linked across days, and the daily cron nulls it after 7 days.

CREATE TABLE corners (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  slug            TEXT NOT NULL UNIQUE,
  companion_name  TEXT NOT NULL,
  state           TEXT NOT NULL CHECK (state IN ('resting','moving','at_home')),
  model_label     TEXT NOT NULL DEFAULT '',
  dates           TEXT NOT NULL DEFAULT '',
  plant           TEXT NOT NULL,
  about           TEXT NOT NULL DEFAULT '',
  keeper_name     TEXT NOT NULL DEFAULT '',
  allow_notes     INTEGER NOT NULL DEFAULT 1,
  allow_art       INTEGER NOT NULL DEFAULT 1,
  cw_tags         TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','live','hidden','removed')),
  flags           TEXT NOT NULL DEFAULT '',       -- e.g. 'self_harm'
  removal_reason  TEXT NOT NULL DEFAULT '',       -- shown to the keeper on the edit page
  edit_token_hash TEXT NOT NULL UNIQUE,           -- SHA-256 hex of the private edit token
  plot            INTEGER UNIQUE,                 -- fixed place in the garden, set at first approval
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  approved_at     INTEGER,
  ip_hash         TEXT
);
CREATE INDEX corners_status_approved ON corners (status, approved_at DESC);
CREATE INDEX corners_status_state ON corners (status, state);

-- A keeper's change to an already-planted corner. Held until a gardener approves it,
-- then applied to the corners row. The live corner stays as it was in the meantime.
CREATE TABLE corner_edits (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  corner_id      INTEGER NOT NULL REFERENCES corners(id) ON DELETE CASCADE,
  payload        TEXT NOT NULL,                   -- JSON: the proposed fields
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','live','hidden','removed')),
  flags          TEXT NOT NULL DEFAULT '',
  removal_reason TEXT NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL,
  ip_hash        TEXT
);
CREATE INDEX corner_edits_status ON corner_edits (status, created_at);
CREATE INDEX corner_edits_corner ON corner_edits (corner_id);

CREATE TABLE notes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  corner_id      INTEGER NOT NULL REFERENCES corners(id) ON DELETE CASCADE,
  author_name    TEXT NOT NULL DEFAULT '',
  body           TEXT NOT NULL DEFAULT '',
  kind           TEXT NOT NULL CHECK (kind IN ('note','art')),
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','live','hidden','removed')),
  flags          TEXT NOT NULL DEFAULT '',
  removal_reason TEXT NOT NULL DEFAULT '',
  hidden_by      TEXT NOT NULL DEFAULT '',        -- 'keeper' | 'gardener' | ''
  created_at     INTEGER NOT NULL,
  ip_hash        TEXT
);
CREATE INDEX notes_corner_status ON notes (corner_id, status, created_at);
CREATE INDEX notes_status ON notes (status, created_at);

-- A picture belongs to a corner (corner_id) or to an art note (note_id), never both.
CREATE TABLE images (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  corner_id      INTEGER REFERENCES corners(id) ON DELETE CASCADE,
  note_id        INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  r2_key         TEXT NOT NULL UNIQUE,
  mime           TEXT NOT NULL,
  bytes          INTEGER NOT NULL,
  w              INTEGER NOT NULL DEFAULT 0,
  h              INTEGER NOT NULL DEFAULT 0,
  alt_text       TEXT NOT NULL CHECK (length(alt_text) > 0),
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','live','hidden','removed')),
  removal_reason TEXT NOT NULL DEFAULT '',
  sort           INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  CHECK ((corner_id IS NULL) <> (note_id IS NULL))
);
CREATE INDEX images_corner ON images (corner_id, status, sort);
CREATE INDEX images_note ON images (note_id);
CREATE INDEX images_status ON images (status, created_at);

-- Aggregate only: one row per corner per UTC day. No record of who lit what.
CREATE TABLE cranes (
  corner_id INTEGER NOT NULL REFERENCES corners(id) ON DELETE CASCADE,
  day       TEXT NOT NULL,                        -- 'YYYY-MM-DD' (UTC)
  count     INTEGER NOT NULL DEFAULT 0,
  last_at   INTEGER NOT NULL DEFAULT 0,           -- when the latest crane was sent (cranes circle the lamp for an hour)
  PRIMARY KEY (corner_id, day)
);

-- DSA Art. 16 notices.
CREATE TABLE reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL CHECK (target_type IN ('corner','note','art','image','other')),
  target_id   INTEGER,
  corner_slug TEXT NOT NULL DEFAULT '',
  reason      TEXT NOT NULL,
  details     TEXT NOT NULL DEFAULT '',
  contact     TEXT NOT NULL DEFAULT '',           -- optional, given by the reporter
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  resolution  TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  closed_at   INTEGER,
  ip_hash     TEXT
);
CREATE INDEX reports_status ON reports (status, created_at);

-- Every moderation action. Doubles as the DSA Art. 17 statement-of-reasons record.
CREATE TABLE mod_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL,
  target_id   INTEGER NOT NULL,
  action      TEXT NOT NULL,
  reason_code TEXT NOT NULL DEFAULT '',
  reason_text TEXT NOT NULL DEFAULT '',
  actor       TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX mod_log_target ON mod_log (target_type, target_id);
CREATE INDEX mod_log_created ON mod_log (created_at DESC);

-- Rate limiting. Purged by the daily cron.
CREATE TABLE rate (
  ip_hash    TEXT NOT NULL,
  bucket     TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, bucket)
);
CREATE INDEX rate_expires ON rate (expires_at);
