### Device gate · android · FAIL

- light: 5 of 18 flows failed

Flows (18): `flows/v3/F13-notifications-deep-links.yaml`, `flows/v3/F15-settings-account.yaml`, `flows/v3/F16-expiry-errors-ended.yaml`, `flows/v3/F17-role-switch.yaml`, `flows/v3/F20-triage-nudge.yaml`, `flows/v3/F21-review-resolve-notes.yaml`, `flows/v3/F22-reply-question.yaml`, `flows/v3/F23-review-checkin.yaml`, `flows/v3/F24-session-diet-review.yaml`, `flows/v3/F25-clients-activity.yaml`, `flows/v3/F26-ended-reactivation.yaml`, `flows/v3/F27-offline-loading-errors.yaml`, `flows/v3/F28-settings-inperson-signout.yaml`, `flows/v3/F29-future-days.yaml`, `flows/v3/F30-trainer-back.yaml`, `flows/v3/F31-trainee-back.yaml`, `flows/v3/F32-client-profile-from-name.yaml`, `flows/v3/F33-workout-note.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 18 | 13 | 5 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F22 Coach replies to a question (Z12-53): Assertion is false: "Answered|Undo|Needs you" is visible (not retried: not an infrastructure failure)
- light · F25 Clients, activity and client detail (Z12-53): Assertion is false: id: attention-screen is visible (not retried: not an infrastructure failure)
- light · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): Assertion is false: "Log meal|Outcome|Modified|Something different" is visible (not retried: not an infrastructure failure)
- light · F30 Trainer back on both platforms (Z14-18): Assertion is false: id: client-add-note is visible (not retried: not an infrastructure failure)
- light · F31 Trainee back on both platforms (Z14-25): Assertion is false: "Email field holds [you@example.com or 9876543210], expected aarav.ontrack@demo.fitbud.test" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: full in 505 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.882 (84), dark — (0)
