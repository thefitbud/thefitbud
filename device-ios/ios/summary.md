### Device gate · ios · FAIL

- light: 1 of 9 flows wrote no JUnit report
- light: 2 of 8 flows failed
- dark: 1 of 9 flows failed
- light: journey F10 failed: flow F10-2-offline.yaml (failed (exit 1)); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed); weight 70.3 kg saved exactly once on Mira Aacyzp (not on the server)
- light: journey F11 failed: the client's answer carries this run's marker (wellbeing="Good week VJ9MFAGoo")

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 8 | 6 | 2 | 1 |
| dark | 9 | 8 | 1 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light | dark |
|---|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS | PASS |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** | PASS |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | **FAIL** | PASS |

- light: expected F01, F10, F11 · executed F01, F10, F11
- dark: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F10: flow F10-2-offline.yaml (failed (exit 1)); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed); weight 70.3 kg saved exactly once on Mira Aacyzp (not on the server); the client's own read shows the same weight once (0 on the client's read); nothing else was saved on this fresh relationship (1 other measurement(s): body_weight_kg 70.37)
- light · F11: the client's answer carries this run's marker (wellbeing="Good week VJ9MFAGoo")

</details>

<details><summary>Failed flows</summary>

- light · Journey F10 part 2 (offline), log an exact weight and waist, kill and reopen offline: Assertion is false: ".*Weight 70.3 kg.*" is visible
- light · Launch smoke, trainee Today loads: Assertion is false: ".*reviewed your check-in.*" is not visible
- dark · Launch smoke, trainee Today loads: Assertion is false: ".*reviewed your check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 94 s
- theme: mean screenshot luminance: light 0.914 (16), dark 0.122 (18)
