# MFX-1 · mobile bug-fix batch (Firoz, 30 Nov 2026)

> **Order and parallelism (1 Dec 2026, Claude Pro):** [docs/tasks/PRIORITY.md](../PRIORITY.md) wins over the waves and "can run in parallel" notes below. One task per session; split tasks follow the "Split for Claude Pro" table in their file.

**Status:** Draft, written 30 Nov 2026 (IST) by the planning agent against `main` at `8cee45a2`, from Firoz's build 7 (0.1.0, `6d0267dd`) report (t539u) and 13 screenshots (iOS unless noted; trainee is Rahul's client account).
**Design source:** `docs/design/v3/DESIGN-SYSTEM-v3.md`, `packages/ui-mobile` tokens and text variants, `apps/mobile/src/components/*`, `AGENTS.md`. **Do not compare against the mocks**: Firoz said on 30 Nov 2026 that they are inconsistent. Decisions: [DECISIONS.md](DECISIONS.md) (`D-MFX1-n`). Open questions: [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).
**Coordinator prompt:** [RUN-MFX-1-prompt.md](RUN-MFX-1-prompt.md).

## Already on `main`, not in build 7

These ship in **build 8** with this batch. Do not write a second fix for them.

| Item | PR | What it already does | What is still open in this batch |
|---|---|---|---|
| Check-in send that the server already accepted | [#635](https://github.com/thefitbud/thefitbud/pull/635) (`88841cc1`) | On the **submit path**, an already-sent check-in reads as Sent, not as an error beside Send. A refused send keeps the form open (TR-14e). | Opening the form again while a submit is in flight or already sent; draft saves that conflict; raw conflict text and duplicate rows on Sync (MFX-6, MFX-7). |
| Android 16 hardware back | [#636](https://github.com/thefitbud/thefitbud/pull/636) (`0efe5f9e`) | Predictive back is disabled so hardware back reaches the app. | Not in Firoz's list; still goes out in build 8. |

No other Firoz item from t539u is already fixed on `main`.

## Open PRs and other batches (overlap)

| Source | Overlap with MFX-1 |
|---|---|
| PR [#640](https://github.com/thefitbud/thefitbud/pull/640) (TWF-1, trainer web) | None. Web only. |
| PR [#641](https://github.com/thefitbud/thefitbud/pull/641) (Maestro sign-in helper) | Maestro only. New or edited mobile flows must use `apps/mobile/.maestro/common/sign-in-password.yaml` (or the code-request helper) and must not tap the email placeholder. |
| TWF-2 (trainer web UI) | Attention "resolve several" on **web** (TWF2-1). Mobile batch-resolve is Q2: not part of this batch, built later as F-MFX1-2. |
| TW-LAT, especially [TWL-M1](../TW-LAT/TWL-M1.md) | TWL-M1 is the mobile follow-up for one trainer realtime socket (`AttentionTab.tsx` wiring) and needs an EAS build. **Do not change that wiring in MFX-1.** Notifications (MFX-12) may mention realtime as a finding; they still must not take TWL-M1's files. Server-side TW-LAT API tasks help mobile after a staging API deploy, with no new build. |

## Tasks and waves

Sonnet is the default. MFX-12 was Opus; on 1 Dec 2026 FitBud Tech found its root causes, and it is now three code fixes, S–M, Sonnet (see the task file).

| Task | Title | Size | Model | Wave | Depends on |
|---|---|---|---|---|---|
| [MFX-1](MFX-1.md) | Dark mode follows the system on iOS; remaining screens opt in (workout preview) | M | sonnet | 1 | — |
| [MFX-2](MFX-2.md) | Today: title alignment, calorie chips navigate, one workout card | M | sonnet | 1 | — |
| [MFX-3](MFX-3.md) | Progress updates at once; unusual weights bounded | S | sonnet | 1 | — |
| [MFX-4](MFX-4.md) | iOS Steps stays Connected after a relaunch | S | sonnet | 1 | — |
| [MFX-10](MFX-10.md) | Trainer More → Profile typography | S | sonnet | 1 | — |
| [MFX-11](MFX-11.md) | Trainer check-in review loading state | S | sonnet | 1 | — |
| [MFX-13](MFX-13.md) | Workout tab offline copy | S | sonnet | 1 | — |
| [MFX-12](MFX-12.md) | Notifications: three code fixes (root causes found by FitBud Tech) | S–M | sonnet | 1 | — |
| [MFX-5](MFX-5.md) | Diet: edit and photo on any logged meal; collapse on return | M | sonnet | 2 | — |
| [MFX-6](MFX-6.md) | Check-in flow: sending state, photos, review actions, wizard | L | sonnet | 2 | — |
| [MFX-8](MFX-8.md) | Meal plan: safe-area header, and find and fix the freeze | M | sonnet | 2 | — |
| [MFX-9](MFX-9.md) | Trainer resolve from client details: no "?" loading; next / previous | M | sonnet | 2 | — |
| [MFX-7](MFX-7.md) | Sync: one row per check-in action, no raw server errors | M | sonnet | 3 | MFX-6 |

Wave 1 tasks own disjoint files and can run in parallel (including MFX-12). Wave 2 tasks are also disjoint from each other. MFX-7 waits for MFX-6 so CheckinScreen's enqueue IDs and MFX-7's engine / Sync page changes do not collide. MFX-2 may inset the trainee tab bar; MFX-8 may change `TraineeShell` `tabbedOverlay` only — those regions must not overlap. MFX-1 must not take `AssignedMealPlanScreen` or `tabbedOverlay` (MFX-8).

## File overlaps

| File | Owner | Also mentioned by |
|---|---|---|
| `apps/mobile/app.json` (`userInterfaceStyle`) | MFX-1 | — |
| `apps/mobile/src/trainee/WorkoutOverviewScreen.tsx` | MFX-1 | — |
| `apps/mobile/src/trainee/TodayTab.tsx`, `today/TodaySummaryCard.tsx`, `today/TodayHeader.tsx`, `nextUp.ts` | MFX-2 | — |
| `apps/mobile/src/trainee/TraineeShell.tsx` tab bar inset | MFX-2 (if needed) | — |
| `apps/mobile/src/trainee/TraineeShell.tsx` `tabbedOverlay` | MFX-8 | MFX-1 (must not take it) |
| `apps/mobile/src/trainee/AssignedMealPlanScreen.tsx` | MFX-8 | — |
| `apps/mobile/src/trainee/ProgressTab.tsx` | MFX-3 | — |
| `apps/mobile/src/trainee/steps/*`, `lib/health/syncController.ts` | MFX-4 | — |
| `apps/mobile/src/trainee/DietTab.tsx`, `food/LoggedMealSheet.tsx` | MFX-5 | — |
| `apps/mobile/src/trainee/CheckinScreen.tsx` | MFX-6 | MFX-7 reads the merged result |
| `apps/mobile/src/sync/engine.ts`, `outboxCopy.ts`, `SyncStatusScreen.tsx` | MFX-7 | — |
| `apps/mobile/src/trainee/dataCache.ts` (`messageFromSyncResults`) | MFX-6 first, else MFX-7 | The later task re-checks and only edits if the mapping is still missing |
| `apps/mobile/src/trainer/ExceptionReviewScreen.tsx`, `TrainerShell.tsx` (exception props) | MFX-9 | TWL-M1 does not own these |
| `apps/mobile/src/trainer/TrainerProfileScreen.tsx` | MFX-10 | — |
| `apps/mobile/src/trainer/CheckinReviewScreen.tsx` | MFX-11 | — |
| `apps/mobile/src/trainee/WorkoutTab.tsx` | MFX-13 | — |
| `apps/mobile/src/notifications/*`, `apps/api/src/lib/expo-push.ts` | MFX-12 | — |

## Questions for Firoz

See [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md). Short form:

1. **Trainer Progress on client details** — new feature. Default: follow-up after this batch, not start-now.
2. **Attention batch resolve** — Firoz called it a suggestion. Default: not in this batch; later, after TWF-2's web pattern.
3. **Check-in photo uploads** — if the API has no upload slot, do not invent a contract (D-MFX1-12). Default: wire an existing path, otherwise an honest "Noted" control and a follow-up.

## Build 8

This batch **needs a staging EAS build pair (build 8)** after the tasks merge. There are no over-the-air updates. Build 8 is taken from the `main` SHA after MFX-1 (and any already-merged work) and also carries **#635** and **#636**, which are on `main` and not in build 7. Queue the build only after Firoz or the coordinator asks; coding agents do not run EAS or deploy commands.

If TWL-M1 is also ready by then, it can ride the same build; it is not part of this batch.

Device runs: agents never dispatch `device.yml`. After `ci`, `e2e` and `banned-strings` are green and a fresh reviewer says PASS, the coordinator posts **ready for device run** with the SHA and the Maestro flows listed in the task. A human or the usual device job runs them.

## Follow-ups (not startable in this batch)

- **F-MFX1-1** Trainer client-details Progress (Q1), if Firoz agrees.
- **F-MFX1-2** Attention batch resolve on mobile (Q2): built, see [`docs/qa/F-MFX1-2/README.md`](../../qa/F-MFX1-2/README.md).
- **F-MFX1-3** Real check-in photo uploads, if D-MFX1-12 finds no API path.
- **F-MFX1-4** TWL-M1 (one trainer socket), scheduled with the next mobile build.
- **F-MFX1-5** Intake review and first coaching setup on mobile: built, see [`docs/qa/F-MFX1-5/README.md`](../../qa/F-MFX1-5/README.md).
- **F-MFX1-6** Add client on mobile: built, see [`docs/qa/F-MFX1-6/README.md`](../../qa/F-MFX1-6/README.md).
- **F-MFX1-7** Client app: steps on past days, 30 days of step history, workout and steps charts: **ready to build**, see [F-MFX1-7.md](F-MFX1-7.md).
- **F-MFX1-8** Delete account for trainers, End coaching on mobile: built, see [`docs/qa/F-MFX1-8/README.md`](../../qa/F-MFX1-8/README.md).
- **F-MFX1-9** AI connections on trainer mobile: built, see [`docs/qa/F-MFX1-9/README.md`](../../qa/F-MFX1-9/README.md).
- **F-MFX1-10** Motion, eight animations: built, see [`docs/qa/F-MFX1-10/README.md`](../../qa/F-MFX1-10/README.md).
- **F-MFX1-11** Joining from an invite: built, see [`docs/qa/F-MFX1-11/README.md`](../../qa/F-MFX1-11/README.md).
- **F-MFX1-12** Fixes from the device test of 30 Dec 2026: built, see [`docs/qa/F-MFX1-12/README.md`](../../qa/F-MFX1-12/README.md).
- **F-MFX1-13** One active coach at a time (D-MFX1-51): built, see [`docs/qa/F-MFX1-13/README.md`](../../qa/F-MFX1-13/README.md).
- **F-MFX1-14** Navy-black, white and coral instead of purple (D-MFX1-52 to 59): built, see [`docs/qa/F-MFX1-14/README.md`](../../qa/F-MFX1-14/README.md).
- **F-MFX1-5** ~~Staging push-credential checks~~ Done by FitBud Tech, 1 Dec 2026: Android needs EAS `GOOGLE_SERVICES_JSON` in the `preview` env (Firoz, before build 8); iOS APNs and Expo project id PASS.
