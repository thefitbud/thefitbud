### Device gate · ios · FAIL

- light: 4 of 13 flows failed

Flows (13): `flows/auth/role-select.yaml`, `flows/auth/sign-in-code.yaml`, `flows/auth/sign-in-password.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`, `flows/trainer/attention.yaml`, `flows/trainer/checkin-review.yaml`, `flows/trainer/clients.yaml`, `flows/trainer/notes-more.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 13 | 9 | 4 | 1 |

<details><summary>Failed flows</summary>

- light · Trainee sends a check-in: Assertion is false: ".*Loading your day.*" is not visible
- light · Trainee Progress: Assertion is false: ".*Something went wrong.*" is not visible
- light · Trainee settings and sign out: No visible element found: "What your coach can see"
- light · Trainer Attention and exception: Assertion is false: id: review-sheet-resolve is not visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 2100 s
- theme: mean screenshot luminance: light 0.934 (47), dark — (0)
