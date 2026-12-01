# MVP priority queue (FitBud UI, 1 Dec 2026)

**This is the one work queue until the MVP launch (first week of January 2027).** AI integration is parked. Focus: bugs first, then UI refinement. Written against `main` at `35e9974a`. Rules for running it: [AGENTS.md](../../AGENTS.md) "Usage on Claude Pro".

## How to use this file
- Take the **first row whose Status is `todo`**, in P order. Run one row per session. Rows marked `∥` with the next row are the only pairs allowed to run at the same time (both S, disjoint files).
- A row marked **⛔ waiting** needs a decision from Firoz. Skip it and take the next row; never wait. FitBud UI clears the flag when the answer is in.
- Follow the linked task file exactly (for split tasks, only your part of the "Split for Claude Pro" table). Read only the task file, the decisions it cites and the files it names.
- In the same PR, set your row's Status to `done (#PR)`. If you stop with work left, set `partial (#PR): <one line>`.
- A wave ends when its last row is done (or skipped as ⛔). Then stop and post **ready for device run** with the `main` SHA and the flows from the wave's task files. FitBud UI queues the build or deploy and does the device pass; the next wave starts after that.
- Model column = the implementer. Reviewers are a fresh small **Sonnet** subagent unless the row says otherwise.

Scoring: **Quality** = user-visible severity, trust and data correctness, looks shippable. **Effort** = S / M / L (token cost). **MVP** = Blocker, Needed, Nice, Post-MVP.

## Wave 1 · blockers and cheap wins → staging build 8 (+ trainer-web deploy for #640)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | [PR #640 TWF-1](https://github.com/thefitbud/thefitbud/pull/640) | Trainer web quick fixes merge (already built, checks green, behind `main` by docs only) | S | haiku (update branch) + sonnet reviewer | Needed | — | trainer-web shell, Clients, Activity | Finished work waiting on a review; unblocks all of TWF-2 and several TW-LAT tasks. Cheapest item. Review against `docs/tasks/TWF-1/` on the PR branch. | todo |
| 2 | [MFX-8](MFX-1/MFX-8.md) | Meal plan no longer freezes the app; header below the status bar | M | sonnet | Blocker | — | `AssignedMealPlanScreen`, `TraineeShell` `tabbedOverlay` | A freeze that needs a force-quit is the worst bug on the list. | todo |
| 3 | [MFX-6a](MFX-1/MFX-6.md) | Reopening a sent check-in shows Sent, never the form or a raw conflict; "Sending…" can't stick | M | sonnet | Blocker | — | `CheckinScreen.tsx` (6b, 6c later) | Raw server text and a stuck send break trust in the weekly check-in. Unblocks MFX-7. | todo |
| 4 ∥ | [MFX-4](MFX-1/MFX-4.md) | iOS Steps stays Connected after relaunch | S | sonnet | Needed | — | `steps/*`, `syncController` | Cheap; reconnecting every launch looks broken. | todo |
| 5 | [MFX-3](MFX-1/MFX-3.md) | Progress graph updates at once; odd weights bounded | S | sonnet | Needed | — | `ProgressTab` | Cheap; stale progress looks like lost data. | todo |
| 6 | [MFX-2-2](MFX-2/MFX-2-2.md) | Rest timer clears after the last set and on Finish / Discard | M | sonnet | Needed | — | `ActiveWorkoutScreen` (never `WorkoutTab.tsx`) | Firoz hit it on device; in every workout. | todo |
| 7 | [MFX-2-3](MFX-2/MFX-2-3.md) | Target legend stops naming a colour | S | haiku (sonnet if tests fight back) | Nice | after P6 (shares a test file) | `LogParts` `TargetLegend` | Copy-only and cheap; rides build 8 for free. | todo |

## Wave 2 · Today and Diet correctness → staging build 9 + staging API deploy
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 8 | [MFX-2](MFX-1/MFX-2.md) | Today: one workout card, chips open Workout / Meals, title aligned | M | sonnet | Blocker | — | `TodayTab`, `today/*`, `nextUp.ts` | Home screen shows a finished workout twice. Unblocks MFX-2-1. | todo |
| 9 | [MFX-5](MFX-1/MFX-5.md) | Diet: edit and photo on any logged meal; meals collapse on return | M | sonnet | Needed | — | `DietTab`, `LoggedMealSheet` | Logging is the core loop. Unblocks MFX-2-1. | todo |
| 10 | [MFX-2-1a](MFX-2/MFX-2-1.md) | Every meal card shows the trainer's planned time, never 12:00 am | M | sonnet | Blocker | P8, P9 | `DietTab`, `TodayTab`, meal sheets, `mealTime.ts` | Every meal reads 12:00 am today; obvious to every tester. Needs no decision. | todo |
| 11 | [MFX-7](MFX-1/MFX-7.md) | Sync page: one row per check-in action, no raw server errors | M | sonnet | Needed | P3 | `sync/engine`, `outboxCopy`, `SyncStatusScreen` | Raw error text breaks a product rule; duplicate rows look like data loss. | todo |
| 12 | [MFX-2-1b](MFX-2/MFX-2-1.md) | Due / Overdue follow the planned time; window ends planned time + N hours | M | sonnet | Blocker | P10 | `nextUp.ts`, `core/timezone`, API `assignment-schedule`, `meal-times-update` | Every unlogged meal turns Overdue after 6 am, which also feeds trainer attention. **⛔ waiting: start only after Firoz confirms D-MFX2-3.** Needs a staging API deploy. | ⛔ waiting |

