---
id: AI-SUM-4
title: "Compact client activity digest with PII stripped"
batch: AI-SUM
depends_on: ["AI-SUM-3"]
lane: api
files_owned:
  - apps/api/src/ai/activity-digest.ts (new)
  - apps/api/src/ai/activity-digest.test.ts (new)
  - apps/api/src/ai/pii.ts (only if a shared helper must grow; no behaviour change to attention digest)
frames: []
model: sonnet
size: M
---
## Outcome
For one trainer-owned relationship, the API can build a compact nameless digest of recent Changes, workouts, meals, check-ins and open exceptions, small enough for a Workers AI prompt.

## Context
- Decisions **D-AISUM-8**, **D-AISUM-9**.
- Activity page: `/clients/:relationshipId/activity` (`ClientActivityPage.tsx`). Default view is Changes (`ClientActivityChanges.tsx`), which loads `GET /activity/feed?rid=&changes=1`.
- Other reads the digest may use (domain functions, not HTTP loopback):
  - `GET /workspaces/relationships/:id/activity` (`apps/api/src/routes/workspaces.ts`)
  - `GET /exceptions/relationships/:id` (`exceptions.ts`)
  - `GET /checkins/relationships/:id` (`checkins.ts`)
  - `GET /history/relationships/:id` (`history.ts`, `assembleRelationshipHistory`)
- Measured 24 Dec 2026, one demo client: Changes feed **21,829 bytes**; workspace read model **35,838 bytes**. Do not send those raw bodies to the model.
- Depends on AI-SUM-3 for `apps/api/src/ai/pii.ts`.

## Gap list
Written against `main` at `0ddb7a9e`; re-check.
- No activity digest builder.
- Feed events include `traineeDisplayName` (seen on the demo Changes payload).

## Digest shape (internal)
```
{
  label: "C1",
  relationshipId,
  latestSourceAt,
  openExceptions: [{ exceptionId, type, severity, ageMinutes, localDate?, summary }],
  changes: [{ eventId, type, occurredAt, localDate?, summary }],
  recentLogs: [{ id, type: workout|meal|checkin, state, localDate, title }],
  checkins: [{ id, status, dueLocalDate?, submittedAt? }]
}
```
- Window: last 7 civil days in the trainee timezone, plus any still-open exception.
- Caps: 8 open exceptions, 12 changes, 12 recent logs, 4 check-ins.
- Strip names, phones, emails, meal notes, check-in free text, photo URLs.
- Serialised JSON target: **≤ 8,000 bytes**.

## Acceptance criteria
- [ ] `buildActivityDigest(db, trainerUserId, relationshipId, now)` returns null/404-equivalent when the trainer does not own the relationship.
- [ ] Ended relationships still produce a digest (read-only).
- [ ] Digest JSON has no display name, email, phone, note body, or photo URL from the fixture.
- [ ] Size cap holds on a busy fixture.
- [ ] No HTTP route, no model call, no UI.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Ownership: other trainer → no digest.
- PII: fixture event with `traineeDisplayName` and a meal note → neither appears.
- Window: an event 8 days ago is omitted; an open exception from 8 days ago stays.
- Mutation-check: fails if the raw feed event is copied through.

## Deploy
- None until AI-SUM-7.

## Out of scope
- Routes, cache, budget, UI, changing the Activity page reads.

## Stop conditions
- AI-SUM-3 is not on `main` (need `pii.ts`).
- A new table is required.
- Everything else: decide and record.

## Merge
- Standard API checks and review.
