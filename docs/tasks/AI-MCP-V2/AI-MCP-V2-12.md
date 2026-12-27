---
id: AI-MCP-V2-12
title: "Consent, privacy, trainer terms and health disclaimer for MCP writes"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-3, AI-MCP-V2-8, AI-MCP-V2-10, AI-MCP-V2-11]
lane: docs + web
files_owned:
  - packages/core/src/mcp-consent.ts and mcp-consent.test.ts
  - docs/legal/published/privacy.md
  - docs/legal/published/trainer-terms.md
  - docs/legal/published/trainee-terms.md
  - docs/legal/published/health.md
  - docs/legal/published/documents.ts
  - apps/trainer-web/src/pages/settings/McpSettingsPage.tsx (consent copy only)
  - apps/api legal:check fixtures if the repo stores published hashes
  - docs/qa/AI-MCP-V2-12/**
frames: []
model: sonnet
size: S
---
## Goal
The opt-in text and published legal documents describe per-capability grants and the new actions (drafts, publish, resolve, invite, client messages). Trainers who already opted in must agree again before the next mint. `trainer_mcp_writes` stays off until Firoz publishes this copy.

## Verified live-main context / gaps
- `MCP_CONSENT_TEXT_VERSION` is `2026-12-26` (`packages/core/src/mcp-consent.ts`). Copy says the app cannot publish plans, message clients or send WhatsApp.
- Privacy §7.3: "The app cannot act for you or on you. It cannot change your plan, send you a message or close anything your trainer needs to look at."
- Trainer terms §4.11 still describes read plus private notes.
- Changing consent text without the version fails `mcp-consent.test.ts` (D-AIMCP-24).

## Implementation spec
Decisions **D-AIMCPV2-8**, **D-AIMCPV2-20**, D-AIMCP-8, D-AIMCP-31, D-AIMCP-35.

- New consent version (date of the PR). Points must say: the trainer chooses areas and access; the app can only do what that connection allows; drafts stay unpublished until the trainer confirms publish; resolve and client messages happen only with those grants; client text can try to steer the app; WhatsApp is still not sent by FitBud; FitBud still runs no model.
- Privacy §7.3: replace the "cannot change your plan / send a message / close anything" sentence with the grant-based truth. Keep PII minimisation, 365-day audit, disconnect, lawyer-facing caveats.
- Privacy §5: writes are built and switched off until Firoz turns `trainer_mcp_writes` on.
- Trainer terms §4.11: trainer is responsible for grants, confirms, and anything the app publishes or sends.
- Trainee terms §4.3 and health disclaimer: AI still is not FitBud advice; a trainer-connected app may now change a plan or send a message **only if the trainer allowed that**.
- Update `documents.ts` published strings to match the markdown.
- Settings shows the new consent copy. Existing live tokens keep working (D-AIMCP-24).
- This is not legal advice. Flag for lawyer review in the PR.

## Acceptance criteria
- [ ] Consent version and copy change together; the hash test passes.
- [ ] Published §7.3 no longer claims the app cannot change a plan or send a message.
- [ ] Settings opt-in shows the new text. Keyboard path still works.
- [ ] No application behaviour change beyond copy.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. `legal:check` may still fail for the known empty `legal-config.ts` values; say so.

## Tests and verification
- Consent hash. Settings render. Grep published docs for the old "cannot change your plan" sentence.

## Out of scope
Turning flags on. Lawyer sign-off. Production deploy.
