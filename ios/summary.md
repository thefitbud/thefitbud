### Device gate · ios · FAIL

- light: 6 of 12 flows failed

Flows (12): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `device/z12-29/1-delete-and-reactivate.yaml`, `device/z12-33/1-two-trainers.yaml`, `device/z12-33/2-offline-priya.yaml`, `device/z12-33/3-rahul-again.yaml`, `device/z12-33/4-offline-rahul.yaml`, `device/z12-36/1-primitives-gallery.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-36/8-primitives-gallery.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 12 | 6 | 6 | 1 |

<details><summary>Failed flows</summary>

- light · Z12-33 two trainers on one phone (steps 1-6): Assertion is false: "‹ Clients" is visible
- light · Z12-33 Priya offline (step 7): Element not found: Text matching regex: Clients
- light · Z12-33 Rahul signs back in (step 8, online part): No visible element found: "Sign out"
- light · Z12-33 Rahul offline (step 8, offline part): Element not found: Text matching regex: Clients
- light · Z12-36 trainee Today (TR-06a) and Diet (TR-07a): Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Z12-36 trainee active workout mid-session (W-03): No visible element found: id: workout-day-cta

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 710 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.895 (34), dark — (0)
