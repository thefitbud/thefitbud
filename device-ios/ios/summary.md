### Device gate · ios · FAIL

- light: 7 of 10 flows failed
- dark: 7 of 10 flows failed

Flows (10): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`, `flows/v3/F09-diet-edit-delete-late.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 10 | 3 | 7 | 1 |
| dark | 10 | 3 | 7 | 1 |

<details><summary>Failed flows</summary>

- light · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): No visible element found: "Continue workout"
- light · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible
- light · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible
- light · F10 offline sync, part 1 (online; sign in and load what will be used offline): No visible element found: "Sync status"
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase
- light · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Text matching regex: More
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Sun [^,]*, (?!.*will review).*"
- dark · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): Assertion is false: "Minimise workout" is visible
- dark · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible
- dark · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible
- dark · F10 offline sync, part 1 (online; sign in and load what will be used offline): No visible element found: "Sync status"
- dark · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase
- dark · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Text matching regex: More
- dark · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Sun [^,]*, (?!.*will review).*"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 157 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.911 (20), dark 0.132 (19)
