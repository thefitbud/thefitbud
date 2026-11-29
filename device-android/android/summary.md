### Device gate · android · FAIL

- light: 5 of 13 flows failed

Flows (13): `flows/auth/role-select.yaml`, `flows/auth/sign-in-code.yaml`, `flows/auth/sign-in-password.yaml`, `flows/trainee/checkin.yaml`, `flows/trainee/meal-log.yaml`, `flows/trainee/progress.yaml`, `flows/trainee/settings.yaml`, `flows/trainee/today.yaml`, `flows/trainee/workout-log.yaml`, `flows/trainer/attention.yaml`, `flows/trainer/checkin-review.yaml`, `flows/trainer/clients.yaml`, `flows/trainer/notes-more.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 13 | 8 | 5 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Trainee sends a check-in: No visible element found: "Start" (not retried: not an infrastructure failure)
- light · Trainer Attention and exception: No visible element found: "Review QA Rohan" (not retried: not an infrastructure failure)
- light · Trainer reviews a check-in: No visible element found: "Review QA Rohan's check-in" (not retried: not an infrastructure failure)
- light · Trainer Clients: Assertion is false: ".*QA Rohan.*" is visible (not retried: not an infrastructure failure)
- light · Trainer note and More: Assertion is false: ".*QA Rohan.*" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: full in 435 s
- theme: mean screenshot luminance: light 0.945 (33), dark — (0)
