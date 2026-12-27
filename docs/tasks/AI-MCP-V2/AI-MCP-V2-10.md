---
id: AI-MCP-V2-10
title: "MCP writes: native invite, reissue, review onboarding, activate coaching"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-5]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (invitation POST/reissue, onboarding review, configuration GET/PUT draft/activate)
  - apps/api/src/mcp/rate-limit.ts (invite bucket only)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/onboarding.ts
  - apps/api/src/mcp tool tests
frames: []
model: sonnet
size: M
---
## Goal
With `onboarding` write, the AI can run the native invite flow (send the invite email the same way the app does), reissue a pending invite, mark submitted onboarding as coaching-ready, and save plus activate coaching configuration. Subscription setup stays in FitBud.

## Verified live-main context / gaps
Re-checked on `main` at `d9210825`.
- `POST /invitations` needs `recipientEmail`, Idempotency-Key. Trainer web sends `sendEmail: true` (`apps/trainer-web/src/components/invite/AddClientForm.tsx`). REST then `sendSystemEmail` template `invite`. Response includes `token` and `inviteUrl`. Pending same email → `INVITE_PENDING`. Archived → `RECIPIENT_UNAVAILABLE`. Ended prior client → `CLIENT_ENDED`. No invite-specific REST rate limit.
- `POST /invitations/:invitationId/reissue` returns a new link. REST does not send email on reissue. Revoke stays out.
- `POST /onboarding/relationships/:id/review` outcome only `coaching_ready`.
- `GET /configurations/relationships/:relationshipId`.
- `PUT /configurations/relationships/:relationshipId/draft` — `saveConfigurationDraftRequestSchema`. Guards: ownership 404, `requireWritableRelationship`, `canEditCoachingConfiguration` (`coaching_ready` or `active`), `CONFIGURATION_NOT_EDITABLE` if active, `CONFIGURATION_VERSION_CONFLICT`.
- `POST /configurations/relationships/:relationshipId/activate` — Idempotency-Key, `{ expectedVersion }`. Same guards. Missing draft → `CONFIGURATION_NOT_FOUND`. Incomplete → `CONFIGURATION_INCOMPLETE` (`goal`, `expectations`, `checkins`, `tracking`).
- `POST .../versions`, copy, DELETE draft, deprecated configure: out.

## Implementation spec
Decisions **D-AIMCPV2-12**, **D-AIMCPV2-19**, **D-AIMCPV2-24**, **D-AIMCPV2-26**.

- `invite_client`: email required in arguments; optional display name, WhatsApp, expiry, form template id. Default `sendEmail` **true** (native flow). Trainer may pass false only when they ask to share the link themselves. `confirm: true` required. Result: invitationId, display name, expiry, inviteUrl, whether email was sent. Never email, WhatsApp, or raw token. If `INVITE_PENDING`, say a pending invite exists and offer reissue; do not echo the email.
- Rate limit: 10 invite creates+reissues per trainer per hour, separate from the general MCP call buckets. Over limit → static sentence, no write, no email.
- Idempotency: derived key covers token + `invite_client` + normalized email + UTC day. A retry must not insert a second invitation or send a second email. REST Idempotency-Key is the derived key.
- Reissue: same tool with `invitationId` + confirm. Returns the new `inviteUrl`. Matches REST (no email on reissue). Counts against the invite bucket. Derive idempotency from invitation id + UTC day.
- `review_onboarding`: relationshipId, `confirm: true`. Calls review. Returns new status.
- `activate_client_coaching`: relationshipId, `confirm: true`, optional draft fields (goal, workout, nutrition, checkin, tracking) and `expectedVersion`. If draft fields are present, PUT draft first. Then POST activate. If sections are missing, return the static incomplete sentence and the missing section names; do not invent values the trainer did not confirm. Does not create a plan (plans draft is a separate grant). Does not open a later configuration version.
- Audit stores invitation or relationship id only, never the email.
- `maskPayload` must not strip `inviteUrl`.
- Look only / Look and notes / Coaching drafts do not list these write tools.

## Acceptance criteria
- [ ] Confirm missing → no invitation row and no email send.
- [ ] Default create calls REST with `sendEmail: true`.
- [ ] Success payload has `inviteUrl` and no `@`.
- [ ] Same email retried the same UTC day does not create a second invitation or send a second email.
- [ ] Eleventh invite in an hour for one trainer is refused.
- [ ] Review without submitted onboarding fails with static text.
- [ ] Activate before coaching-ready fails with the REST not-ready rule, mapped to a static sentence.
- [ ] Activate with missing sections does not go live.
- [ ] Revoke, configuration versions, copy, and discard draft are not allow-listed.
- [ ] `onboarding: read` cannot invite or activate.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Confirm. Native sendEmail true. PII strip. Email+day idempotency. Invite hourly cap. Pending conflict. Review happy path. Activate happy path. Incomplete activate. Grant filter.

## Out of scope
Subscription setup. Later configuration revisions. Invitation revoke.
