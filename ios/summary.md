### Device gate · ios · FAIL

- light: 6 of 9 flows failed

Flows (9): `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`, `flows/v3/F12-progress-weight.yaml`, `flows/v3/F15-settings-account.yaml`, `flows/v3/F22-reply-question.yaml`, `flows/v3/F24-session-diet-review.yaml`, `flows/v3/F35-diet-edit-earlier-meals.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 9 | 3 | 6 | 1 |

<details><summary>Failed flows</summary>

- light · F10 offline sync, part 1 (online; sign in and load what will be used offline): Assertion is false: ".*Something went wrong.*" is not visible
- light · F10 offline sync, part 2 (offline; log, sync status TR-19a, kill and relaunch): Element not found: Text matching regex: Log Waist
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Acknowledged|Reviewed.*|.* · reviewed"
- light · F15 More, reminders, account, help, profile, password, sign out (Z12-49): Assertion is false: "Use phone's time zone" is visible
- light · F22 Coach replies to a question (Z12-53): Assertion is false: "Answered|Undo|Needs you" is visible
- light · F35 Diet every logged meal can be edited (DPF-3): Assertion is false: ".*, logged", Index: 1 is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 2005 s
- lockscreen-live-activity: not-found — no lock-screen element matches /Log set [0-9]+|Skip rest|FitBud · /i (dump: lockscreen/ios-live-activity-locked-swiped.json)
- lockscreen-notification: not-found — no lock-screen element matches /FitBud/i (dump: lockscreen/ios-notification-locked-swiped.json)
- offline: local API stopped and restarted (the simulator has no airplane mode) — screenshots offline-app and online-app
- push: simctl-push — APNs payload in Expo's envelope delivered by xcrun simctl push; the tap reaches the app's notification response listener
- theme: mean screenshot luminance: light 0.912 (28), dark — (0)
