### Device gate · ios · FAIL

- light: 1 of 10 flows wrote no JUnit report
- light: 2 of 9 flows failed
- light: journey F10 failed: flow F10-2-offline.yaml (failed (exit 1)); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed); weight 74.7 kg saved exactly once on Ira Wbwdnt (not on the server)

Flows (10): `device/journeys/F01-1-intake-progress.yaml`, `device/journeys/F01-2-intake-submit.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 9 | 7 | 2 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | PASS |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F10: flow F10-2-offline.yaml (failed (exit 1)); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed); weight 74.7 kg saved exactly once on Ira Wbwdnt (not on the server); the client's own read shows the same weight once (0 on the client's read); waist 75.8 cm saved exactly once on Ira Wbwdnt (not on the server); the client's own read shows the same waist once (0 on the client's read)

</details>

<details><summary>Failed flows</summary>

- light · Journey F10 part 2 (offline), log an exact weight and waist, kill and reopen offline: Assertion is false: ".*Weight 74.7 kg.*" is visible
- light · Launch smoke, trainee Today loads: Assertion is false: ".*reviewed your check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 175 s
- theme: mean screenshot luminance: light 0.913 (16), dark — (0)
