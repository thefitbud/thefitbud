### Device gate · android · PASS

Flows (9): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/auth/role-select.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 9 | 9 | 0 | 0 |

**Infra retries:** none

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 61 s
- theme: mean screenshot luminance: light 0.906 (33), dark — (0)
