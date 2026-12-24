---
id: AI-SUM-8
title: "Needs attention Summarise card on trainer web"
batch: AI-SUM
depends_on: ["AI-SUM-1", "AI-SUM-6"]
lane: web
files_owned:
  - apps/trainer-web/src/pages/home-views/AttentionViewPage.tsx and AttentionViewPage.test.tsx
  - apps/trainer-web/src/pages/home-views/home-views.css (summary card rules only)
  - apps/trainer-web/src/components/ai/SummaryCard.tsx and test (new, shared with AI-SUM-9 if AI-SUM-9 has not started; otherwise AI-SUM-9 reuses this file without editing it)
  - apps/trainer-web/e2e/ai-sum-8-attention-summary.spec.ts (new, only if e2e is required for this UI)
  - docs/qa/AI-SUM-8/**
frames: []
model: sonnet
size: S
---
## Outcome
On `/home/attention`, when `ai_trainer_summaries` is on, the trainer sees a **Summarise** button. Pressing it shows a short summary above the existing list. When the flag is off, capped, or the call fails, the page looks and works as it does today.

## Context
- Page: `AttentionViewPage.tsx`, heading **Needs attention**, loads `stage1Api.getAttentionGroups()`.
- Flag helper from AI-SUM-1: `isAiTrainerSummariesEnabled`.
- API: AI-SUM-6 `summariseAttention`.
- No locked v3 frame for this card. Keep the existing list as the dominant purpose. The card is secondary.
- Product rules: no raw errors; no percentages; dates like `Wed 21 Oct`; 44 px targets; keyboard reachable.

## Gap list
Re-check after dependencies merge.
- Attention page has no Summarise control.

## UI
- Flag off: render nothing extra.
- Flag on: a `ui/Button` **Summarise** in the header area, not replacing row actions.
- Loading: button disabled, "Summarising…".
- Success: a short paragraph (`summary`) and optional per-client lines. Existing rows stay.
- `cached`: same UI; optional quiet "Updated …" using existing relative time helpers if they already exist on the page.
- `capped`: inline line `Summaries are paused for today.` List unchanged.
- `disabled` / `unavailable` / `invalid` / network error: list unchanged; error copy from `userFacingMessage` only when the trainer pressed the button. Never `err.message`.
- Empty Needs attention ("No one needs you right now"): hide Summarise.

Do not auto-fetch on mount.

## Acceptance criteria
- [ ] Flag off: no Summarise button (test with config mock).
- [ ] Flag on: button visible; click calls the API once; summary text renders; list still renders.
- [ ] Cap fallback shows the paused line and the list.
- [ ] Failed request does not remove the list or show a raw code.
- [ ] Keyboard: Tab to Summarise, Enter/Space activates. Hit area ≥ 44 px.
- [ ] Visual check at 1440×900 in `docs/qa/AI-SUM-8/` (flag on with a mock summary, flag off, capped).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Flag off / on / capped / error, list still present.
- No request on mount.

## Visual check
- Capture `/home/attention` at 1440×900 for the three states above. No mobile viewports.

## Deploy
- Staging trainer-web after the API task is deployed. Flag stays off until Firoz enables it.

## Out of scope
- Home tile, Exception drawer, mobile Attention tab, Activity page (AI-SUM-9).

## Stop conditions
- API contract from AI-SUM-6 is missing.
- A locked frame is required and absent: this task has no frame; do not invent a new page.
- Everything else: decide and record.

## Merge
- UI PR separate from API. Standard checks, banned-strings, visual captures.
