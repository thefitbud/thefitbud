-- AI-MCP-1: a trainer connects their own AI app to FitBud (docs/tasks/AI-MCP).
--
-- Additive: four new, empty tables. No existing table is altered or rebuilt.
-- The feature stays off until the `trainer_mcp` flag is on.

-- Personal access tokens. Only the SHA-256 of a token is stored, never the token.
CREATE TABLE `trainer_mcp_tokens` (
  `id` text PRIMARY KEY NOT NULL,
  `trainer_user_id` text NOT NULL,
  `token_hash` text NOT NULL,
  `token_prefix` text NOT NULL,
  `name` text NOT NULL,
  `scopes` text NOT NULL,
  `expires_at` text NOT NULL,
  `revoked_at` text,
  `last_used_at` text,
  `created_at` text NOT NULL,
  FOREIGN KEY (`trainer_user_id`) REFERENCES `users`(`id`),
  CONSTRAINT `trainer_mcp_tokens_scopes_chk` CHECK (`scopes` IN ('read', 'read_write')),
  CONSTRAINT `trainer_mcp_tokens_name_chk` CHECK (length(`name`) BETWEEN 1 AND 64)
);
CREATE UNIQUE INDEX `trainer_mcp_tokens_token_hash_uidx` ON `trainer_mcp_tokens` (`token_hash`);
CREATE INDEX `trainer_mcp_tokens_trainer_idx` ON `trainer_mcp_tokens` (`trainer_user_id`);

-- The trainer's explicit opt-in and the version of the text they accepted.
CREATE TABLE `trainer_mcp_consents` (
  `trainer_user_id` text PRIMARY KEY NOT NULL,
  `consented_at` text NOT NULL,
  `consent_text_version` text NOT NULL,
  `revoked_at` text,
  FOREIGN KEY (`trainer_user_id`) REFERENCES `users`(`id`)
);

-- Which tool ran and how it ended. Never arguments, note text or health data.
-- `token_id` has no foreign key: these rows outlive the token they name.
CREATE TABLE `trainer_mcp_audit` (
  `id` text PRIMARY KEY NOT NULL,
  `trainer_user_id` text NOT NULL,
  `token_id` text,
  `tool_name` text NOT NULL,
  `relationship_id` text,
  `outcome` text NOT NULL,
  `created_at` text NOT NULL,
  FOREIGN KEY (`trainer_user_id`) REFERENCES `users`(`id`),
  FOREIGN KEY (`relationship_id`) REFERENCES `coaching_relationships`(`id`) ON DELETE CASCADE,
  CONSTRAINT `trainer_mcp_audit_outcome_chk`
    CHECK (`outcome` IN ('ok', 'denied', 'error', 'rate_limited'))
);
CREATE INDEX `trainer_mcp_audit_trainer_created_idx`
  ON `trainer_mcp_audit` (`trainer_user_id`, `created_at`);

-- Fixed-window counters for `/mcp` calls and for creating tokens.
CREATE TABLE `trainer_mcp_rate_limits` (
  `bucket_key` text PRIMARY KEY NOT NULL,
  `trainer_user_id` text NOT NULL,
  `window_start` text NOT NULL,
  `count` integer DEFAULT 0 NOT NULL,
  FOREIGN KEY (`trainer_user_id`) REFERENCES `users`(`id`)
);
