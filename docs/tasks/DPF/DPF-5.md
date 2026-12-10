---
id: DPF-5
title: "Android: the live workout notification on the lock screen"
batch: DPF
depends_on: []
lane: mobile (native Android)
wave: 8
files_owned:
  - apps/mobile/targets/android/WorkoutSetNotification.kt
  - apps/mobile/app.config.test.ts (the "Z14-5 Android live workout notification" block only)
  - apps/mobile/src/notifications/androidChannels.ts and its test (only the legacy-id list)
frames: []
model: sonnet
size: S
---
## Outcome
The ongoing workout notification shows on the Android lock screen as well as in the notification panel, or, if the phone's own settings are the cause, the app has done everything it can and the task says exactly what is left.

## Context
Firoz, 10 Dec 2026, Android build 11: the workout notification shows in the notification panel but not on the lock screen. iOS Live Activities are unchanged by this task.

## What is already true (found 10 Dec 2026, do not redo)
`targets/android/WorkoutSetNotification.kt` already sets visibility PUBLIC on the notification (`.setVisibility(NotificationCompat.VISIBILITY_PUBLIC)` in `build`, `buildResting` and `buildLogged`) and on the channel (`channel()`: id `workout_live`, `IMPORTANCE_DEFAULT`, `lockscreenVisibility = Notification.VISIBILITY_PUBLIC`). These came in with the channel itself (commit `de193de3`), so a stale older channel is unlikely. The code comment names the next step: "There is no foreground service (D-W14-12: it needs a Play health-service declaration; a follow-up if a lock screen still hides this)." So the app's visibility flags are right; the cause is somewhere else and could not be confirmed without the phone.

## Do this
1. **Fresh channel, in case the phone holds an older `workout_live` with other settings** (Android never changes an existing channel's settings): move to `workout_live_v2` with the same settings (`IMPORTANCE_DEFAULT`, silent, no vibration, `lockscreenVisibility = PUBLIC`, badge off), delete `workout_live` natively in `ensureChannel`, and update the strings in the `app.config.test.ts` block and the doc comment. Keep one channel only; the "Reminders" channels are not touched.
2. **Check what the lock screen draws**: on a locked phone only the collapsed view shows (`titleLine` and `lastAndTargetLine`; the custom big view is for the shade). Confirm the collapsed text reads well on its own. Then drop `.setSilent(true)` from the ongoing notification only if the AndroidX source or docs show it lowers lock-screen ranking (the channel is already silent, so sound and vibration stay off either way). Record the decision in the PR.
3. **Do not add a foreground service** (needs a Play declaration; parked in PRIORITY.md as a product decision for Firoz).
4. Write in the PR description the manual check for FitBud UI and Firoz on the phone: Settings > Notifications > Lock screen notifications (show all, not "silent hidden" or "icons only"), then FitBud > Live workout channel > "Show on lock screen" = on. Many phones hide non-foreground-service ongoing notifications or silent ones by a setting the app cannot override.

## Acceptance criteria
- [ ] `workout_live_v2` channel with the settings above; the old id is deleted; tests updated.
- [ ] The notification still posts silent, ongoing, with Log and Open, and rest still counts down (existing Kotlin and config tests pass).
- [ ] iOS code and Live Activity files are not touched.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Device run
No Maestro flow can see a lock screen. It needs a new Android build and a manual check by FitBud UI / Firoz on the phone: start a workout, lock the phone, wake the screen. Nothing to dispatch.
Flows for "ready for device run": `launch` only (Android).
