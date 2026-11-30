### Device gate · ios · FAIL

- light: 3 of 9 flows failed

Flows (9): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/auth/role-select.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 9 | 6 | 3 | 1 |

<details><summary>Failed flows</summary>

- light · Trainee logs meals: Assertion is false: id: notice-banner is not visible
- light · Trainee Today: No visible element found: ".*kcal eaten.*"
- light · Trainee logs a workout: Assertion is false: ".*Loading your day.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 162 s
- theme: mean screenshot luminance: light 0.9 (29), dark — (0)
