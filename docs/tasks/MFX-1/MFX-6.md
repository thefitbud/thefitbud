---
id: MFX-6
title: "Check-in flow: sending state, photos, review actions, wizard copy"
batch: MFX-1
depends_on: []
lane: mobile
wave: 2
files_owned:
  - apps/mobile/src/trainee/CheckinScreen.tsx
  - apps/mobile/src/trainee/CheckinScreen.v3.test.tsx
  - apps/mobile/src/trainee/checkinAnswers.ts and tests if the wizard grouping moves there
  - apps/mobile/src/trainee/dataCache.ts (only `messageFromSyncResults` mappings used by this screen, if needed before MFX-7)
  - apps/mobile/.maestro/flows/trainee/checkin.yaml (extend)
  - docs/qa/MFX-6/**
frames: []
model: sonnet
size: L
---
## Split for Claude Pro (FitBud UI, 1 Dec 2026)
This task is run as **three PRs, one session each, in this order** (all edit `CheckinScreen.tsx`, so never in parallel). Each part re-checks only its own gap items, adds only its own tests, and leaves the other parts' acceptance criteria untouched. Branch `claude/MFX-6a-<slug>` etc.; PR title `MFX-6a: …`.

| Part | Gap items and acceptance criteria below | Size | Must not touch |
|---|---|---|---|
| **MFX-6a** · reopen and sending | "Re-open" gap; AC 1 (never the form or the conflict sentence once submitted or queued), AC 2 ("Sending…" cannot stick). Tests: the first two bullets of "Tests to add". May map the conflict code in `dataCache.ts` `messageFromSyncResults`. | M | Review footer layout, wizard sections, photo tiles |
| **MFX-6b** · review actions and wizard | "Review footer" and "Wizard" gaps; AC 3 (D-MFX1-10) and AC 5 (D-MFX1-13). Tests: review actions and wizard bullets. Extend `checkin.yaml` here. | S–M | Send/outbox logic from 6a, photo tiles |
| **MFX-6c** · photo tiles | "Photos" gap; AC 4 (D-MFX1-12). First spend at most a short search for an existing check-in photo upload path (`packages/contracts`, `apps/api/src/routes/checkins*`, `files.ts`). If none exists, build the honest "I'll add a photo" / "Noted" control and record the follow-up F-MFX1-3 in the PR; do not invent a contract. | S | Everything else on the screen |

`MFX-7` starts after **MFX-6a** merges (it does not need 6b or 6c).

## Outcome
The trainee cannot reopen an in-flight or already-sent check-in as an editable form. Review actions are one primary plus quiet Back / Cancel. The wizard steps have the right fields and no duplicated headings. Photo tiles either take a real photo or an honest "Noted" control (D-MFX1-12). No raw version-conflict sentence on this screen.

## Context
- Firoz, 30 Nov 2026, with screenshots 8–13: opening a submitted check-in while it is still sending shows "The check-in was changed after this version was loaded."; Add picture does not work (stick figure + check, not a photo); Review has Send, a full-width Back and Cancel stacked, and can stick on a disabled "Sending…"; step 2 "How was your week" can be empty; step 3 repeats "Reflection"; wellbeing / notes look like raw text.
- Decisions **D-MFX1-10**, **D-MFX1-11**, **D-MFX1-12**, **D-MFX1-13**.
- Already on `main`, not in build 7: PR #635 (`88841cc1`) treats an already-submitted check-in as Sent **on the submit path** (`CHECKIN_NOT_SUBMITTABLE` / conflict then `recordStatus === "submitted"`). It does not cover opening the form again, draft saves during submit, or the Sync page (MFX-7).

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- Re-open: `canEditCheckin` is true for `due` / `overdue` even when a `checkin.submit` row is in the outbox. Opening the form runs `saveDraft` (`CheckinScreen.tsx:712`) with a new mutation id and a stale etag, which conflicts; `messageFromSyncResults` then shows the API sentence "The check-in was changed after this version was loaded."
- Photos: `field.type === "photo_intent"` only toggles `value` `"noted"` (`:374-414`). There is no camera or gallery. Review copy is "Photo noted" (`:1088`, `:140`).
- Review footer (`:1110-1122`): three stacked `PrimaryButton`s (Send, secondary Back, ghost Cancel). `acting` disables Send as "Sending…"; if `enqueueAndPush` hangs, it stays that way (no timeout). Screenshot 8.
- Wizard: `sectionForField` puts only `scale_1_5` in "How was your week" (`:107-108`); wellbeing as `single_choice` / text lands in "Reflection", so step 2 can be empty (screenshot 11) and step 3 repeats the heading "Reflection" (`:1200` plus `:1295`).

## Acceptance criteria
- [ ] Opening a check-in that is submitted, reviewed, or has a submit row in the outbox shows the Sent / "Saved for {firstName}" / sending state, never the form, and never the raw conflict sentence (D-MFX1-11). Draft saves do not run in those states.
- [ ] "Sending…" cannot stick: a timeout or a left screen leaves a recoverable Saved / Try again / Sent state; `acting` is cleared in `finally` and on unmount.
- [ ] Review follows D-MFX1-10: one primary "Send to {firstName}", Back as a quiet control to the last step, Cancel / Close as a text action, not three full-width buttons.
- [ ] Photos follow D-MFX1-12. If an upload path exists, Camera / Gallery work and the tile shows the thumbnail; if not, the control is honest "I'll add a photo" / "Noted" and a follow-up is recorded in the PR. No stick-figure-plus-check pretending to be a photo.
- [ ] Wizard follows D-MFX1-13: ratings / wellbeing on "How was your week"; empty steps skipped; step title not repeated as a section heading; wellbeing and notes use the existing choice / notes controls.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Open a due check-in that already has a `checkin.submit` outbox row, or `recordStatus === "submitted"`: the Sent / sending screen is shown; `saveDraft` is not called; the conflict sentence is not in the tree.
- #635 cases still pass (already-sent on submit → Sent, not an error beside Send).
- Review actions: one primary, Back returns to the form, Cancel calls `onDone`.
- Wizard: a form with wellbeing + notes and no `scale_1_5` does not render an empty "How was your week" step; "Reflection" appears once.
- Photo: either a pick-and-preview test with a stubbed picker, or the honest Noted control test, matching the path taken.
- Extend `checkin.yaml` for the review button labels and the no-empty-step assertion where the seed allows. Use the shared sign-in helper.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Send a check-in, immediately reopen it | Sent / sending, not the form, no red conflict banner |
| iOS | Trainee Rahul | Walk the three steps and Review | Step 2 has the week questions; Reflection is not duplicated; Review has one primary |
| iOS | Trainee Rahul | Photo tiles | Either a real photo preview, or a clear Noted control that is not a broken camera |
| Android | Trainee Rahul | Same flows | Same behaviour |


## Out of scope (all MFX-1 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it; for check-in photos follow D-MFX1-12).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX1-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build (build 8) is queued after the batch, not from this task.

