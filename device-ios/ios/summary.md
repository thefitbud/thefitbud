### Device gate · ios · FAIL

- light: 2 of 9 flows wrote no JUnit report
- light: 2 of 7 flows failed
- light: journey F10 failed: flow F10-3-reconnect.yaml (failed (exit 1))
- light: journey F11 failed: flow F11-1-trainee-sends.yaml (failed (exit 1)); flow F11-2-trainer-reviews.yaml (skipped: an earlier step of journey F11 failed); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed)

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 7 | 5 | 2 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | **FAIL** |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F10: flow F10-3-reconnect.yaml (failed (exit 1))
- light · F11: flow F11-1-trainee-sends.yaml (failed (exit 1)); flow F11-2-trainer-reviews.yaml (skipped: an earlier step of journey F11 failed); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed); its status is reviewed (status due); the client's answer carries this run's marker (marker not in the answers); the coach's review holds the reply (notes null); exactly one check-in on the relationship carries the marker (0 found); the client's own read shows it reviewed, with the reply (status due)

</details>

<details><summary>Failed flows</summary>

- light · Journey F10 part 3 (online again), the logs send on their own: Element not found: Id matching regex: tab-progress
- light · Journey F11 part 1 (trainee), send this run's weekly check-in: Assertion is false: ".*Checking for a due check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 1868 s
- theme: mean screenshot luminance: light 0.945 (12), dark — (0)
