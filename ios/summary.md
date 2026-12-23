### Device gate · ios · FAIL

- light: 1 of 12 flows wrote no JUnit report
- light: 2 of 11 flows failed

Flows (12): `device/z12-36/9-gallery-hold.yaml`, `device/z12-38/1-trainee-note-banner.yaml`, `device/z12-40/1-day-moves.yaml`, `device/z12-44/1-workout-tab.yaml`, `device/z12-44/2-finish-workout.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`, `flows/v3/F01-first-install.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F02b-auth-errors.yaml`, `flows/v3/F03-first-workout.yaml`, `flows/v3/F04-plan-deviation.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 11 | 9 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · F03 First workout (start, keypad, log, record, rest, rest ended, finish early sheet): No visible element found: "Log workout|Start workout"
- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): No visible element found: "Log workout|Start workout"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 163 s
- theme: mean screenshot luminance: light 0.927 (35), dark — (0)