## Wave 3 · trainer web fixes and the slowest screens → staging API + trainer-web deploy (no mobile build)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 13 ∥ | [TWL-3](TW-LAT/TWL-3.md) | Subscriptions attention in 1–2 D1 trips (was ~3.3 s) | S | sonnet | Needed | — | API `subscriptions.ts` | Cheap; Home waits on it; mobile benefits after the API deploy. | todo |
| 14 | [TWF2-1](TWF-2/TWF2-1.md) | Resolve several: a clear "Select all" button | S | sonnet | Needed | P1 | `BulkPanel`, `side-panel.css` | Cheap; Firoz's item. | todo |
| 15 | [TWL-2](TW-LAT/TWL-2.md) | Re-engagement candidates in 1–2 D1 trips (was 6–7 s) | M | sonnet | Needed | — | API `responsiveness.ts`, `notifications.ts` | Slowest call on Home by far. | todo |
| 16 | [TWF2-2](TWF-2/TWF2-2.md) | Client Overview: one exceptions summary row with Review | M | sonnet | Needed | P1 | `ClientOverviewPage` attention section | Firoz's item; most-used trainer page. | todo |
| 17 | [TWF2-3](TWF-2/TWF2-3.md) | Add note and Reminders details open in the shared Modal | M | sonnet | Needed | P16 | `WorkspaceModals`, `NoteComposer`, `ResponsivenessPanel`, `ClientOverviewPage` side cards | Today these open broken, raw sidebars. | todo |
| 18 ∥ | [MVPF-1](MVP-FIX/MVPF-1.md) | Review panel shows the right day when a window ends after midnight | S | sonnet | Needed | — | `ExceptionDrawer.tsx` `windowLine` | Wrong day for trainers; more frequent once P12 lands. | todo |
| 19 | [MVPF-2](MVP-FIX/MVPF-2.md) | Signed file URLs compare signatures in constant time | S | sonnet | Needed | — | API `lib/files.ts` | Tiny security fix before real users. | todo |
| 20 | [TWL-9a](TW-LAT/TWL-9a.md) | API: template list items carry a structure summary | S | sonnet | Needed | — | API `templates.ts`, contracts `template.ts` (additive) | Templates hub fires 72–105 requests per visit. | todo |
| 21 | [TWL-9b](TW-LAT/TWL-9b.md) | Templates hub uses the summary; clients load only on "Use template" | S | sonnet | Needed | P20 | `TemplatesHub` | Completes P20's win. | todo |

## Wave 4 · notifications and trainer polish → staging build 10 (+ API deploy if MFX-12 changes the API)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 22 | [MFX-12](MFX-1/MFX-12.md) | Pushes banner on iOS and Android; root cause and config list in FINDINGS.md | L | opus (reviewer opus) | Needed | FitBud Tech's staging push checks (listed in the task) should be done first | `notifications/*`, `app.config.js`, API `expo-push.ts` | Reminders are the coaching loop, but this is the most expensive task and may be partly config. Ask FitBud Tech for the checks now so they're done by then. | todo |
| 23 ∥ | [MFX-9a](MFX-1/MFX-9.md) | Resolve from client details: no "?" avatar, skeleton then the name | S | sonnet | Needed | — | `ExceptionReviewScreen`, `TrainerShell` props, `ClientStatusScreen` | Cheap; looks broken today. | todo |
| 24 | [MFX-10](MFX-1/MFX-10.md) | Trainer Profile typography on shared components | S | sonnet | Nice | — | `TrainerProfileScreen` | Cheap polish. | todo |
| 25 ∥ | [MFX-11](MFX-1/MFX-11.md) | Check-in review loading is a skeleton, not a "?" header | S | sonnet | Needed | — | `CheckinReviewScreen` | Cheap; same "?" bug family as P23. | todo |
| 26 | [MFX-13](MFX-1/MFX-13.md) | Workout tab offline copy shown once, in context | S | sonnet | Nice | — | `WorkoutTab` | Cheap copy fix. | todo |

