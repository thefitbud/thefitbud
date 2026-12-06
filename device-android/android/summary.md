### Device gate · android · FAIL

- light: 4 of 6 flows failed
- dark: 4 of 6 flows failed

Flows (6): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 6 | 2 | 4 | 1 |
| dark | 6 | 2 | 4 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: "Today's meals" is visible (not retried: not an infrastructure failure)
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase (not retried: not an infrastructure failure)
- light · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Id matching regex: tab-today (not retried: not an infrastructure failure)
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): Assertion is false: "Your answers" is visible (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: "Today's meals" is visible (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Id matching regex: tab-today (not retried: not an infrastructure failure)
- dark · F11 Weekly check-in, sent, and a reviewed one (Z12-46): Assertion is false: "Your answers" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); theme dark: steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 51 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.874 (13), dark 0.124 (11)
