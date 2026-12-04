### Device gate · android · FAIL

- light: 6 of 10 flows failed
- dark: 6 of 10 flows failed

Flows (10): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`, `flows/v3/F09-diet-edit-delete-late.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 10 | 4 | 6 | 1 |
| dark | 10 | 4 | 6 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): No visible element found: "Continue workout" (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- light · F10 offline sync, part 1 (online; sign in and load what will be used offline): No visible element found: "Sync status" (not retried: not an infrastructure failure)
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase (not retried: not an infrastructure failure)
- light · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Text matching regex: More (not retried: not an infrastructure failure)
- dark · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): Assertion is false: ".* was in progress\. [0-9]+ sets? (was|were) logged, the last at [0-9]+:[0-9]{2} (am|pm)\." is visible (not retried: not an infrastructure failure)
- dark · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- dark · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 1 (online; sign in and load what will be used offline): No visible element found: "Sync status" (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase (not retried: not an infrastructure failure)
- dark · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Text matching regex: More (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); theme dark: steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 8s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen); retry (dark): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 62 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i, on the lock screen or in the shade over it (dumps: lockscreen/android-live-activity-locked*.xml)
- lockscreen-notification: tapped-no-app — tapped at 588 728 twice; com.thefitbud.mobile.staging does not have the window focus (see lockscreen/android-notification-focus.txt)
- offline: adb shell cmd connectivity airplane-mode enable/disable — screenshots offline-app and online-app
- push: shell-notification — no Firebase config in this APK (google-services.json is an EAS secret), so a shell-owned notification with the same title and text was posted; it proves the lock-screen tap mechanics, not app routing
- theme: mean screenshot luminance: light 0.886 (20), dark 0.124 (19)
