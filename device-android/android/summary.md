### Device gate · android · FAIL

- light: 4 of 9 flows wrote no JUnit report
- light: 5 of 5 flows failed
- light: journey F01 failed: flow F01-intake.yaml (failed (exit 1)); server state read through the API (GET /onboarding/relationships/b7ba999e-6dd2-4d4f-9e45-517dcfe4db2a -> 404 ONBOARDING_NOT_FOUND)
- light: journey F10 failed: flow F10-1-online.yaml (failed (exit 1)); flow F10-2-offline.yaml (skipped: an earlier step of journey F10 failed); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed)
- light: journey F11 failed: flow F11-1-trainee-sends.yaml (failed (exit 1)); flow F11-2-trainer-reviews.yaml (skipped: an earlier step of journey F11 failed); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed)

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 5 | 0 | 5 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | **FAIL** |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | **FAIL** |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F01: flow F01-intake.yaml (failed (exit 1)); server state read through the API (GET /onboarding/relationships/b7ba999e-6dd2-4d4f-9e45-517dcfe4db2a -> 404 ONBOARDING_NOT_FOUND)
- light · F10: flow F10-1-online.yaml (failed (exit 1)); flow F10-2-offline.yaml (skipped: an earlier step of journey F10 failed); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed); weight 85.4 kg saved exactly once on Mira Ijphnm (not on the server); the client's own read shows the same weight once (0 on the client's read); waist 87.5 cm saved exactly once on Mira Ijphnm (not on the server); the client's own read shows the same waist once (0 on the client's read); API reachable from the device before (no probe recorded); API unreachable from the device offline start (no probe recorded); API unreachable from the device offline end (no probe recorded); API reachable from the device after (no probe recorded); Android airplane mode was on while offline (airplane_mode_on=unknown)
- light · F11: flow F11-1-trainee-sends.yaml (failed (exit 1)); flow F11-2-trainer-reviews.yaml (skipped: an earlier step of journey F11 failed); flow F11-3-trainee-sees-review.yaml (skipped: an earlier step of journey F11 failed); its status is reviewed (status due); the client's answer carries this run's marker (marker not in the answers); the coach's review holds the reply (notes null); exactly one check-in on the relationship carries the marker (0 found); the client's own read shows it reviewed, with the reply (status due)

</details>

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Journey F01, a fresh invite's intake is saved in progress, submitted and waits for review: Assertion is false: "Sign in with a code instead" is visible (not retried: not an infrastructure failure)
- light · Journey F10 part 1 (online), a fresh client signs in and loads the screens used offline: Assertion is false: "Sign in with a code instead" is visible (not retried: not an infrastructure failure)
- light · Journey F11 part 1 (trainee), send this run's weekly check-in: Assertion is false: "Sign in with a code instead" is visible (not retried: not an infrastructure failure)
- light · Launch smoke, trainee Today loads: Assertion is false: "Sign in with a code instead" is visible (not retried: not an infrastructure failure)
- light · Launch smoke, trainer Attention loads: Assertion is false: "Sign in with a code instead" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 8s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 52 s
- theme: mean screenshot luminance: light 0.463 (2), dark — (0)
