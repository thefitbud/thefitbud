---
id: AI-SUM-9
title: "Client Activity Summarise card on trainer web"
batch: AI-SUM
depends_on: ["AI-SUM-1", "AI-SUM-7"]
lane: web
files_owned:
  - apps/trainer-web/src/pages/ClientActivityPage.tsx and ClientActivityPage.test.tsx (mount the card only)
  - apps/trainer-web/src/pages/ClientActivityChanges.tsx and ClientActivityChanges.test.tsx (only if the default Changes view is the mount point)
  - apps/trainer-web/src/components/ai/SummaryCard.tsx (reuse; edit only if AI-SUM-8 left a documented gap)
  - apps/trainer-web/src/components/activity/activity.css (card spacing only)
  - docs/qa/AI-SUM-9/**
frames: []
model: sonnet
size: S
---
## Outcome
On `/clients/:relationshipId/activity`, when the flag is on, the trainer can press **Summarise** and read a short restatement of that client's recent activity. The Changes list and log views stay as they are. Flag off, cap, or failure leaves today's page unchanged.

## Context
- Default Activity view is Changes (`ClientActivityPage.tsx` → `ClientActivityChanges.tsx`).
- API: AI-SUM-7.
- Reuse `SummaryCard` from AI-SUM-8 when that file is on `main`. If AI-SUM-8 has not merged, this task may add `SummaryCard.tsx` and AI-SUM-8 then reuses it — **do not run AI-SUM-8 and AI-SUM-9 in parallel**.
- Ended clients: Activity is readable; Summarise may still run (read).

## Gap list
Re-check after dependencies merge.
- Activity page has no Summarise control.

## UI
Same states and copy as AI-SUM-8, scoped to one client. Place the button in the Activity toolbar area without removing filters. Do not auto-fetch on mount. Do not change Changes vs log routing.

## Acceptance criteria
- [ ] Flag off: no button.
- [ ] Flag on: Summarise calls `summariseClientActivity(relationshipId)` once per press; summary renders above the Changes list.
- [ ] Switching to Workouts / Meals / Check-ins does not lose a summary already loaded for this client in this visit (keep it in component state).
- [ ] Cap / error / fallback match AI-SUM-8.
- [ ] Visual check at 1440×900 in `docs/qa/AI-SUM-9/`.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Flag off / on / capped; no request on mount; relationship id passed through.

## Deploy
- Staging trainer-web. Flag stays off until Firoz enables it.

## Out of scope
- Needs attention page, Overview, Check-ins review, mobile.

## Stop conditions
- AI-SUM-7 not on `main`.
- Parallel edit of `SummaryCard.tsx` with AI-SUM-8.
- Everything else: decide and record.

## Merge
- UI PR. Standard checks and captures.
