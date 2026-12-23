### Device gate · ios · FAIL

- light: 1 of 12 flows failed

Flows (12): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `device/z12-29/1-delete-and-reactivate.yaml`, `device/z12-33/1-two-trainers.yaml`, `device/z12-33/2-offline-priya.yaml`, `device/z12-33/3-rahul-again.yaml`, `device/z12-33/4-offline-rahul.yaml`, `device/z12-36/1-primitives-gallery.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-44/2-finish-workout.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 12 | 11 | 1 | 1 |

<details><summary>Failed flows</summary>

- light · Z12-33 Rahul offline (step 8, offline part): No visible element found: "[A-Z]{2},? Rohan Mehta.*|Rohan Mehta"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 170 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.928 (41), dark — (0)
