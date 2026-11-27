-- Pre-launch item 3 (27 Nov 2026): a legal hold that survives the keeper.
--
-- A keeper may delete their corner, or a picture, at any time, and that really deletes it: rows and R2 objects.
-- But when something has to be preserved (suspected CSAM, a police request under DSA Art. 18, a dispute), a
-- gardener must be able to freeze it first, and the keeper's delete must then take it out of the garden
-- WITHOUT destroying the evidence.
--
-- So a hold copies what it protects out of the live tables: `snapshot` is the rows as JSON at the moment of the
-- hold (never the edit-token hash), and `hold_keys` lists the R2 objects that must not be deleted while the
-- hold is active. There are deliberately NO foreign keys to corners/notes/images: the hold has to outlive them.
-- Nothing here is ever served to the public, and there is no route that shows a held picture to anyone.
-- The daily purge never touches these tables; only an explicit release (with a reason) ends a hold.
CREATE TABLE holds (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type    TEXT NOT NULL CHECK (target_type IN ('corner','note','image')),
  target_id      INTEGER NOT NULL,
  snapshot       TEXT NOT NULL,
  reason         TEXT NOT NULL CHECK (length(reason) > 0),
  actor          TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  released_at    INTEGER,
  release_reason TEXT NOT NULL DEFAULT '',
  released_by    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX holds_target ON holds (target_type, target_id);
CREATE INDEX holds_active ON holds (released_at, created_at);

CREATE TABLE hold_keys (
  hold_id INTEGER NOT NULL REFERENCES holds(id) ON DELETE CASCADE,
  r2_key  TEXT NOT NULL,
  PRIMARY KEY (hold_id, r2_key)
);
CREATE INDEX hold_keys_key ON hold_keys (r2_key);
