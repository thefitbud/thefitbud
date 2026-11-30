### Device gate · android · FAIL

- light: 2 of 4 flows failed

Flows (4): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/v3/F30-trainer-back.yaml`, `flows/v3/F31-trainee-back.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 4 | 2 | 2 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F30 Trainer back on both platforms (Z14-18): Assertion is false: id: attention-screen is visible (not retried: not an infrastructure failure)
- light · F31 Trainee back on both platforms (Z14-25): Assertion is false: id: trainee-today is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 52 s
- theme: mean screenshot luminance: light 0.701 (11), dark — (0)
