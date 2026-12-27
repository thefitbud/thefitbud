# MVP priority queue (FitBud UI, 1 Dec 2026)

**This is the one work queue until the MVP launch (first week of January 2027).** AI integration is parked. Order: make the device runs trustworthy (and fix the placement config), then fix bugs, then refine the UI. Written against `main` at `35e9974a`. Rules for running it: [AGENTS.md](../../AGENTS.md) "Usage on Claude Pro".

## How to use this file
- **One Claude session per wave.** Firoz starts it with the wave prompt (`WAVE = N`). The session is a light coordinator: it runs each row of that wave in order, each in a **fresh sub-agent** that gets only its task file, and each PR gets a **fresh small reviewer** sub-agent. The session ends after the wave with **ready for device run**.
- Rows run one at a time. A row marked `∥` may run at the same time as the next row: both are S and their files don't overlap. That's the only parallelism allowed on Claude Pro.
- **⛔ waiting / ⛔ gate** means the row needs a decision, a check or a measurement from outside. Skip it and never wait. When FitBud UI clears the flag, the row runs first in the next wave session.
- Each row's PR sets its Status to `done (#713)`. If work is left, the Status is `partial (#PR): <one line>`. If the session stops partway, re-running the same wave prompt resumes at the first row that isn't `done`.
- At the end of the wave, FitBud UI queues the build or deploy and does the device pass. The next wave starts after that.
- The Model column is for the implementer sub-agent. Reviewers are a small **Sonnet** sub-agent unless the row says otherwise.

Scoring: **Quality** = user-visible severity, trust and data correctness, looks shippable. **Effort** = S / M / L (token cost). **MVP** = Blocker, Needed, Nice, Post-MVP.

## Why QA goes first
Every wave ends with a device run, and today that run can't be trusted:
- The launch smoke fails on both platforms after 00:00 IST.
- Android sign-in is flaky.
- Four flows fail on `main`.
- An iOS banner hold causes about a third of the iOS failures.

Without Wave 0, each device pass would come back red, and each red row would cost tokens to triage. The QA tasks touch only Maestro flows, harness tests and one small app file. Evidence: [QA-FIX/README.md](QA-FIX/README.md). PR #641 is finished and merged as QA-1, not closed. TWL-0 runs alongside QA-1 because it's a one-line config change that speeds up every screen, and its staging deploy fits the end of Wave 0.

## Where latency sits (TW-LAT)
| When | Tasks | Why there |
|---|---|---|
| Wave 0 | **TWL-0** placement (S), ∥ with QA-1 | FitBud Tech found `remote-MRS` (Marseille) while D1 is in Singapore. Pinning to `aws:ap-southeast-1` should cut every D1 trip, which helps every screen on web and mobile. |
| End of Wave 0 | **Measure after placement** (FitBud Tech, read-only) | Re-measure the audited calls on staging: Home sections (re-engagement, subscriptions attention), `/templates/:id`, check-in review-context, `/exceptions/attention`, exercise drawings. FitBud UI then keeps or demotes the gated rows. |
| Wave 2 | TWL-2 (M, includes TWL-3 (S)), TWL-3 bundled into TWL-2; gate cleared (re-measure 2 Dec) | Cleared on the 2 Dec re-measure. They ride the API deploy MFX-2-1b needs anyway. |
| Wave 3 | TWL-9a, TWL-9b (S, ungated); TWL-17 (S, gate cleared) | Request counts in the browser don't improve with placement. |
| Wave 6 (if usage allows) | TWL-1, TWL-5, TWL-10a, TWL-10b, TWL-16 | Smaller wins; re-check after the re-measure. |
| Post-MVP | TWL-4, 6, 7, 8, 11, 12, 13a, 13b, 14, 15, M1 | Cache and realtime rework: M or Opus, and touches many files. |

