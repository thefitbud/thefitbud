### Device gate · ios · FAIL

- light: 4 of 7 flows failed

Flows (7): `flows/auth/role-select.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 7 | 3 | 4 | 1 |

<details><summary>Failed flows</summary>

- light · Role select is skipped for single-role accounts: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee Progress: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee settings and sign out: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee Today: Assertion is false: ".*reviewed your check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 130 s
- theme: mean screenshot luminance: light 0.883 (39), dark — (0)
