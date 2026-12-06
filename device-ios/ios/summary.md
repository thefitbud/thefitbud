### Device gate · ios · FAIL

- light: 4 of 6 flows failed
- dark: 3 of 6 flows failed

Flows (6): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 6 | 2 | 4 | 1 |
| dark | 6 | 3 | 3 | 1 |

<details><summary>Failed flows</summary>

- light · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: "Today's meals" is visible
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase
- light · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Id matching regex: tab-today
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Start|Next check-in.*"
- dark · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: "Today's meals" is visible
- dark · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Increase
- dark · F10 offline sync, part 3 (online again; everything sends without a tap): Element not found: Id matching regex: tab-today

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 173 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.909 (10), dark 0.145 (13)
