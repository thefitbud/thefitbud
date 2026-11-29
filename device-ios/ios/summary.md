### Device gate · ios · FAIL

- light: 4 of 13 flows failed

Flows (13): `flows/auth/role-select.yaml`, `flows/auth/sign-in-code.yaml`, `flows/auth/sign-in-password.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`, `flows/trainer/attention.yaml`, `flows/trainer/checkin-review.yaml`, `flows/trainer/clients.yaml`, `flows/trainer/notes-more.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 13 | 9 | 4 | 1 |

<details><summary>Failed flows</summary>

- light · Role select is skipped for single-role accounts: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee Progress: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee settings and sign out: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee Today: Assertion is false: ".*reviewed your check-in.*" is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 113 s
- theme: mean screenshot luminance: light 0.905 (60), dark — (0)
