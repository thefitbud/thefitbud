### Device gate · ios · FAIL

- light: 5 of 12 flows failed

Flows (12): `device/z12-36/9-gallery-hold.yaml`, `device/z12-38/1-trainee-note-banner.yaml`, `device/z12-40/1-day-moves.yaml`, `device/z12-44/1-workout-tab.yaml`, `device/z12-44/2-finish-workout.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`, `flows/v3/F01-first-install.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F02b-auth-errors.yaml`, `flows/v3/F03-first-workout.yaml`, `flows/v3/F04-plan-deviation.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 12 | 7 | 5 | 1 |

<details><summary>Failed flows</summary>

- light · Z12-38 trainee in-app banner (TR-06h) leaves by itself, swipes away, opens on a tap: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Z12-40 Moving between days (swipe, cached days, header): Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Z12-44 Workout tab v3 (done day, summary, future, rest, relaunch): Assertion is false: ".*reviewed your check-in.*" is not visible
- light · F03 First workout (start, keypad, log, record, rest, rest ended, finish early sheet): No visible element found: "Log workout|Start workout"
- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): No visible element found: "Log workout|Start workout"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 121 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.889 (36), dark — (0)
