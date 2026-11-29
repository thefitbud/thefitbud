### Device gate · ios · FAIL

- light: 6 of 13 flows failed

Flows (13): `flows/auth/role-select.yaml`, `flows/auth/sign-in-code.yaml`, `flows/auth/sign-in-password.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`, `flows/trainer/attention.yaml`, `flows/trainer/checkin-review.yaml`, `flows/trainer/clients.yaml`, `flows/trainer/notes-more.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 13 | 7 | 6 | 1 |

<details><summary>Failed flows</summary>

- light · Trainee sends a check-in: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · Trainee settings and sign out: Assertion is false: "Date of birth" is visible
- light · Trainer Attention and exception: No visible element found: "Review QA Rohan"
- light · Trainer reviews a check-in: No visible element found: "Review QA Rohan's check-in"
- light · Trainer Clients: Assertion is false: ".*QA Rohan.*" is visible
- light · Trainer note and More: Assertion is false: ".*QA Rohan.*" is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 1682 s
- theme: mean screenshot luminance: light 0.941 (33), dark — (0)
