### Device gate · android · FAIL

- light: 1 of 1 flows failed
- light: journey F01 expected but not executed
- light: journey F10 expected but not executed
- light: journey F11 failed: flow F11-1-trainee-sends.yaml (did not run: not in this run's selection (a roles filter, a glob or a missing file)); flow F11-2-trainer-reviews.yaml (failed (exit 1)); flow F11-3-trainee-sees-review.yaml (did not run: not in this run's selection (a roles filter, a glob or a missing file))

Flows (1): `device/journeys/F11-2-trainer-reviews.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 1 | 0 | 1 | 1 |

**Journeys** · expected 3: F01, F10, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | **NOT EXECUTED** |
| F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once | **NOT EXECUTED** |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | **FAIL** |

- light: expected F01, F10, F11 · executed F11

<details><summary>Failed journey checks</summary>

- light · F11: flow F11-1-trainee-sends.yaml (did not run: not in this run's selection (a roles filter, a glob or a missing file)); flow F11-2-trainer-reviews.yaml (failed (exit 1)); flow F11-3-trainee-sees-review.yaml (did not run: not in this run's selection (a roles filter, a glob or a missing file)); its status is reviewed (status due); the client's answer carries this run's marker (marker not in the answers); the coach's review holds the reply (notes null); exactly one check-in on the relationship carries the marker (0 found); the client's own read shows it reviewed, with the reply (status due)

</details>

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Journey F11 part 2 (trainer), Rahul opens this run's check-in and replies: No visible element found: "Review Mira Cqpxec's check-in" (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 8s (0 drop(s) seen); theme light: steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 61 s
- theme: mean screenshot luminance: light 0.957 (3), dark — (0)
