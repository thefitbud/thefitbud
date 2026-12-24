---
id: AI-SUM-1
title: "Kill switch ai_trainer_summaries and Workers AI binding"
batch: AI-SUM
depends_on: []
lane: config + contracts
files_owned:
  - apps/api/wrangler.toml (`[ai]`, `[env.staging.ai]`, `[env.production.ai]`, and `AI_GATEWAY_ID` vars only)
  - apps/api/src/types.ts (`AI` optional binding, `AI_GATEWAY_ID`, `FLAG_AI_TRAINER_SUMMARIES`)
  - packages/core/src/config.ts (add the flag key, default false)
  - packages/contracts/src/config.ts (`configFlagsSchema`)
  - apps/api/src/config/flags.ts only if seed/default handling needs the new key (prefer no change)
  - apps/trainer-web/src/lib/config.tsx (`isAiTrainerSummariesEnabled` helper only)
  - apps/mobile/src/lib/config.ts (read-only helper optional; no UI)
  - tests that assert the exact flag key list
  - docs/tasks/AI-SUM/MANUAL-STEPS.md only if the gateway name in wrangler differs from `fitbud`
frames: []
model: sonnet
size: S
---
## Outcome
The API Worker can be bound to Workers AI in local, staging and production config, and every environment has a kill switch `ai_trainer_summaries` that defaults **off**. No model is called in this task. Trainer web can read the flag from `GET /config`.

## Context
- Decisions **D-AISUM-4**, **D-AISUM-7**, **D-AISUM-12**.
- `apps/api/wrangler.toml` has no `[ai]` block today. Env blocks do not inherit bindings (comment at the top of the env section).
- Flags today: `wa_otp`, `wa_automation`, `steps_enabled` in `packages/core/src/config.ts` and `packages/contracts/src/config.ts`. `GET /config` returned exactly those three keys on 24 Dec 2026.
- `getFlags` (`apps/api/src/config/flags.ts`) already merges D1 rows with `FLAG_<KEY>` env overrides.
- `seedMissingFlags` inserts any key in `DEFAULT_FEATURE_FLAGS`.
- Disabled feature routes use `FEATURE_DISABLED` (`apps/api/src/routes/me-steps.ts`).
- Manual dashboard steps: [MANUAL-STEPS.md](MANUAL-STEPS.md). Agents do not create the gateway.

## Gap list
Written against `main` at `0ddb7a9e`; re-check on the latest `main`.
- No `[ai] binding = "AI"` in `apps/api/wrangler.toml` (default, `[env.staging]`, `[env.production]`).
- `Env` in `apps/api/src/types.ts` has no `AI` or `AI_GATEWAY_ID`.
- `FEATURE_FLAG_KEYS` / `configFlagsSchema` omit `ai_trainer_summaries`.
- Trainer web `config.tsx` has helpers for WhatsApp and steps only.

## Acceptance criteria
- [ ] `[ai] binding = "AI"` is present for the default Worker, `[env.staging.ai]` and `[env.production.ai]`. Staging and production also set `AI_GATEWAY_ID = "fitbud"` in `[env.*.vars]`. Default/local vars may set the same.
- [ ] `Env.AI` is optional (`Ai | undefined`) so existing tests that build `Env` without AI still typecheck. `AI_GATEWAY_ID` is an optional string var.
- [ ] `ai_trainer_summaries` is in `FEATURE_FLAG_KEYS`, defaults to `false`, and appears on `GET /config`. Existing flags unchanged.
- [ ] `FLAG_AI_TRAINER_SUMMARIES` override works the same way as `FLAG_STEPS_ENABLED`.
- [ ] Trainer web exports `isAiTrainerSummariesEnabled(config)` that is true only when the flag is true. No UI change in this task.
- [ ] No `env.AI.run` call anywhere. No migration. No secrets.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- `GET /config` includes `ai_trainer_summaries: false` on a fresh seed.
- Flag resolver: D1 enabled true → true; env override false wins or matches existing override rules (copy the steps flag tests if they exist; otherwise add a small flags test).
- Type-level: `Env` still accepts objects used by current `testEnv()` helpers.

## Deploy
- Staging API deploy after merge so the binding exists. Flag stays off. Firoz creates the AI Gateway first ([MANUAL-STEPS.md](MANUAL-STEPS.md)). No trainer-web deploy required until AI-SUM-8.

## Out of scope
- Calling a model, migrations, summary routes, UI cards, privacy notice edits.
- Creating the AI Gateway or enabling Workers AI in the dashboard.

## Stop conditions
- A file outside `files_owned` must change.
- Wrangler rejects the `[ai]` binding shape (report the error; do not invent a second config format).
- Everything else: take the recommended option and record it as a proposed `D-AISUM-n`. Never wait for a human.

## Merge
- Implementer runs the checks, opens the PR, and ends. Coordinator waits once for `ci`, `e2e` and `banned-strings`, fresh reviewer, merge commit after PASS.
