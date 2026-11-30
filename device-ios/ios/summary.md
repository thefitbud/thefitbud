### Device gate · ios · FAIL

- light: 2 of 6 flows failed

Flows (6): `device/z12-29/1-delete-and-reactivate.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 6 | 4 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · Z12-29 delete account from Privacy, archived notice, sign in again, reactivate: Assertion is false: "Delete account" is visible
- light · Z12-36 trainee Today (TR-06a) and Diet (TR-07a): Assertion is false: "Something different" is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 71 s
- theme: mean screenshot luminance: light 0.917 (18), dark — (0)
