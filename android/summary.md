### Device gate · android · PASS

Flows (4): `device/journeys/F01-intake.yaml`, `device/journeys/F11-1-trainee-sends.yaml`, `device/journeys/F11-2-trainer-reviews.yaml`, `device/journeys/F11-3-trainee-sees-review.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 4 | 4 | 0 | 0 |

**Journeys** · expected 2: F01, F11

| journey | light |
|---|---|
| F01 intake: fresh invite → intake saved in progress → submitted → waiting for review | PASS |
| F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed | PASS |

- light: expected F01, F11 · executed F01, F11

**Infra retries:** none

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 9s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 70 s
- theme: mean screenshot luminance: light 0.938 (9), dark — (0)
