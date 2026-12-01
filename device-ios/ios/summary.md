### Device gate · ios · FAIL

- light: 2 of 6 flows failed

Flows (6): `device/z12-36/1-primitives-gallery.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-36/8-primitives-gallery.yaml`, `device/z12-36/9-gallery-hold.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 6 | 4 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · Z12-36 trainee Today (TR-06a) and Diet (TR-07a): Assertion is false: "Something different" is visible
- light · Z12-36 trainee active workout mid-session (W-03): No visible element found: id: workout-day-cta

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 172 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.896 (19), dark — (0)
