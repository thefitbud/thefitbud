### Device gate · android · FAIL

- light: 8 of 22 flows failed
- dark: 8 of 22 flows failed

Flows (22): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `device/z12-36/1-primitives-gallery.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-36/8-primitives-gallery.yaml`, `device/z12-36/9-gallery-hold.yaml`, `device/z12-44/1-workout-tab.yaml`, `device/z12-44/2-finish-workout.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`, `flows/v3/F03-first-workout.yaml`, `flows/v3/F04-plan-deviation.yaml`, `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`, `flows/v3/F07-diet-day.yaml`, `flows/v3/F09-diet-edit-delete-late.yaml`, `flows/v3/F11-weekly-checkin.yaml`, `flows/v3/F12-progress-weight.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 22 | 14 | 8 | 1 |
| dark | 22 | 14 | 8 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F03 First workout (start, keypad, log, record, rest, rest ended, finish early sheet): No visible element found: "Log workout|Start workout" (not retried: not an infrastructure failure)
- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "Set [0-9]+, skipped.*" is not visible (not retried: not an infrastructure failure)
- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): No visible element found: "Log workout|Start workout" (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): Assertion is false: ".*, (in progress,|paused at) [0-9:]+\. .*\. Resume" is visible (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- light · F09 Diet edit and late log (Z12-42): Element not found: Text matching regex: Back (not retried: not an infrastructure failure)
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Sun 8 Nov.*" (not retried: not an infrastructure failure)
- dark · Z12-36 live theme flip on the primitives gallery: Assertion is false: "Large title 30" is visible (not retried: not an infrastructure failure)
- dark · Z12-44 Finish a workout (in progress, relaunch, summary, View summary only): Assertion is false: "You missed .*" is visible (not retried: not an infrastructure failure)
- dark · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "Set [0-9]+, skipped.*" is not visible (not retried: not an infrastructure failure)
- dark · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): Assertion is false: ".*, (in progress,|paused at) [0-9:]+\. .*\. Resume" is visible (not retried: not an infrastructure failure)
- dark · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- dark · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- dark · F09 Diet edit and late log (Z12-42): Element not found: Text matching regex: Back (not retried: not an infrastructure failure)
- dark · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Sun 8 Nov.*" (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); theme dark: steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 72 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.915 (51), dark 0.129 (54)