## Wave 5 · looks shippable → staging build 11
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 27 | [MFX-1](MFX-1/MFX-1.md) | Dark mode follows the system on iOS; listed screens opt in | M | sonnet | Needed | P2 | `app.json`, 5 named screens (scope cap in the file) | Visible to every dark-mode tester; later than bugs because nothing breaks in light. | todo |
| 28 | [MFX-6b](MFX-1/MFX-6.md) | Check-in review: one primary; wizard steps grouped right | S–M | sonnet | Needed | P3 | `CheckinScreen.tsx` | UX clean-up after the trust fix in P3. | todo |
| 29 | [MFX-6c](MFX-1/MFX-6.md) | Photo tiles: real photo if an upload path exists, else an honest "Noted" control | S | sonnet | Needed | P28 | `CheckinScreen.tsx` | A fake photo button misleads; the honest control is cheap. | todo |
| 30 | [MFX-9b](MFX-1/MFX-9.md) | Next / previous between a client's open items | S–M | sonnet | Nice | P23 | `ExceptionReviewScreen`, `reviewSheetNav` | Firoz's suggestion, not a bug. | todo |

**MVP cut line.** Everything above is planned for the January launch. Below runs only if usage allows after Wave 5 and the full device pass.

## Wave 6 · only if usage allows (web only → staging deploys)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 31 | [TWL-1](TW-LAT/TWL-1.md) | Home paints each section as it lands; polling backs off | M | sonnet | Nice | — | `useHomeSections`, `HomePage` | After P13/P15 the slow sections are fast, so this matters less. | todo |
| 32 | [TWL-5](TW-LAT/TWL-5.md) | Check-ins Reviewed tab: one call instead of one per client | S | sonnet | Nice | — | `CheckinsPage` | Cheap; less-used tab. | todo |
| 33 | [TWF2-4a](TWF-2/TWF2-4.md) | Buttons audit: header, Overview, Clients | M | sonnet | Nice | P1, P14, P16, P17 | see split table | Polish; no broken behaviour. | todo |
| 34 | [TWF2-4b](TWF-2/TWF2-4.md) | Buttons audit: Plan and Activity | M | sonnet | Nice | P33 | see split table | Polish. | todo |
| 35 | [TWL-10a](TW-LAT/TWL-10a.md) | API: activity items carry meal name and compliance | S | sonnet | Nice | — | API `workspaces.ts`, contracts `workspace.ts` | Activity N+1. | todo |
| 36 | [TWL-10b](TW-LAT/TWL-10b.md) | Activity meal rows use embedded data | S | sonnet | Nice | P1, P35 | `ClientActivityPage` | Completes P35. | todo |
| 37 | [TWL-16](TW-LAT/TWL-16.md) | Route-level code splitting | S | sonnet | Nice | — | `App.tsx`, `vite.config.ts` | Cold-load only. | todo |

## Parked / post-MVP (do not start)
- **AI integration:** parked by Firoz on 1 Dec 2026. No task files on `main`.
- **LIB-MICRO-1** micronutrients: pending Firoz's scope and D-W14-54; not tiny (api + web + contracts).
- **TW-LAT rest:** TWL-4 (opus), TWL-6, TWL-7, TWL-8, TWL-11, TWL-12, TWL-13a (opus), TWL-13b, TWL-14, TWL-15, TWL-17 (shares the signing helper with MVPF-2), TWL-M1 (mobile, needs a build). Cache and realtime rework is too big for Claude Pro before launch.
- **Follow-ups:** F-MFX1-1 trainer client Progress, F-MFX1-2 mobile batch resolve, F-MFX1-3 real check-in photo uploads, F-MFX2-1 leftover v2 indigo, F-TWF2-1 legacy Button migration, F-TWF2-2 shared Select, F-TWF2-3 trainer-web error reporting, remaining W14 small follow-ups (Duplicated notice on refresh, Archive confirm Esc, intake double-tap ✕, rest-day e2e drift).
- **QA harness** (not product work; FitBud UI decides): open PR [#641](https://github.com/thefitbud/thefitbud/pull/641) (Maestro sign-in helper; device checks fail at the same steps as `main`), launch smoke after 00:00 IST, Android sign-in read-back flake, journeys branch `claude/qa-device-journeys`. Device checks are not required checks; agents never wait on them.

## Not agent work (ops, no Claude usage)
- **FitBud Tech, now:** the five staging push checks in [MFX-12](MFX-1/MFX-12.md) ("What FitBud Tech should check"), so P22 can tell code from config.
- **FitBud Tech, now (read-only):** TW-LAT gap 10 step (a), check `cf-placement` on a signed-in staging request from India ([TW-LAT/OPEN-QUESTIONS.md](TW-LAT/OPEN-QUESTIONS.md)). Likely the biggest single latency lever.
- **End of each wave:** FitBud UI queues the staging EAS build (mobile waves) and asks FitBud Tech for staging API / trainer-web deploys, then does the device pass.

## Waiting on Firoz
- **D-MFX2-3** (P12): overdue counts from the trainer's planned time + N hours (recommended), or from midnight.
- Defaults are used unless Firoz says otherwise: TWF-2 README Q1–Q3 (Clients row stays Primary, centred Modal, header primary stays), MFX-1 OPEN-QUESTIONS Q1–Q3 (no client Progress, no mobile batch resolve, honest photo control if no upload path).