## Wave 0 · QA gate and placement → staging API deploy (TWL-0); FitBud UI runs launch and the journeys on `main` as the new baseline; FitBud Tech re-measures latency
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 ∥ | [TWL-0](TW-LAT/TWL-0.md) | Staging API pinned to `aws:ap-southeast-1`, next to its Singapore D1 | S | haiku + sonnet reviewer | Needed | — | `apps/api/wrangler.toml` `[env.staging.placement]` | **Biggest cheap latency win:** the Worker runs in Marseille (`remote-MRS`) while D1 is in Singapore, so every D1 trip on every screen (web and mobile) pays for it. One config line. Firoz approved FitBud Tech making the change and the staging deploy (1 Dec 2026). | owner (FitBud Tech) |
| 2 | [QA-1](QA-FIX/QA-1.md) | PR #641 merged: every flow signs in through one helper | S | haiku + sonnet reviewer | Blocker (for testing) | — | `.maestro` sign-in flows | Already built and green apart from the known `main` failures. QA-3 builds on it. | done (#641) |
| 3 | [QA-2](QA-FIX/QA-2.md) | Launch smoke passes at any hour | M | sonnet | Blocker (for testing) | P2 | `device/launch/*` only | `launch` fails on both platforms in every run after 00:00 IST, and it runs in every device pass. | done (#647) |
| 4 | [QA-3](QA-FIX/QA-3.md) | Android typed email always sticks | M | sonnet | Blocker (for testing) | P2 | `common/enter-email.yaml`, maybe `SignInScreen` | Nearly every flow starts with sign-in, and the flake fails PR runs at random. | done (#648) |
| 5 | [QA-4](QA-FIX/QA-4.md) | F17, z12-29/1, z12-36/2, F30 pass on `main` (or app bugs named) | M | sonnet | Needed | P2 | those 4 flow files | They fail on `main` today. z12-36/2 is the Today / Diet journey Wave 2 changes. | done (#649) |
| 6 | [QA-5](QA-FIX/QA-5.md) | iOS banner hold capped; drain by testID | S | sonnet | Needed | P3 | `noticeQueue.ts`, two `common/wait-*` files | Caused 4 of 13 iOS device-gate failures. The fix is already on an unmerged branch. | done (#650) |

## Wave 1 · blockers, notifications and cheap wins → Firoz's Firebase step, then staging build 8 + trainer-web deploy (#640) + API deploy (MFX-12)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| — | **Owner step (Firoz), before build 8** | Add the Android Firebase config: `eas env:create --name GOOGLE_SERVICES_JSON --type file --environment preview --visibility secret` | — | — | Blocker | — | EAS `preview` environment (no repo change) | Builds 3–7 shipped without Firebase config, so Android never received a push. Build 8 must carry it. Not agent work. | owner |
| 7 | [PR #640 TWF-1](https://github.com/thefitbud/thefitbud/pull/640) | Trainer web quick fixes merged | S | haiku (update branch) + sonnet reviewer | Needed | — | trainer-web shell, Clients, Activity | Finished work waiting on a review. Unblocks TWF-2 and several TW-LAT tasks. Review against `docs/tasks/TWF-1/` on the PR branch. | done (#640) |
| 8 | [MFX-8](MFX-1/MFX-8.md) | Meal plan no longer freezes the app; header below the status bar | M | sonnet | Blocker | — | `AssignedMealPlanScreen`, `TraineeShell` `tabbedOverlay` | A freeze that needs a force-quit is the worst product bug. | partial (#651): header safe-area and theme fixed; freeze cause not found, needs device run (suspects: PushedScreen edge-swipe GestureDetector, tab bar mounted under tabbed overlay) |
| 9 | [MFX-12](MFX-1/MFX-12.md) | Push code fixes: foreground reads `notificationType`, `MismatchSenderId` handled, registration failures reach Sentry | S–M | sonnet | Blocker | — | `notifications/foregroundHandler`, `register`, API `expo-push.ts` | **Moved up and re-scoped:** FitBud Tech found the root causes (missing Android Firebase config; one iPhone switching accounts). Only three small code fixes are left, and they ride build 8 with the config fix. Notifications are MVP-critical. Device pass: one phone per account. | done (#652) |
| 10 | [MFX-6a](MFX-1/MFX-6.md) | Reopening a sent check-in shows Sent; "Sending…" can't stick | M | sonnet | Blocker | — | `CheckinScreen.tsx` | Raw server text and a stuck send hurt trust. Unblocks MFX-7. | done (#653) |
| 11 ∥ | [MFX-4](MFX-1/MFX-4.md) | iOS Steps stays Connected after relaunch | S | sonnet | Needed | — | `steps/*`, `syncController` | Cheap. Reconnecting on every launch looks broken. | done (#654) |
| 12 | [MFX-3](MFX-1/MFX-3.md) | Progress graph updates at once; odd weights bounded | S | sonnet | Needed | — | `ProgressTab` | Cheap. Stale progress looks like lost data. | done (#655) |
| 13 | [MFX-2-2](MFX-2/MFX-2-2.md) | Rest timer clears after the last set and on Finish / Discard | M | sonnet | Needed | — | `ActiveWorkoutScreen` (never `WorkoutTab.tsx`) | Firoz hit it; it happens in every workout. | done (#656) |

## Wave 2 · Today and Diet correctness → staging build 9 + staging API deploy
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 14 | [MFX-2](MFX-1/MFX-2.md) | Today: one workout card, chips open Workout / Meals, title aligned | M | sonnet | Blocker | — | `TodayTab`, `today/*`, `nextUp.ts` | The home screen shows a finished workout twice. Unblocks MFX-2-1. | done (#658) |
| 15 | [MFX-5](MFX-1/MFX-5.md) | Diet: edit and photo on any logged meal; meals collapse on return | M | sonnet | Needed | — | `DietTab`, `LoggedMealSheet` | Logging is the core loop. Unblocks MFX-2-1. | done (#659) |
| 16 | [MFX-2-1a](MFX-2/MFX-2-1.md) | Every meal card shows the planned time, never 12:00 am | M | sonnet | Blocker | P14, P15 | `DietTab`, `TodayTab`, meal sheets, `mealTime.ts` | Every meal reads 12:00 am. Obvious to every tester. | done (#660) |
| 17 | [MFX-2-1b](MFX-2/MFX-2-1.md) | Due / Overdue follow the planned time; window = planned time + confirmation hours | M | sonnet | Blocker | P16 | `nextUp.ts`, `core/timezone`, API `assignment-schedule`, `meal-times-update` | Every unlogged meal turns Overdue after 6 am, which also feeds trainer attention. D-MFX2-3 confirmed by Firoz on 1 Dec 2026. | done (#661) |
| 18 | [MFX-7](MFX-1/MFX-7.md) | Sync page: one row per check-in action, no raw server errors | M | sonnet | Needed | P10 | `sync/engine`, `outboxCopy`, `SyncStatusScreen` | Raw error text breaks a product rule; duplicate rows look like data loss. | done (#662) |
| 19 | [TWL-3](TW-LAT/TWL-3.md) | Subscriptions attention in 1–2 D1 trips (was ~3.3 s) | S | sonnet | Needed | — | API `subscriptions.ts` | S, API only. The N+1 grows with each client, even with fast D1 trips. Rides this wave's API deploy. Gate cleared on re-measure, 2 Dec. Bundled into TWL-2 (one PR). | done (#663) |
| 20 | [TWL-2](TW-LAT/TWL-2.md) | Re-engagement candidates in 1–2 D1 trips (was 6–7 s) | M | sonnet | Needed | — | API `responsiveness.ts`, `notifications.ts` | Was the slowest call on Home (2 trips per active client). Rides this wave's API deploy. Gate cleared on re-measure, 2 Dec. Includes TWL-3 (one PR). | done (#663) |

## Follow-ups from device runs
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| — | DEV-FLOWS (no task file yet; a planner writes one) | F03/F04/F05 device journeys stand alone: a workout session left in progress by an earlier flow (F06 part 1 failing and leaving the workout minimised, run 46930150446) makes `Log workout\|Start workout` not found, and F04 fails `assertNotVisible` on a skipped set. Start each workout journey from a clean state (`clearState` or end the session first); verify after the F06 fix | S | sonnet | Needed | F06 flow fix | `.maestro/flows/v3/F03-first-workout.yaml`, `F04-plan-deviation.yaml`, `F05-exercise-detail-rest.yaml` | The failures are in the flows, not the app, and hide real results behind leftover state. | todo |

## Wave 3 · trainer web fixes → staging API + trainer-web deploy (no mobile build)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 21 ∥ | [TWF2-1](TWF-2/TWF2-1.md) | Resolve several: a clear "Select all" button | S | sonnet | Needed | P7 | `BulkPanel`, `side-panel.css` | Cheap; Firoz's item. | done (#669) |
| 22 | [MVPF-2](MVP-FIX/MVPF-2.md) | Signed file URLs compare signatures in constant time | S | sonnet | Needed | — | API `lib/files.ts` | Tiny security fix before real users. | done (#670) |
| 23 | [TWF2-2](TWF-2/TWF2-2.md) | Client Overview: one exceptions summary row with Review | M | sonnet | Needed | P7 | `ClientOverviewPage` attention section | Firoz's item; the most-used trainer page. | done (#671) |
| 24 | [TWF2-3](TWF-2/TWF2-3.md) | Add note and Reminders details open in the shared Modal | M | sonnet | Needed | P23 | `WorkspaceModals`, `NoteComposer`, `ResponsivenessPanel`, `ClientOverviewPage` side cards | Today these open broken, raw sidebars. | done (#672) |
| 25 ∥ | [MVPF-1](MVP-FIX/MVPF-1.md) | Review panel shows the right day when a window ends after midnight | S | sonnet | Needed | — | `ExceptionDrawer.tsx` `windowLine` | More frequent now that P17 moves window ends past midnight. | done (#673) |
| 26 | [TWL-9a](TW-LAT/TWL-9a.md) | API: template list items carry a structure summary | S | sonnet | Needed | — | API `templates.ts`, contracts `template.ts` (additive) | The Templates hub fires 72–105 browser requests per visit. Fast D1 doesn't fix a request count, so this stays ungated. | done (#674) |
| 27 | [TWL-9b](TW-LAT/TWL-9b.md) | Templates hub uses the summary; clients load only on "Use template" | S | sonnet | Needed | P26 | `TemplatesHub` | Completes P26. | done (#675) |
| 28 | [TWL-17](TW-LAT/TWL-17.md) | Exercise drawings skip the D1 lookup and are edge-cached | S | sonnet | Nice | P22 (same signing helper) | API `library-media.ts`, signing helper | Cheap; ~600 ms per drawing, partly the D1 lookup. Gate cleared on re-measure, 2 Dec. | done (#677) |

## Wave 4 · trainer polish → staging build 10
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 29 ∥ | [MFX-9a](MFX-1/MFX-9.md) | Resolve from client details: no "?" avatar | S | sonnet | Needed | — | `ExceptionReviewScreen`, `TrainerShell` props, `ClientStatusScreen` | Cheap; looks broken today. | done (#678) |
| 30 | [MFX-10](MFX-1/MFX-10.md) | Trainer Profile typography on shared components | S | sonnet | Nice | — | `TrainerProfileScreen` | Cheap polish. | done (#679) |
| 31 ∥ | [MFX-11](MFX-1/MFX-11.md) | Check-in review loading is a skeleton, not a "?" header | S | sonnet | Needed | — | `CheckinReviewScreen` | Cheap; same "?" bug family as P29. | done (#680) |
| 32 | [MFX-13](MFX-1/MFX-13.md) | Workout tab offline copy shown once, in context | S | sonnet | Nice | — | `WorkoutTab` | Cheap copy fix. | done (#681) |
| 33 | [MFX-2-3](MFX-2/MFX-2-3.md) | Target legend stops naming a colour | S | haiku (sonnet if tests fight back) | Nice | P13 (shares a test file) | `LogParts` `TargetLegend` | Copy only. | done (#682) |

## Wave 5 · looks shippable → staging build 11
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 34 | [MFX-1](MFX-1/MFX-1.md) | Dark mode follows the system on iOS; listed screens opt in | M | sonnet | Needed | P8 | `app.json`, the 5 screens named in the scope cap | Every dark-mode tester sees it. Later than the bugs because nothing breaks in light mode. | done (#684) |
| 35 | [MFX-6b](MFX-1/MFX-6.md) | Check-in review: one primary; wizard steps grouped right | S–M | sonnet | Needed | P10 | `CheckinScreen.tsx` | UX clean-up after the trust fix in P10. | done (#685) |
| 36 | [MFX-6c](MFX-1/MFX-6.md) | Photo tiles: real photo if an upload path exists, else an honest "Noted" control | S | sonnet | Needed | P35 | `CheckinScreen.tsx` | A fake photo button misleads; the honest version is cheap. | done (#686) |
| 37 | [MFX-9b](MFX-1/MFX-9.md) | Next / previous between a client's open items | S–M | sonnet | Nice | P29 | `ExceptionReviewScreen`, `reviewSheetNav` | Firoz's suggestion, not a bug. | done (#687) |

**MVP cut line.** Everything above is planned for the January launch. Below runs only if usage allows after Wave 5 and the full device pass.

## Wave 6 · only if usage allows (web only → staging deploys)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 38 | [TWL-1](TW-LAT/TWL-1.md) | Home paints each section as it lands; polling backs off | M | sonnet | Nice | — | `useHomeSections`, `HomePage` | Matters less once TWL-0 lands and the slow Home calls are fast. Re-check against the placement re-measure. | done (#689): loading part; polling backoff is post-MVP, see Parked follow-ups |
| 39 | [TWL-5](TW-LAT/TWL-5.md) | Check-ins Reviewed tab: one call instead of one per client | S | sonnet | Nice | — | `CheckinsPage` | Cheap; a less-used tab. | done (#690) |
| 40 | [TWF2-4a](TWF-2/TWF2-4.md) | Buttons audit: header, Overview, Clients | M | sonnet | Nice | P7, P21, P23, P24 | see the split table | Polish; nothing is broken. | done (#691) |
| 41 | [TWF2-4b](TWF-2/TWF2-4.md) | Buttons audit: Plan and Activity | M | sonnet | Nice | P40 | see the split table | Polish. | done (#692) |
| 42 | [TWL-10a](TW-LAT/TWL-10a.md) | API: activity items carry meal name and compliance | S | sonnet | Nice | — | API `workspaces.ts`, contracts `workspace.ts` | Activity N+1. | done (#697) |
| 43 | [TWL-10b](TW-LAT/TWL-10b.md) | Activity meal rows use embedded data | S | sonnet | Nice | P7, P42 | `ClientActivityPage` | Completes P42. | done (#698) |
| 44 | [TWL-16](TW-LAT/TWL-16.md) | Route-level code splitting | S | sonnet | Nice | — | `App.tsx`, `vite.config.ts` | Affects cold load only. | done (#694): entry target relaxed to 550 kB raw (Firoz/FitBud UI, 9 Dec 2026), keeps D-TWLAT-10 eager tabs; entry is 539 kB, no more splitting |

## Wave 7 · follow-up fixes from review notes (FitBud UI asked for them on 9 Dec 2026; no task files, one PR each) → staging build + deploys with the next wave
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 45 | TWL-9a follow-up | `GET /templates` omits `structureSummary` for a malformed row instead of 500 | S | sonnet | Needed | — | API `templates.ts` | A bad row would blank the whole Templates hub. | done (#699) |
| 46 | TWL-17 follow-up | Exercise-media signed subject validates the id (UUID) and key shape | S | sonnet | Needed | — | API `library-media.ts`, `libraries.ts` | Closes a subject-ambiguity risk. | done (#700) |
| 47 | TWF2-3 follow-up | `useDialog` no longer steals focus on parent re-render | S | sonnet | Needed | — | `ui/useDialog.ts` | Typing in the note field lost focus. | done (#701) |
| 48 | MFX-11 follow-up | Check-in review loads once; Try again after any failed load | S | sonnet | Needed | — | `CheckinReviewScreen` | Duplicate fetch and a dead end on failure. | done (#702) |
| 49 | Flaky test | IntakeScreen layout test no longer races the Pressable handler | S | sonnet | Needed | — | `IntakeScreen.layout.render.test.tsx` | Random red `ci` on mobile PRs. | done (#703) |

## Wave 8 · device-pass and phone fixes (FitBud UI, 10 Dec 2026; the "wave 7" Firoz asked for in chat; task files in [DPF](DPF/README.md)) → staging build + staging API deploy (DPF-1)
| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 50 ∥ | [DPF-1](DPF/DPF-1.md) | No raw error text: Nudge sheet "Activity not found." and sign-in "code 500" | S | sonnet | Blocker | — | API `notifications.ts` (nudge message), `NudgeSheet`, `ClientStatusScreen` (`startNudge`), `verifyCodeError.ts` | Standing rule: no technical text on a screen. | done (#706) |
| 51 | [DPF-2](DPF/DPF-2.md) | Meal plan: tab bar switches tabs and highlights the right one | S | sonnet | Blocker | — | `TraineeShell.tsx`; new flow `F34` | Firoz's phone finding: tabs dead on a page. | done (#707) |
| 52 | [DPF-3](DPF/DPF-3.md) | Diet: every meal stays editable; meal cards open and close | M | sonnet | Blocker | — | `DietTab.tsx` (+ `mealActions.ts` / `LoggedMealSheet` if the cause is there); new flow `F35` | Firoz's phone finding: earlier meals can't be edited. | done (#708) |
| 53 ∥ | [DPF-4](DPF/DPF-4.md) | Check-in weight starts at the last value | S | sonnet | Needed | — | `CheckinScreen.tsx`, `F11` step 1 | Firoz's phone finding; matches Progress's Log weight. | done (#709) |
| 54 | [DPF-5](DPF/DPF-5.md) | Android workout notification on the lock screen (fresh public channel) | S | sonnet | Needed | — | `targets/android/WorkoutSetNotification.kt`, `app.config.test.ts` | Firoz's phone finding; needs a new Android build and a phone check. | done (#710) |
| 55 | [DPF-6](DPF/DPF-6.md) | Maestro flow drift: F10, F10b, F10c, F11, F15, F22, F24 | S | sonnet | Needed | P52, P53 (F10 heading, F11) | `.maestro` flows only | Makes the next full device pass trustworthy. | done (#712) |
| 56 | [DPF-7](DPF/DPF-7.md) | Seed and timing hardening (F20, F21, F25, F28, F04, F05, F33); light-theme default | M | sonnet | Needed | P50, P55 | `.maestro` flows, `device.yml` `themes` default, QA README | Same, plus a pass that fits the job time limits. | done (#713) |
| 57 | [DPF-8](DPF/DPF-8.md) | Live workout on the lock screen: opaque dark card with a clean edge, Hevy-style rows, grey checkbox logs the set, no Open button (iOS Live Activity and Android notification) | M | sonnet | Needed | P54 | iOS `FitBudLiveActivity.swift`; Android `targets/android/WorkoutSetNotification.kt` (after DPF-5), `fitbud_workout_set.xml`, colours/drawables, `app.config.test.ts` | Firoz's Hevy comparison (10 Dec 2026). Needs new iOS and Android builds and a manual lock-screen check. | done (#714) |
| 58 ∥ | [DPF-9](DPF/DPF-9.md) | Check-in Photos tiles take a real photo: Take photo / Choose from library, thumbnail, remove or replace | M | sonnet | Needed | P53 | `CheckinScreen.tsx` (photo tiles; DPF-4 owns the weight field), its tests; reuses `mealActions.ts` picker/upload | Firoz's iOS staging finding (10 Dec 2026): tiles do nothing when tapped. | done (#715) |

Notes for the coordinator:
- Rows 50+51 and 53+54 are the only pairs that may run together (S, disjoint files). Everything else one at a time.
- Rows 52 and 55 and 56 each get a fresh implementer; DPF-3 is the one row that may need a second fix round.
- After row 54 merges, FitBud UI queues one Android build for the lock-screen check. Never dispatch it from here.
- Rows 57 and 58 were added on 10 Dec 2026 from Firoz's lock-screen comparison with Hevy and his check-in photo finding. Row 57 waits for row 54 (same Android file) and can run alongside row 58. Row 58 waits for row 53 (same screen). Both need a manual device check; row 57 needs new iOS and Android builds.

## Wave 9 · steps history and charts for the client (Firoz, 27 Dec 2026) → API deploy + staging build
One task file, three PRs, one after the other: [MFX-1/F-MFX1-7.md](MFX-1/F-MFX1-7.md). It ends with a prompt to start.

| P | Task | Outcome | Size | Model | MVP | Depends on | Files (overlap) | Why this rank | Status |
|---|---|---|---|---|---|---|---|---|---|
| 59 | [F-MFX1-7 A](MFX-1/F-MFX1-7.md) | Today shows steps on past days, also those spent signed out | S–M | sonnet | Needed | — | API `me-steps.ts`, contracts, api-client, `TodayTab.tsx`, `TodaySummaryCard.tsx` | Firoz's finding: past days always read "—" although the server has the steps. | done (#734) |
| 60 | [F-MFX1-7 B](MFX-1/F-MFX1-7.md) | Up to 30 days of steps after a gap; privacy policy says so | S–M | sonnet | Needed | — | `lib/health/**`, `privacy.md`, `legal-agreements.ts` | Best merged before the agreement screens reach real people, so they agree once. | done (#735) |
| 61 | [F-MFX1-7 C](MFX-1/F-MFX1-7.md) | Client's Progress: workouts by week, exercise progress and daily steps as charts | M | sonnet | Needed | P59 | `components/progress/**`, both `ProgressTab.tsx` | Same charts the coach already sees. | done (#738) |

## Parked / post-MVP (do not start)
- **AI integration:** parked by Firoz on 1 Dec 2026. No task files on `main`.
- **LIB-MICRO-1** micronutrients: pending Firoz's scope and D-W14-54. Not tiny (api + web + contracts).
- **TW-LAT rest:** see "Where latency sits".
- **Follow-ups:**
  - **Device pass tooling (FitBud UI, 10 Dec 2026), not MVP:** retry a flow once when the local API log shows "Network connection lost" inside its time window (a dropped request on the runner reads as a product failure; today `infra-retry.mjs` is Android-only and adb-only); shard the device workflow across jobs per platform. DPF-7 only changes the `themes` default and adds chunking guidance.
  - **Android lock screen, product decision for Firoz (10 Dec 2026):** a foreground service for the live workout notification needs a Play health-service declaration (D-W14-12). Only if DPF-5's fresh channel and the phone's settings do not fix the lock screen.
  - **Not MVP (FitBud UI, 9 Dec 2026), TWL-1 polling backoff (D-TWLAT-6):** the Home poll stays at 45 s. Needs an optional `onOpen` on `subscribeRealtime` and a connection-status signal, then an attention-only 2 min poll while a socket is open and a 30 s focus throttle. Owns `packages/api-client/src/index.ts`, `apps/trainer-web/src/realtime/useRealtimeHints.ts` and `useHomeSections`.
  - Mobile: F-MFX1-1 trainer client Progress, F-MFX1-3 real check-in photo uploads, F-MFX2-1 leftover v2 indigo.
  - Trainer web: F-TWF2-1 legacy Button migration, F-TWF2-2 shared Select, F-TWF2-3 trainer-web error reporting.
  - Wave 9 review notes (non-blocking, 27 Dec 2026):
    - F-MFX1-7 A (#734): trainer-web `OnboardingTemplateBuilderPage.test.tsx` ("shows the questions...") is flaky: it waits for test id `screen-TW-24`, which the loading state also has. It failed one `ci` run on #734.
    - F-MFX1-7 A (#734), past-day steps on Today: a cached week can show older values until the re-read answers; moving within a week doesn't re-read, so after midnight yesterday can show a partial total until a sync or refresh; a failed week read retries only on refresh, on sync or after leaving the week. Already there before #734: `TraineeShell`'s today doesn't advance at midnight.
    - F-MFX1-7 C (#738), client Progress, fix first: until the client taps 1W or 1M, the steps chart's range follows the data, so a chart that opened on 1M (nothing in the last 7 days) jumps to 1W when a sync adds a recent day, even after a day was chosen (`StepsChartCard.tsx`).
    - F-MFX1-7 C (#738), client Progress, the rest: the workout and steps answers aren't kept after a log or when a tabbed screen closes, nor saved on the phone, so if Progress remounts both sections are missing until they are read again, and stay missing offline; a client with planned workouts but none finished in 12 weeks doesn't see the consistency card, though the coach does; a failed steps read (also an API without `/me/steps/days`) hides the plain Daily steps row too, and with it that way to the Steps screen; the 1W / 1M segments are 36 pt high, under the 44 pt rule (shared `SegmentedControl`, also on the weight chart).
    - Flaky tests seen on #735, in code it doesn't touch: trainer-web e2e `tw-g-flows.spec.ts` "TW-30 end coaching modal" clicked `/More actions|Open menu/i`, which also matched each coach note's menu once the notes loaded (it failed `main` twice on 26 Dec; fixed in #737). Still open: mobile `ClientStatus.test.tsx` "Remind… offers only unlogged items" and `SyncStatusScreen.render.test.tsx` "Try sending now shows Sending…" press right after the text appears and can lose the press (likely the same stale-handler window as #703); mobile `DietTab.photo.render.test.tsx` "asks nothing when the plan does not want a photo" didn't find "Add photo" (run 52115067365, cause not proven).
  - Wave 8 review notes (non-blocking, 10 Dec 2026):
    - DPF-4: stale comment above `current` in `CheckinScreen.tsx` (~line 430) still says nothing is an answer until a stepper press; the F11 prefill assertions live in the shared `common/z12-46-send-checkin.yaml`.
    - DPF-5: comments in `LiveActivityModule.kt:15` and `liveActivityNative.ts:30,109` still name `workout_live`; `WorkoutSetNotificationTest.kt` assertion changed outside `files_owned`.
    - DPF-6: `.maestro/flows/trainee/settings.yaml` still waits for "Coached by" after Back, if that flow is still run; F11's "Reviewed.*" alternative matches no current copy.
    - DPF-6: F24 taps "Breakfast.*" unconditionally and needs a seeded Breakfast row on its client.
    - DPF-7: the demo plan exercises (`personas.ts` standard plan) carry no instructions, muscles or equipment of their own; "How to do it" depends on the library rows behind `sourceExerciseLibraryItemId`, so F05 can only probe the first three exercises. Proposed follow-up: seed how-to data (outside DPF-7's `files_owned`).
    - DPF-7: F04's skip wait also matches "N of M sets" before the skip, so it does not prove the skip; F05 closes the menu with a scrim tap at 50%,8% and only tries exercises 0 to 2; F20 dark run skips the Rohan sheet when nothing is open.
    - DPF-8: the collapsed Android card is about 120 dp and may be clipped on the lock screen (device check); unused `fitbud_workout_open` string in `strings.xml`; collapsed checkbox is 44 dp vs 48 dp expanded; `AdjustWeightIntent` is now unused (Dynamic Island steppers removed under D-DPF-7).
    - DPF-9 (product, for Firoz): a removed or replaced check-in photo stays linked to the check-in, so the coach can still see it; un-linking needs an API change (no media delete endpoint). Also: no offline photo queue (the tile asks the trainee to add the photo again when back online, coordinator's choice over a "will send later" line with no queue); D-DPF-13 iOS permission strings not changed (`app.config.test.ts` pins them; needs a new build); thumbnail lost after remount; upload payload not asserted in tests.
  - Wave 3 review notes (non-blocking, 8 Dec 2026):
    - TWF2-2: the Overview exceptions row reads "1 item needs attention" while the full list loads or if it fails; the meta line's ellipsis hides text from keyboard and touch users.
    - TWF2-3: the note footer shows a fragment of the last note beneath it; 1024×768 and delete-confirm captures are missing; the nested delete confirm in `NoteComposer` is still a raw `<dialog>`; the shared `ui/Modal` close button is 36 px on desktop.
    - TWL-9b: before the first Use click the Used-by column shows "·" avatars and "N clients" instead of "All clients" (the client directory no longer loads on hub load; D-TWLAT-11 proposed); no busy state while the client directory loads; the Templates hub has no "Load more" past 50 per type.
  - Wave 4 review notes (non-blocking, 8 Dec 2026):
    - MFX-11 (#680): Prettier reflow made the diff noisy (the duplicate fetch and the missing Try again were fixed in #702).
    - MFX-13 (#681): a doc comment sits near `NO_ASSIGNMENTS` instead of beside what it describes; a test comment still says "shared with Today".
  - Wave 5 review notes (non-blocking, 9 Dec 2026):
    - MFX-1 (#684): F-MFX2-1 now concretely means `ClientLogWorkoutScreen`, `ClientLogMealScreen` and `ClientLogMeasurementScreen` (shared `clientlog/meal/LogShell.tsx`, about 60 v2 colour sites), which stay light under system dark; on the device pass check that `OverflowMenu`, `ErrorBanner` and `CoachLogBanner` follow the theme on the two opted-in screens; no `docs/qa/MFX-1/` captures exist.
    - MFX-6b (#685): unkeyed single/multiple choice and yes/no questions also sit on "How was your week" (beyond D-MFX1-13's wording); the "quiet Back/Cancel" part is only provable on device.
    - MFX-6c (#686): F-MFX1-3 real check-in photo uploads needs an API and contract slot-to-asset link first; a generic `checkin_photo` upload target already exists in `files.ts`.
    - MFX-9b (#687): the pager's queue is read once per visit (not refreshed) and the pager hides if the opened id isn't in the list; no Maestro flow covers it.
  - Wave 6 review notes and follow-ups (non-blocking, 9 Dec 2026):
    - TWL-1 polling backoff (D-TWLAT-6): moved to Parked / post-MVP follow-ups below (9 Dec 2026).
    - Home (fix #693): `loading` is now `attention loading && no rows`, so a re-run of the first load (StrictMode, Retry) keeps the rows. After a successful refresh failure with rows on screen the Needs attention tile reads "—" while the rows and inline Retry stay.
    - TWL-5: the Reviewed tab stops paging on the UTC date of the review, so a check-in reviewed within minutes of the trainee's local midnight on the window's first day could be missed; a tab-switch race can let a slower previous load overwrite `items`; the tests don't cover the 14-day stop.
    - TWF2-4a/4b: `.wsh-acts .button-primary.wsh-reactivate` in `styles/workspace.css` (about line 2144) is dead and Reactivate lost its 36 px desktop look; `.pp-part-segment*` in `plan-modals.css` and `.plan-head-actions .button-*` in `plan.css` are dead; `ClientRow.tsx` still uses the legacy Button (README Q1); the AppShell Help dialog still uses raw `button-*`; `AssignPlanModal` and `AssignPartialFailureModal` weren't audited; `Seg` has no `:focus-visible` rule and is 30 px tall on fine pointers; "Make private" in `ClientOverviewPage.tsx` is mis-indented; no before/after captures for 4a or 4b.
    - TWL-16 (partial): entry is 539 kB raw / 148 kB gz against the 450 kB target, which D-TWLAT-10's eager set can't meet; decide to relax to about 550 kB or lazy-load more of the workspace tabs. Per-screen request counts not captured; the chunk-error boundary also catches ordinary render errors; a stale-deploy 404 fails again on Retry until a reload.
  - Wave 7 review notes (non-blocking, 9 Dec 2026):
    - Templates: the strict `parsePlanContentJson` is still used in the copy-from-plan-version, fork-global-template and update-template paths and in `mapPlanVersion`, so a malformed row still returns 500 there (the list path is fixed in #699); a malformed row is omitted from the list silently, with no scrubbed `reportError`.
    - Mobile tests: other render tests that `waitFor(text)` and then press a Pressable right away can hit the same stale-handler window as the IntakeScreen flake (#703); only Close has been seen flaking, so no audit was done.
    - `useDialog` (#701): no tests for the Tab / Shift+Tab trap, backdrop close or `SidePanel`.
    - Check-in review (#702): the new test's `describe` sits between an existing doc comment and the demo-seed describe it belongs to; Try again doesn't set `loading` back to true while retrying (unchanged from #680).
    - TWL-10a/10b: `ActivityRow`, `ActivityDayGroup` and `activityUtils` still read the old assignment shape through the adapter in `ClientActivityPage` (`assignmentFromEmbedded`); move them to read item fields and drop the adapter; the "Load more fetches only new ids" test is missing; request counts are derived, not measured.
  - W14 small follow-ups: Duplicated notice on refresh, Archive confirm Esc, intake double-tap ✕, rest-day e2e drift.
- **QA, later:** move the remaining flows to the any-state Today wait (after QA-2); resume the journeys from branch `claude/qa-device-journeys` (handoff item 3); `api-smoke` expectations; the intermittent iOS "Something went wrong" match; making the device checks required (owner, after a week of green runs).

## Not agent work (ops, no Claude usage)
- **FitBud Tech's checks (1 Dec 2026, done):**
  - placement is `remote-MRS` with D1 in Singapore, so TWL-0 is ready;
  - Android push is broken by the missing EAS `GOOGLE_SERVICES_JSON` (`preview` env); iOS APNs and Expo project id PASS;
  - the iOS inconsistency is one phone switching accounts.
- **Firoz, before build 8:** `eas env:create --name GOOGLE_SERVICES_JSON --type file --environment preview --visibility secret` (the owner row in Wave 1).
- **FitBud Tech, end of Wave 0:** the staging API deploy with TWL-0, then the "measure after placement" re-measure.
- **Device passes for notifications:** one phone per account (trainer and trainee on separate phones). The token goes only to the last signed-in account.
- **End of each wave:** FitBud UI queues the staging EAS build (mobile waves), asks FitBud Tech for staging API / trainer-web deploys, then does the device pass.

## Decisions in effect
- **D-MFX2-3** confirmed by Firoz (1 Dec 2026): overdue counts from the planned meal time + the confirmation window.
- Defaults are used unless Firoz says otherwise:
  - TWF-2 README Q1–Q3: Clients row stays Primary, centred Modal, header primary stays.
  - MFX-1 OPEN-QUESTIONS Q1–Q3: no client Progress, honest photo control if there's no upload path.
