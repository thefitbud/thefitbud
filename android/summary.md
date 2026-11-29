### Device gate · android · FAIL

- light: 2 of 9 flows wrote no JUnit report
- light: 2 of 7 flows failed
- light: journey F10 failed: flow F10-1-online.yaml (failed (exit 1)); flow F10-2-offline.yaml (skipped: an earlier step of journey F10 failed); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed)

Flows (9): `device/journeys/F01-intake.yaml`, `device/journeys/F10-1-online.yaml`, `device/journeys/F10-2-offline.yaml`, `device/journeys/F10-3-reconnect.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`, `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 7 | 5 | 2 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **FAIL** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | PASS |

- light: expected F01, F10, F11 · executed F01, F10, F11

<details><summary>Failed journey checks</summary>

- light · F10: flow F10-1-online.yaml (failed (exit 1)); flow F10-2-offline.yaml (skipped: an earlier step of journey F10 failed); flow F10-3-reconnect.yaml (skipped: an earlier step of journey F10 failed); weight 75.5 kg saved exactly once on Neel Laxrpn (not on the server); the client's own read shows the same weight once (0 on the client's read); waist 94.3 cm saved exactly once on Neel Laxrpn (not on the server); the client's own read shows the same waist once (0 on the client's read); API reachable from the device before (no probe recorded); API unreachable from the device offline start (no probe recorded); API unreachable from the device offline end (no probe recorded); API reachable from the device after (no probe recorded); Android airplane mode was on while offline (airplane_mode_on=unknown)

</details>

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Journey F10 part 1 (online), a fresh client signs in and loads the screens used offline: Assertion is false: "Log weight" is visible (not retried: not an infrastructure failure)
- light · Launch smoke, trainee Today loads: Assertion is false: "Today's workout.*|This week|Rest day|Recovery is part of the plan|View summary|Needs you|Choose mode|preparing your plan" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 9s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 72 s
- theme: mean screenshot luminance: light 0.917 (16), dark — (0)
