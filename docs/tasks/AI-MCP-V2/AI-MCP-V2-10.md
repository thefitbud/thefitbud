---
id: AI-MCP-V2-10
title: "MCP writes: invite a client, reissue a link, review onboarding"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-5]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (invitation POST/reissue, onboarding review)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/onboarding.ts
  - apps/api/src/mcp tool tests
frames: []
model: sonnet
size: M
---
## Goal
With `onboarding` write, the AI can create an invitation and return the invite link, reissue a pending invite, and mark submitted onboarding as coaching-ready. Configuration activate stays in FitBud.

## Verified live-main context / gaps
- `POST /invitations` needs `recipientEmail`, Idempotency-Key. Response includes `token` and `inviteUrl`. `sendEmail` optional. Pending same email → `INVITE_PENDING`.
- `POST /invitations/:invitationId/reissue`. Revoke exists and stays out.
- `POST /onboarding/relationships/:id/review` outcome only `coaching_ready`.
- `/configurations/relationships/:id/activate` is out (D-AIMCPV2-13).

## Implementation spec
Decisions **D-AIMCPV2-12**, **D-AIMCPV2-13**, **D-AIMCPV2-14**, **D-AIMCPV2-19**.

- `invite_client`: email required in arguments; optional display name, WhatsApp, expiry, form template id. Default `sendEmail` false. `confirm: true` required. Result: invitationId, display name, expiry, inviteUrl. Never email, WhatsApp, or raw token. If `INVITE_PENDING`, say a pending invite exists and offer reissue; do not echo the email.
- Reissue: same tool with `invitationId` + confirm, or a dedicated path inside the same tool. Returns the new `inviteUrl`.
- `review_onboarding`: relationshipId, `confirm: true`. Calls review. Returns new status. Does not activate configuration or create a plan (plans draft is a separate grant).
- Audit stores relationship or invitation id only, never the email.
- `maskPayload` must not strip `inviteUrl` (it is not a contact field). Do not put the email in the URL text beyond what REST already returns.

## Acceptance criteria
- [ ] Confirm missing → no invitation row.
- [ ] Success payload has `inviteUrl` and no `@`.
- [ ] `sendEmail` defaults false.
- [ ] Review without submitted onboarding fails with static text.
- [ ] Revoke and activate are not allow-listed.
- [ ] `onboarding: read` cannot invite.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Confirm. PII strip. Default no email send. Pending conflict. Review happy path. Grant filter.

## Out of scope
Coaching configuration. Subscription setup. Invitation revoke.
