### Device gate · android · FAIL

- light: 2 of 6 flows failed

Flows (6): `device/z12-29/1-delete-and-reactivate.yaml`, `device/z12-36/2-trainee-today-diet.yaml`, `device/z12-36/3-trainee-workout.yaml`, `device/z12-36/4-trainer-needs-you-nudge.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 6 | 4 | 2 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Z12-29 delete account from Privacy, archived notice, sign in again, reactivate: Assertion is false: "How FitBud handles your data\." is visible (not retried: not an infrastructure failure)
- light · Z12-36 trainee Today (TR-06a) and Diet (TR-07a): Assertion is false: "Something different" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 11s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 83 s
- theme: mean screenshot luminance: light 0.898 (17), dark — (0)
