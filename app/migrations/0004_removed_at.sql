-- Pre-launch item 5 (1 Dec 2026): the retention purge needs to know WHEN something was removed.
--
-- A gardener's "remove" only ever flipped `status` to 'removed'; nothing recorded the moment, so nothing
-- could ever say "this has been gone for six months, delete it for good". These columns hold that moment
-- (Unix seconds, UTC). They are set by the Worker whenever a row becomes 'removed' and cleared if it comes
-- back (an edit that is declined stays declined, so it is never cleared). NULL on a removed row means
-- "removed before this column existed"; the backfill below stamps those with the migration time, so the
-- clock starts now rather than never.
--
-- What the daily purge then deletes, and after how long, is in src/worker/retention.ts (RETENTION). The
-- privacy page must say the same numbers.
ALTER TABLE corners      ADD COLUMN removed_at INTEGER;
ALTER TABLE corner_edits ADD COLUMN removed_at INTEGER;
ALTER TABLE notes        ADD COLUMN removed_at INTEGER;
ALTER TABLE images       ADD COLUMN removed_at INTEGER;

UPDATE corners      SET removed_at = strftime('%s', 'now') WHERE status = 'removed' AND removed_at IS NULL;
UPDATE corner_edits SET removed_at = strftime('%s', 'now') WHERE status = 'removed' AND removed_at IS NULL;
UPDATE notes        SET removed_at = strftime('%s', 'now') WHERE status = 'removed' AND removed_at IS NULL;
UPDATE images       SET removed_at = strftime('%s', 'now') WHERE status = 'removed' AND removed_at IS NULL;

CREATE INDEX corners_removed      ON corners (status, removed_at);
CREATE INDEX corner_edits_removed ON corner_edits (status, removed_at);
CREATE INDEX notes_removed        ON notes (status, removed_at);
CREATE INDEX images_removed       ON images (status, removed_at);
CREATE INDEX reports_closed       ON reports (status, closed_at);
