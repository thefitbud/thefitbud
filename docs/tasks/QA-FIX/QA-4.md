---
id: QA-4
title: "Flows that fail on main: F17, z12-29/1, z12-36/2, F30"
batch: QA-FIX
depends_on: [QA-1]
lane: qa
files_owned:
  - apps/mobile/.maestro/flows/v3/F17-role-switch.yaml
  - apps/mobile/.maestro/device/z12-29/1-delete-and-reactivate.yaml
  - apps/mobile/.maestro/device/z12-36/2-trainee-today-diet.yaml
  - apps/mobile/.maestro/flows/v3/F30-trainer-back.yaml
  - docs/qa/QA-4/FINDINGS.md (new, one row per flow)
frames: []
model: sonnet
size: M
---
## Outcome
The four flows pass on `main`'s app, or each remaining failure is shown to be a real app bug, with a one-line report.

## Failing steps and leads (main at `35e9974a`)
| Flow | Fails at | Lead |
|---|---|---|
| F17 | `"Switch role"` on trainer More (run 46368338657) | Trainer `MoreScreen.tsx` has no "Switch role" text (role switch is in the dual-role group). Assert the current label or testID. |
| z12-29/1 | `"How FitBud handles your data."` (46368001937) | `PrivacyScreen` has that subtitle with `testID="privacy"`. Likely a navigation step or a scroll. Assert `id: privacy`. |
| z12-36/2 | `"Something different"` (46368001937) | Exists in `DietTab` / `TodayTab` / `PlannedMealSheet` only for some meal states and days. Pick a meal state the seed guarantees, or use the testID. |
| F30 | `id: client-status` is visible (API 35/36; 46334993241, 46334995655) | Check that `ClientStatusScreen` sets that testID and that the back step lands there. |

## Acceptance criteria
- [ ] For each flow, FINDINGS.md says the cause (stale selector, day-dependent seed state, or app bug) and the fix.
- [ ] Fixes are in the flow files only. Use stable testIDs instead of copy that depends on the day. Don't drop any assertion that checks a real outcome.
- [ ] If an app bug is the cause, leave that step failing, record it in FINDINGS.md and the PR, and don't change app code.
- [ ] PR device smoke with the four flows on `Device flows:` passes them on both platforms, apart from recorded app bugs.

## Do not
- Edit `common/*`, launch flows or app code.
