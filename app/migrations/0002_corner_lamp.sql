-- Round 4 (25 Nov 2026): keepers choose their lamp.
--
-- NULL means "the keeper chose none": the garden then gives the corner the lamp that follows from its plot
-- number (lampOf in src/shared/layout.ts), exactly as before this column existed. So every corner planted
-- before this migration keeps the lamp it has always had.
--
-- The allowed values ('lamp_iron', 'lamp_paper', 'lamp_stone', 'lamp_glass') are checked by the Worker against
-- LAMP_IDS, not by a CHECK here: SQLite cannot alter a CHECK later, and a fifth lamp should not need the whole
-- table rebuilt. Readers treat a value they do not know as NULL.
ALTER TABLE corners ADD COLUMN lamp TEXT;
