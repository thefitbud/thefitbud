### Device gate · android · FAIL

- light: 4 of 15 flows failed

Flows (15): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `device/z12-29/1-delete-and-reactivate.yaml`, `device/z12-33/1-two-trainers.yaml`, `device/z12-33/2-offline-priya.yaml`, `device/z12-33/3-rahul-again.yaml`, `device/z12-33/4-offline-rahul.yaml`, `device/z12-36/1-primitives-gallery.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-36/8-primitives-gallery.yaml`, `device/z12-36/9-gallery-hold.yaml`, `device/z12-38/1-trainee-note-banner.yaml`, `device/z12-44/2-finish-workout.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 15 | 11 | 4 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Z12-33 two trainers on one phone (steps 1-6): Assertion is false: "Email field holds [you@example.com or 9876543210], expected priya.coach@demo.fitbud.test" is visible (not retried: not an infrastructure failure)
- light · Z12-33 Priya offline (step 7): Element not found: Text matching regex: Clients (not retried: not an infrastructure failure)
- light · Z12-33 Rahul signs back in (step 8, online part): Element not found: Text matching regex: More (not retried: not an infrastructure failure)
- light · Z12-33 Rahul offline (step 8, offline part): Element not found: Text matching regex: Clients (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 11s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 71 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.907 (47), dark — (0)
