---
id: AI-SUM-3
title: "Compact Needs attention digest with PII stripped"
batch: AI-SUM
depends_on: []
lane: api
files_owned:
  - apps/api/src/ai/pii.ts (new; scrub helper reused by AI-SUM-4)
  - apps/api/src/ai/attention-digest.ts (new)
  - apps/api/src/ai/attention-digest.test.ts (new)
  - apps/api/src/ai/pii.test.ts (new)
  - apps/api/src/lib/sentry.ts (add prompt/completion/messages/answers to the denylist only)
  - apps/api/src/lib/sentry scrub tests if they assert the key list
frames: []
model: sonnet
size: M
---
## Outcome
The API can build a compact, nameless digest of the trainer's Needs attention list that is small enough to send to Workers AI (~1–2k tokens) and contains no display names, phones, emails or WhatsApp numbers.

## Context
- Decisions **D-AISUM-8**, **D-AISUM-9**.
- Trainer web loads Needs attention with `GET /exceptions/attention?groupBy=relationship&limit=50` (`getAttentionGroups`). Handler: `apps/api/src/routes/exceptions.ts` (`groupByRelationship` branch). Schema: `attentionGroupsResponseSchema` in `packages/contracts/src/read-models.ts`.
- Measured 24 Dec 2026 on the local demo seed (Rahul): grouped attention **16,207 bytes**. Every group had `traineeDisplayName` and `clientWhatsappE164`. A hand-compacted nameless digest was **2,054 bytes**.
- Reuse `listAttentionExceptionsForTrainer` (`apps/api/src/domain/exceptions.ts`) rather than calling the HTTP route from inside the Worker.
- Sentry denylist: `HEALTH_KEYS` and `isSensitiveSentryKey` in `apps/api/src/lib/sentry.ts`. Names and emails are already treated as sensitive; prompts are not.

## Gap list
Written against `main` at `0ddb7a9e`; re-check.
- No `apps/api/src/ai/` module.
- Attention JSON includes names and WhatsApp numbers.
- Sentry scrubber does not list `prompt`, `completion`, `messages`.

## Digest shape (internal, not a public contract yet)
```
{
  generatedForUtcDate: "YYYY-MM-DD",
  latestSourceAt: "<iso>",
  clients: [
    {
      label: "C1",
      relationshipId: "<uuid>",
      bucket: "needs_you" | "reviewed",
      items: [
        { exceptionId, type, severity, status, ageMinutes, localDate?, summary }
      ]
    }
  ]
}
```
- `summary` is the existing exception summary with person names removed.
- Cap: at most 20 clients, at most 6 items per client, Needs you before Reviewed, then severity then age (same order as the attention page).
- Serialised JSON target: **≤ 8,000 bytes**. Test fails if the demo-shaped fixture exceeds that.

## Acceptance criteria
- [ ] `buildAttentionDigest(db, trainerUserId, now)` returns the shape above for owned relationships only.
- [ ] Digest JSON contains none of: trainee display names from the seed/fixture, `@`, `+91`, `clientWhatsappE164`, emails.
- [ ] `pii.ts` replaces known names/phones/emails in free text with `C1`-style labels or removes them. Unit tests cover a summary line that includes a first name.
- [ ] Sentry denylist treats `prompt`, `completion`, `messages`, `answers` as sensitive.
- [ ] No HTTP route, no model call, no UI.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Fixture with two clients, names and phones present on the source rows → digest has labels only.
- Ordering: critical Needs you before older attention items.
- Size cap on a 20-client fixture.
- Mutation-check: fails if `traineeDisplayName` is copied through.
- Sentry: a key named `prompt` is sensitive.

## Deploy
- None required for behaviour. Staging API deploy can wait until AI-SUM-6.

## Out of scope
- Public `/ai/*` routes, caching, budget, UI.
- Changing `GET /exceptions/attention`.

## Stop conditions
- Building the digest needs a new D1 table (that is AI-SUM-2).
- Ownership rules would change.
- Everything else: decide and record.

## Merge
- Standard API checks and review. Keep this PR free of UI.
