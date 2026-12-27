-- AGREE: which legal documents a person agreed to, in which version, and when
-- (docs/tasks/AGREE).
--
-- Additive: one new, empty table. No existing table is altered or rebuilt.
-- People who already have an account have no rows, so the apps ask them once.
CREATE TABLE `legal_agreements` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `role` text NOT NULL,
  `document` text NOT NULL,
  `version` text NOT NULL,
  `surface` text NOT NULL,
  `agreed_at` text NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`),
  CONSTRAINT `legal_agreements_role_chk` CHECK (`role` IN ('trainer', 'trainee')),
  CONSTRAINT `legal_agreements_surface_chk` CHECK (`surface` IN ('trainer_web', 'mobile'))
);
CREATE UNIQUE INDEX `legal_agreements_user_role_document_version_uidx` ON `legal_agreements` (`user_id`, `role`, `document`, `version`);
