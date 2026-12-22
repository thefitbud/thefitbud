### Device gate · ios · FAIL

- light: 6 of 12 flows failed

Flows (12): `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`, `flows/v3/F07-diet-day.yaml`, `flows/v3/F08-log-it-myself.yaml`, `flows/v3/F09-diet-edit-delete-late.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`, `flows/v3/F12-progress-weight.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 12 | 6 | 6 | 1 |

<details><summary>Failed flows</summary>

- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): Element not found: Text matching regex: How to do it
- light · F07 Diet day (Z12-42): Assertion is false: "Something different" is visible
- light · F08 Log it myself (Z12-43): Assertion is false: ".*reviewed your check-in.*" is not visible
- light · F09 Diet edit and late log (Z12-42): Assertion is false: ".*reviewed your check-in.*" is not visible
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Assertion is false: "Meals" is visible
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Acknowledged|Reviewed.*|.* · reviewed"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 1281 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.88 (26), dark — (0)
