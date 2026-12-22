-- Clients tab: an optional private reason the trainer can note when pausing a
-- client. One additive, nullable column: no default, no index, no backfill.
-- Trainer-only: it is read for the workspace header and never sent to trainees.
ALTER TABLE `coaching_relationships` ADD `pause_reason` text;
