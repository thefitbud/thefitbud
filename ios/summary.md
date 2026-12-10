### Device gate · ios · FAIL

- light: 5 of 6 flows failed

Flows (6): `flows/v3/F04-plan-deviation.yaml`, `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F21-review-resolve-notes.yaml`, `flows/v3/F25-clients-activity.yaml`, `flows/v3/F28-settings-inperson-signout.yaml`, `flows/v3/F33-workout-note.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 6 | 1 | 5 | 1 |

<details><summary>Failed flows</summary>

- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "Minimise workout" is visible
- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): Element not found: Text matching regex: How to do it
- light · F25 Clients, activity and client detail (Z12-53): Element not found: Id matching regex: tab-clients
- light · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): No visible element found: "Meera.*"
- light · F33 Workout note (type a note on the summary, save it, see it): Assertion is false: id: workout-note-text is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 1960 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.88 (30), dark — (0)
