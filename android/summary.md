### Device gate · android · FAIL

- light: 4 of 14 flows failed

Flows (14): `flows/v3/F04-plan-deviation.yaml`, `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`, `flows/v3/F12-progress-weight.yaml`, `flows/v3/F15-settings-account.yaml`, `flows/v3/F21-review-resolve-notes.yaml`, `flows/v3/F22-reply-question.yaml`, `flows/v3/F24-session-diet-review.yaml`, `flows/v3/F25-clients-activity.yaml`, `flows/v3/F28-settings-inperson-signout.yaml`, `flows/v3/F33-workout-note.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 14 | 10 | 4 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "Set [0-9]+, skipped.*" is not visible (not retried: not an infrastructure failure)
- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): Element not found: Text matching regex: How to do it (not retried: not an infrastructure failure)
- light · F25 Clients, activity and client detail (Z12-53): Assertion is false: id: attention-screen is visible (not retried: not an infrastructure failure)
- light · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): Assertion is false: "Log meal|Outcome|Modified|Something different" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 60 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.89 (55), dark — (0)
