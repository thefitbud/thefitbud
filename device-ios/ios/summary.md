### Device gate · ios · FAIL

- light: 2 of 9 flows failed
- light: journey F01 failed: flow F01-intake.yaml (failed (exit 1)); the trainer sees the intake as submitted (status draft); it was submitted once, with a time (submittedAt none)

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 9 | 7 | 2 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | **FAIL** |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | PASS |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | PASS |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F01: flow F01-intake.yaml (failed (exit 1)); the trainer sees the intake as submitted (status draft); it was submitted once, with a time (submittedAt none); the trainer's client list shows the client waiting for review (onboardingStatus onboarding_pending); the client's own read agrees (submitted, same answers) (status draft, version 4)

</details>

<details><summary>Failed flows</summary>

- light · Journey F01, a fresh invite's intake is saved in progress, submitted and waits for review: Assertion is false: ".* is building your plan" is visible
- light · Launch smoke, trainee Today loads: Assertion is false: ".*reviewed your check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 111 s
- theme: mean screenshot luminance: light 0.905 (17), dark — (0)
