# DPF: device-pass and phone fixes (Wave 8)

Written by FitBud UI on 10 Dec 2026 against `main` at `b5ef3b3c`. Sources: the full device pass on `b75a5323` (Android F0x to F3x, partial iOS) and Firoz's phone findings on iOS build 9 and Android build 11 (10 Dec 2026). Wave 8 in [PRIORITY.md](../PRIORITY.md) runs these nine tasks (DPF-8 and DPF-9 added later on 10 Dec 2026 from Firoz's lock-screen and check-in findings). Wave 7 there is the earlier follow-up wave and is done; this wave is the "wave 7" Firoz asked for in chat.

## Tasks
| ID | What | Class | Size |
|---|---|---|---|
| [DPF-1](DPF-1.md) | Two screens showed raw error text: the Nudge sheet and the sign-in code screen | product bug | S |
| [DPF-2](DPF-2.md) | Meal plan: tab bar did nothing and highlighted the wrong tab | product bug | S |
| [DPF-3](DPF-3.md) | Diet: every meal stays editable; meal cards expand and collapse | product bug and small design | M |
| [DPF-4](DPF-4.md) | Check-in weight starts at the last value | product bug | S |
| [DPF-5](DPF-5.md) | Android workout notification on the lock screen | product bug | S |
| [DPF-6](DPF-6.md) | Maestro flow drift: F10, F10b, F10c, F11, F15, F22, F24 | flows only | S–M |
| [DPF-7](DPF-7.md) | Seed and timing hardening, light-theme default for dispatches | flows and harness | M |
| [DPF-8](DPF-8.md) | Live workout on the lock screen: opaque dark card, checkbox to log the set, no Open button (iOS and Android) | design and product | M |
| [DPF-9](DPF-9.md) | Check-in Photos tiles take a real photo (Take photo / Choose from library) | product bug and small design | M |

## Decisions
- **D-DPF-1** (FitBud UI, 10 Dec 2026, small design call, recorded not asked): a Diet meal card is an accordion. Tapping the card's main row opens or closes it. Default state: logged meals closed (summary row only), the next unlogged meal whose window has opened open, everything else closed. Open state is kept while the screen is on; logging a meal closes it and opens the next unlogged one. A logged card, when open, carries the inline Edit, Add photo and "Editable until" lines the latest-logged card has today, for every logged meal, not only the latest. The existing `LoggedMealSheet` stays for locked entries and details.
- **D-DPF-2** (FitBud UI, 10 Dec 2026): pressing any tab on the trainee tab bar closes every tab-level overlay (Meal plan, the unavailable-link screen) and shows that tab, the same tab included. Back and the header back are unchanged.
- **D-DPF-3** (FitBud UI, 10 Dec 2026, replaces the hint-only rule of D-W6-34 for the weight field): the check-in weight field is filled with the last weight, and the steppers move from there. It counts as an answer, like any value the trainee leaves unchanged, and the trainee can still edit it. No previous weight: the field stays empty and the steppers start at 70 as now.
- **D-DPF-4** (FitBud UI, 10 Dec 2026): a request the API could not process never reaches a user screen as a code or a technical string. Friendly copy plus a retry; the code goes to Sentry.
- **D-DPF-5** (FitBud UI, 10 Dec 2026): the device pass runs light only by default. Dark is a separate dispatch of the changed flows (one DB per job, so the light run spends seed state the dark run needs).

- **D-DPF-6** (FitBud UI, 10 Dec 2026, from Firoz's Hevy comparison): the live workout on the lock screen is an opaque dark card, the dark-theme `card` token `#1A1A20`, in light and dark system appearance alike, with the system rounded corners, so it has a clean edge on any wallpaper. iOS uses `activityBackgroundTint`; Android draws a rounded dark background on its custom view. Rest views get the same card.
- **D-DPF-7** (FitBud UI, 10 Dec 2026): layout like Hevy on both platforms: a header row (FitBud icon + workout name, elapsed timer right); the exercise name with "Set X of Y" underneath in secondary grey; a bottom row with the load about to be logged on the left and a ~44 pt grey rounded-square checkbox with a white check on the right. The "Last / Target" line, the "Set N logged" line and the coral set-progress line go.
- **D-DPF-8** (FitBud UI, 10 Dec 2026): no separate Open button. Tapping the card body opens the live workout; the checkbox logs the set through the existing `LogSetIntent` / `ACTION_LOG_SET`, with today's Log behaviour. Rest views lose their Open button too; Skip rest stays.
- **D-DPF-9** (FitBud UI, 10 Dec 2026): no exercise thumbnail. The Live Activity and notification state carry no image, and the exercise drawings are server-side only; adding one is a later follow-up.
- **D-DPF-10** (FitBud UI, 10 Dec 2026): Android draws its own header inside the custom view (no `DecoratedCustomViewStyle` for the set view) and adds a custom collapsed view, so the lock screen shows the card. No foreground service.
- **D-DPF-11** (FitBud UI, 10 Dec 2026): no brand purple on these surfaces; the checkbox is neutral grey with a white check.
- **D-DPF-12** (FitBud UI, 10 Dec 2026, replaces D-MFX1-12 for the check-in photo tiles): tapping Front / Side / Back opens the native action sheet Take photo / Choose from library / Cancel; the tile then shows the thumbnail with remove or replace. The stored answer stays `"noted"`. The photo is uploaded with the existing files flow as `checkin_photo` linked to the check-in (`domainEntityType: "checkin"`), so the coach's review shows it. Per-slot labels on the coach side stay parked as F-MFX1-3. Photos stay optional. Empty-tile copy "Add photo".
- **D-DPF-13** (FitBud UI, 10 Dec 2026, proposed): broaden the iOS camera and photo-library usage strings from "…photo of your meal for your coach" to "…photo for your coach". Needs a new build.

## Out of scope (all DPF tasks)
- No typography or font-size change. A refinement wave comes later, after these fixes and a device pass.
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; first names only; dates like "Wed 21 Oct".
- Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec. Do not compare against the mocks.
- Working rules: no remote or deploy commands; no secrets, tester emails or personal addresses in files; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run; qa-scripts never becomes a required check.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed in the task.

## Stop conditions (all DPF tasks)
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-DPF-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR and ends. It never polls CI, never runs its own review loop, never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against the task file, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then it posts "ready for device run" with the SHA and flows.

## Not in this wave (parked, see PRIORITY.md)
- A harness retry for flows that hit a dropped local API request (iOS "Network connection lost").
- Sharding the device workflow across jobs.
- A foreground service for the Android workout notification (needs a Play declaration, a product decision).
