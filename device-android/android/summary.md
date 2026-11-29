### Device gate · android · FAIL

- light: 1 of 9 flows failed
- light: journey F10 failed: API unreachable from the device offline start (reachable (adb shell nc to 10.0.2.2 (inside the emulator): HTTP/1.1 200 OK))

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 9 | 8 | 1 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | PASS |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F10: API unreachable from the device offline start (reachable (adb shell nc to 10.0.2.2 (inside the emulator): HTTP/1.1 200 OK))

</details>

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Launch smoke, trainee Today loads: Assertion is false: "Today's workout.*|This week|Rest day|Recovery is part of the plan|View summary|Needs you|Choose mode|preparing your plan" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 8s (0 drop(s) seen); theme light: steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 61 s
- theme: mean screenshot luminance: light 0.916 (16), dark — (0)
