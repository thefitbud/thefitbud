### Device gate · android · FAIL

- light: 2 of 9 flows wrote no JUnit report
- light: 2 of 7 flows failed
- light: journey F01 failed: flow F01-intake.yaml (failed (exit 1)); the trainer sees the intake as submitted (status draft); it was submitted once, with a time (submittedAt none)
- light: journey F10 failed: API reachable from the device after (unreachable (adb shell nc to 10.0.2.2 (inside the emulator): nc: connect: Network is unreachable))
- light: journey F11 failed: flow F11-1-trainee-sends.yaml (failed (exit 1)); flow F11-2-trainer-reviews.yaml (skipped: an earlier step of journey F11 failed); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed)

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 7 | 5 | 2 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | **FAIL** |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | **FAIL** |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F01: flow F01-intake.yaml (failed (exit 1)); the trainer sees the intake as submitted (status draft); it was submitted once, with a time (submittedAt none); training days is exactly what was typed (undefined); main goal is exactly what was typed (undefined); answers were saved while in progress, before the submit (response version 1); the trainer's client list shows the client waiting for review (onboardingStatus onboarding_pending); the client's own read agrees (submitted, same answers) (status draft, version 1)
- light · F10: API reachable from the device after (unreachable (adb shell nc to 10.0.2.2 (inside the emulator): nc: connect: Network is unreachable))
- light · F11: flow F11-1-trainee-sends.yaml (failed (exit 1)); flow F11-2-trainer-reviews.yaml (skipped: an earlier step of journey F11 failed); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed); its status is reviewed (status due); the coach's review holds the reply (notes null); the client's own read shows it reviewed, with the reply (status due)

</details>

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Journey F01, a fresh invite's intake is saved in progress, submitted and waits for review: Assertion is false: "Step 1 of 2" is visible (not retried: not an infrastructure failure)
- light · Journey F11 part 1 (trainee), send this run's weekly check-in: Element not found: Text matching regex: Weekly check-in (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: full in 704 s
- theme: mean screenshot luminance: light 0.835 (11), dark — (0)
