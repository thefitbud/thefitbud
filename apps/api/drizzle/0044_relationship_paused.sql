-- Clients tab: a trainer can pause and resume a client. One additive, nullable
-- column: no default, no index, no backfill. NULL means not paused; the
-- relationship status stays `active`, so history, plans and trainee access are
-- unchanged.
ALTER TABLE `coaching_relationships` ADD `paused_at` text;
