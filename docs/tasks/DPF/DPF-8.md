---
id: DPF-8
title: "Live workout on the lock screen (iOS Live Activity, Android ongoing notification): opaque dark card with a clean edge, and a checkbox to log the set"
batch: DPF
depends_on: [DPF-5]
lane: mobile (native iOS widget + native Android)
wave: 8
files_owned:
  - apps/mobile/targets/FitBudLiveActivity/FitBudLiveActivity.swift
  - apps/mobile/targets/android/WorkoutSetNotification.kt (DPF-5 holds it first: start only after DPF-5 has merged, then merge `main`)
  - apps/mobile/modules/live-activity/android/src/main/res/layout/fitbud_workout_set.xml (new layouts beside it, e.g. a collapsed/lock-screen layout, if needed)
  - apps/mobile/modules/live-activity/android/src/main/res/layout/fitbud_workout_rest.xml (only to drop its Open button)
  - apps/mobile/modules/live-activity/android/src/main/res/values/colors.xml, values-night/colors.xml and res/drawable/* (card and checkbox drawables)
  - apps/mobile/modules/live-activity/android/src/test/java/com/thefitbud/liveactivity/WorkoutSetNotificationTest.kt
  - apps/mobile/app.config.test.ts (the "Z14-5 Android live workout notification" block and the widget assertions only)
  - apps/mobile/src/trainee/notifications/LockFrames.tsx (only if its preview of the live workout tile must follow the new layout)
frames: []
model: sonnet
size: M
---
## Outcome
On both platforms the live workout on the lock screen sits in an opaque dark rounded card with a clear edge on any wallpaper, laid out like Hevy: header, exercise with "Set X of Y" under it, and a bottom row with the weight × reps to log on the left and a small grey rounded-square checkbox on the right. The checkbox logs the set; a tap anywhere else on the card opens the live workout. There is no separate Open button.

## Context
Firoz, 10 Dec 2026, two iOS lock-screen screenshots (Firoz's iPhone), comparing the same moment in FitBud and Hevy. His words: "if you notice Hevy has clean boundaries for it's notification and Fitbud doesn't also log set button is a simple checkbox for Hevy and I was expecting same for fitbud too. Can you implement both exactly for iOS and Android."

**FitBud today (iOS lock screen):** no card background, so the wallpaper text shows through and the card has no clean edge. Header "FitBud · Upper body B" with the elapsed time on the right; exercise "Dumbbell Shoulder Press" with "Set 3 of 3" on the right; a line "Last 10 kg × 10" next to a purple "Target 10 kg × 10"; a line "Set 2 logged · 10 kg × 10"; a large dark-purple pill "✓ Log 10 kg × 10" and a separate "Open" pill.

**Hevy (iOS lock screen):** an opaque dark rounded card with clear edges. Header: app icon, "Workout", elapsed time on the right ("1 min, 18 secs"). Then a circular exercise thumbnail, the exercise name "Squat (Barbell)" with "Set 1 of 3" underneath in grey. Bottom row: "100 kg x 5 reps" on the left, a small grey rounded-square checkbox button (white check) on the right.

## What the code does today (found 10 Dec 2026, `main` at `ac5e8bef`)
- **iOS** `targets/FitBudLiveActivity/FitBudLiveActivity.swift`:
  - `ActivityConfiguration` (`:92`) never sets `activityBackgroundTint`, so iOS draws its default translucent material and the wallpaper shows through. This is the cause of "no clean boundaries".
  - `LiveActivityLockView` (`:164-268`): header "FitBud · workout" + timer; exercise + "Set X of Y"; Last + Target (`FitBudLA.coach` purple, `:206`); `loggedLine`; the prominent "✓ Log …" button on `LogSetIntent` (navy `#1A1248`); the `Link` "Open" (`:243-246`); a coral progress capsule; a fixed `.frame(height: 160)` (`:267`).
  - `DynamicIslandExpandedRegion(.bottom)` (`:129`) uses `LiveActivityExpandedView` (`:271`), which adds − / + weight steppers (`AdjustWeightIntent`) plus Open and Log.
  - `.widgetURL(openLink(...))` (`:108`) already opens the workout when the card is tapped.
  - Rest (`LiveActivityRestView`, `:38`) is a separate countdown view.
- **Android** `targets/android/WorkoutSetNotification.kt` (compiled by `modules/live-activity/android`, which adds `targets/android` to its source path):
  - The expanded view is a custom `RemoteViews` of `modules/live-activity/android/src/main/res/layout/fitbud_workout_set.xml`: exercise + set, Last + Target, "✓ Log {target}" and "Open", progress line. It is posted with `setCustomBigContentView` + `NotificationCompat.DecoratedCustomViewStyle()` (`:269-270`), so the system draws the header row ("FitBud · Lower body B" from `setSubText`, the chronometer) and the system notification background.
  - There is no custom collapsed view (`setCustomContentView` is not used). On the lock screen the collapsed system template shows `titleLine` ("exercise · Set X of Y") and `lastAndTargetLine` (`:183`).
  - `setContentIntent(open)` (`:279`) opens the workout on a body tap. Log goes through `ACTION_LOG_SET` to `WorkoutSetActionReceiver`.
  - Colours: `res/values/colors.xml` and `values-night/colors.xml` (`fitbud_workout_accent` navy, `fitbud_workout_coach`).
- **Exercise thumbnail: not available.** The Live Activity content state (`FitBudWorkoutAttributes.ContentState`, `_shared/LiveActivityIntents.swift:83-103`) and the Android `SetState` carry names and numbers only, no image or media id. The 919 exercise drawings live on the API side (`apps/api/seed/library/incoming/exercise-base-2026.10.21-v3/media/`, served from R2 through signed `exercise-media` URLs); none are bundled in the app or the widget, and a widget cannot fetch signed remote images reliably. **Leave the thumbnail out** (D-DPF-9). Adding it later needs a JS → native image path and an App Group file for the widget: a follow-up, not this task.

## Design (D-DPF-6 to D-DPF-11, FitBud UI, 10 Dec 2026)
- **D-DPF-6 Card:** an opaque dark card, the dark-theme `card` token `#1A1A20` (`packages/tokens/src/v3.generated.ts:111`; the widget and the notification cannot import tokens, so copy the value and name the token in a comment). Use it in light and dark system appearance alike, so the card always has a clean edge. iOS: `.activityBackgroundTint(Color(...))` on the `ActivityConfiguration` content, system rounded corners. Android: a rounded dark background drawable (about 16–24 dp radius) on the custom view.
- **D-DPF-7 Layout (set view), both platforms:**
  1. Header row: FitBud icon (`Image("AppIcon")`, already used in the Dynamic Island compact leading) + the workout name; elapsed timer on the right (`Text(startedAt, style: .timer)`; Android chronometer from `startedAt`).
  2. Exercise name (semibold, light text `ink` `#F2F2F6`), with "Set X of Y" directly underneath in secondary grey (`ink3` `#92929F`).
  3. Bottom row: the load to log on the left ("10 kg × 10", or "12 reps" for bodyweight: the existing `formatLoad` / `valuesLine`), and on the right a ~44 pt (48 dp) grey rounded-square checkbox (`fill2` `#33333C` or `fill` `#26262E`) with a white check.
  - Drop the "Last / Target" line and the "Set N logged · …" line, and drop the coral set-progress line. The bottom row shows the set about to be logged (the same values today's Log button records: `kilograms` / `reps`, falling back to plan reps).
- **D-DPF-8 No Open button:** remove the separate Open button. Tapping the card body opens the live workout (iOS `widgetURL`, Android `setContentIntent`). The checkbox logs the set through the existing `LogSetIntent` (iOS) / `ACTION_LOG_SET` (Android), with exactly today's Log behaviour (advance to the next set, rest countdown). Apply the same "no Open button" to the iOS and Android rest views; tapping the body still opens the app, and Skip rest stays.
- **D-DPF-9 No exercise thumbnail** (see above: not available to the widget or the notification).
- **D-DPF-10 Android:** the same design on the ongoing workout notification, on the lock screen and in the shade. Drop `DecoratedCustomViewStyle` for the set view and draw our own header inside the custom view, so the dark rounded card is the whole notification. Add a custom collapsed view (`setCustomContentView`) with the same rows in compact form so the lock screen shows the card, not the system template. Keep the channel, visibility and silent settings DPF-5 leaves. No foreground service (parked, D-W14-12).
- **D-DPF-11 No brand purple in the checkbox:** neutral grey with a white check, like Hevy. Drop the purple/coach colour from these surfaces entirely.

### Other states
- **Rest** (both platforms): keep the countdown, what was logged, what is next and Skip rest; put it on the same opaque dark card (D-DPF-6) and remove its Open button (D-DPF-8). No checkbox during rest.
- **Finished:** the set view with no checkbox (today's `finished` branch shows the load only).
- **Android "Set N logged · …" confirmation** (`buildLogged`, dismissible): unchanged, except it may use the same dark card if it is trivial.
- **Dynamic Island expanded:** same rows and the grey checkbox in the bottom region; remove Open. The − / + weight steppers stay only if they fit on one row with the load and the checkbox without crowding; otherwise remove them and record it in the PR. Compact and minimal: unchanged.
- Accessibility: the checkbox's label is today's Log label, "Log 10 kg × 10". The card reads as the workout, the exercise and the set.

## Acceptance criteria
- [ ] iOS lock screen and banner: opaque dark card with a clean rounded edge on a light wallpaper and on a dark wallpaper, in light and dark system appearance.
- [ ] iOS Dynamic Island expanded: dark background, same rows, grey checkbox, no Open.
- [ ] Android lock screen and notification shade: the same dark rounded card with a clean edge, on a light and a dark wallpaper.
- [ ] Layout on both: header (icon + workout name, elapsed timer right); exercise with "Set X of Y" under it in grey; bottom row with the load to log left and the grey checkbox right. No Last / Target line, no "Set N logged" line, no set-progress line, no Open button, no purple.
- [ ] Tapping the checkbox logs the set and advances to the next set (or shows rest), the same as today's Log button, on iOS and Android.
- [ ] Tapping anywhere else on the card opens the app to the live workout.
- [ ] Rest still counts down and Skip rest still works; rest view has no Open button.
- [ ] No raw error text on any surface. No exercise thumbnail (say so in the PR).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; update the config-test assertions that pin the old TR-15d layout (Last/Target, Log and Open ids) and the Kotlin unit tests.
- [ ] JS bridge (`src/notifications/liveActivity*.ts`, `modules/live-activity/index.ts`) and the attributes are unchanged (no new content-state field).

## Device run
No Maestro flow can see a lock screen or a notification. It needs **new iOS and Android builds** (native Swift and Kotlin change) from FitBud Tech, then a **manual check by FitBud UI / Firoz** on both phones: start a workout, lock the phone, wake the screen on a light wallpaper and on a dark wallpaper; tap the checkbox and confirm the next set shows (and the app's workout shows the logged set); tap the card body and confirm the live workout opens; check the Dynamic Island expanded view on iOS. Android lock-screen visibility itself is DPF-5's check.
Flows for "ready for device run": `launch` only (both platforms).
