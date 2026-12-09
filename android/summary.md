### Device gate · android · FAIL

- light: 5 of 14 flows failed
- dark: 7 of 14 flows failed

Flows (14): `flows/v3/F20-triage-nudge.yaml`, `flows/v3/F21-review-resolve-notes.yaml`, `flows/v3/F22-reply-question.yaml`, `flows/v3/F23-review-checkin.yaml`, `flows/v3/F24-session-diet-review.yaml`, `flows/v3/F25-clients-activity.yaml`, `flows/v3/F26-ended-reactivation.yaml`, `flows/v3/F27-offline-loading-errors.yaml`, `flows/v3/F28-settings-inperson-signout.yaml`, `flows/v3/F29-future-days.yaml`, `flows/v3/F30-trainer-back.yaml`, `flows/v3/F31-trainee-back.yaml`, `flows/v3/F32-client-profile-from-name.yaml`, `flows/v3/F33-workout-note.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 14 | 9 | 5 | 1 |
| dark | 14 | 7 | 7 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F22 Coach replies to a question (Z12-53): Assertion is false: "Mark answered" is visible (not retried: not an infrastructure failure)
- light · F24 Coach reviews a session and a diet day (Z12-53): Element not found: Text matching regex: Dismiss|Close (not retried: not an infrastructure failure)
- light · F25 Clients, activity and client detail (Z12-53): Assertion is false: id: attention-screen is visible (not retried: not an infrastructure failure)
- light · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): Assertion is false: ".*Loading.*" is not visible (not retried: not an infrastructure failure)
- light · F33 Workout note (type a note on the summary, save it, see it): Element not found: Text matching regex: Continue workout (not retried: not an infrastructure failure)
- dark · F20 Trainer nudges a client as a FitBud push (Z12-50): Assertion is false: "PREVIEW · TAP TO EDIT" is not visible (not retried: not an infrastructure failure)
- dark · F21 Trainer marks reviewed, resolves and adds a note (Z12-51): Element not found: Text matching regex: Review Rohan Mehta|Review Rohan.* (not retried: not an infrastructure failure)
- dark · F22 Coach replies to a question (Z12-53): Assertion is false: "Mark answered" is visible (not retried: not an infrastructure failure)
- dark · F24 Coach reviews a session and a diet day (Z12-53): Element not found: Text matching regex: Dismiss|Close (not retried: not an infrastructure failure)
- dark · F25 Clients, activity and client detail (Z12-53): Assertion is false: "about|Send reminder|Close|Cancel" is visible (not retried: not an infrastructure failure)
- dark · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): Assertion is false: ".*Loading.*" is not visible (not retried: not an infrastructure failure)
- dark · F33 Workout note (type a note on the summary, save it, see it): Assertion is false: "Log it" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 9s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); theme dark: steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 53 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.885 (63), dark 0.121 (54)
