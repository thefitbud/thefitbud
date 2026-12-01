---
id: QA-2
title: "Launch smoke passes at any hour (launch flows only)"
batch: QA-FIX
depends_on: [QA-1]
lane: qa
files_owned:
  - apps/mobile/.maestro/device/launch/1-trainee-today.yaml, 2-trainer-attention.yaml
  - apps/mobile/.maestro/device/launch/wait-today-any-state.yaml (new, used only by the launch flows)
  - apps/api/src/seed/demo/seed-ist-day-boundary.test.ts (copy from branch `claude/qa-launch-smoke-any-hour`)
  - scripts/qa/maestro-today-any-hour.test.mjs (copy and adapt from that branch), scripts/qa/device/harness.test.mjs (only the launch expectations)
frames: []
model: sonnet
size: M
---
## Outcome
`device/launch/*` passes on Android and iOS whatever the demo trainee's Today state is: workout to do, done, rest day, or a reviewed check-in card.

## Context
- Handoff item 1 and PR #637's closing comment. The seed is not at fault, and its IST-day test proves it. What changes at midnight IST is Aarav's Today state.
  - Android drops the 1 px srOnly "Today's workout" heading, so the copy regex fails.
  - iOS waits for "reviewed your check-in" to go away, but it's a Today card, not a banner, so it never goes.
- #637 changed the **shared** subflows (`common/sign-in-password.yaml`, `common/wait-trainee-today-ready.yaml`), which broke z12-36/2, F15, F31 and F33. **This task must not edit anything under `common/`.**

## Acceptance criteria
- [ ] The launch flows call a new launch-only subflow, `wait-today-any-state.yaml`. It waits for `id: trainee-today`, then `id: today-summary`, and accepts any Today state by testID (for example `today-rest-day`, or the workout chip), with no day-dependent copy.
- [ ] It does not wait for "reviewed your check-in" to disappear. A visible notice banner is drained by `id: notice-banner` with a bounded wait. If the banner is still up after that, assert on the content under it.
- [ ] Trainer launch (`2-trainer-attention.yaml`) gets the same treatment only if it uses day-dependent copy. Otherwise leave it alone.
- [ ] The harness test covers each accepted Today state. The seed IST-day test is added from the old branch.
- [ ] PR device smoke (`Device flows: launch`) passes the launch flows on both platforms, in a run that started after 00:00 IST.
- [ ] `node --test "scripts/qa/**/*.test.mjs"` and `pnpm --filter @fitbud/api test` pass.

## Do not
- Edit `common/*`, journeys, or app code. Migrating the other flows to the any-state wait is a later task, not this one.
