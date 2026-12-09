### Device gate · android · FAIL

- light: 7 of 23 flows failed
- dark: 6 of 23 flows failed

Flows (23): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/v3/F01-first-install.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F02b-auth-errors.yaml`, `flows/v3/F03-first-workout.yaml`, `flows/v3/F04-plan-deviation.yaml`, `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`, `flows/v3/F07-diet-day.yaml`, `flows/v3/F08-log-it-myself.yaml`, `flows/v3/F09-diet-edit-delete-late.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`, `flows/v3/F12-progress-weight.yaml`, `flows/v3/F13-notifications-deep-links.yaml`, `flows/v3/F15-settings-account.yaml`, `flows/v3/F16-expiry-errors-ended.yaml`, `flows/v3/F17-role-switch.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 23 | 16 | 7 | 1 |
| dark | 23 | 17 | 6 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "Set [0-9]+ skipped" is visible (not retried: not an infrastructure failure)
- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): Element not found: Text matching regex: How to do it (not retried: not an infrastructure failure)
- light · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: "Today's meals" is visible (not retried: not an infrastructure failure)
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase (not retried: not an infrastructure failure)
- light · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Id matching regex: tab-today (not retried: not an infrastructure failure)
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): Assertion is false: "Your answers" is visible (not retried: not an infrastructure failure)
- light · F15 More, reminders, account, help, profile, password, sign out (Z12-49): Assertion is false: "SIGN-IN" is visible (not retried: not an infrastructure failure)
- dark · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "Set [0-9]+ skipped" is visible (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: "Today's meals" is visible (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Id matching regex: tab-today (not retried: not an infrastructure failure)
- dark · F11 Weekly check-in, sent, and a reviewed one (Z12-46): Assertion is false: "Your answers" is visible (not retried: not an infrastructure failure)
- dark · F15 More, reminders, account, help, profile, password, sign out (Z12-49): Assertion is false: "SIGN-IN" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 11s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); theme dark: steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 76 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.894 (64), dark 0.124 (64)
