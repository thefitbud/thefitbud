### Device gate · ios · FAIL

- light: 3 of 11 flows failed

Flows (11): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `device/z12-29/1-delete-and-reactivate.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F15-settings-account.yaml`, `flows/v3/F16-expiry-errors-ended.yaml`, `flows/v3/F17-role-switch.yaml`, `flows/v3/F30-trainer-back.yaml`, `flows/v3/F31-trainee-back.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 11 | 8 | 3 | 1 |

<details><summary>Failed flows</summary>

- light · Z12-36 trainee active workout mid-session (W-03): Assertion is false: "Log set [0-9]+ ·.*" is visible
- light · F15 More, reminders, account, help, profile, password, sign out (Z12-49): Assertion is false: "Coached by Rahul.*" is visible
- light · F31 Trainee back on both platforms (Z14-25): Element not found: Id matching regex: tab-progress

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 165 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.909 (41), dark — (0)
