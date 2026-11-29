### Device gate · ios · FAIL

- light: 1 of 9 flows wrote no JUnit report
- light: 2 of 8 flows failed
- light: journey F11 failed: flow F11-2-trainer-reviews.yaml (failed (exit 1)); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed)

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 8 | 6 | 2 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | PASS |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | **FAIL** |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F11: flow F11-2-trainer-reviews.yaml (failed (exit 1)); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed)

</details>

<details><summary>Failed flows</summary>

- light · Journey F11 part 2 (trainer), Rahul opens this run's check-in and replies: Assertion is false: "Reply sent · shared with Kabir|Reviewed .*" is visible
- light · Launch smoke, trainee Today loads: Assertion is false: ".*reviewed your check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 85 s
- theme: mean screenshot luminance: light 0.905 (16), dark — (0)
