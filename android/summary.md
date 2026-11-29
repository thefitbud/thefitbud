### Device gate · android · FAIL

- light: 1 of 2 flows failed

Flows (2): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 2 | 1 | 1 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Launch smoke, trainer Attention loads: Unknown error (not retried: no Maestro command log for the flow, so app steps cannot be ruled out)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: unsteady — logcat stream restarted 1 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 75 s
- theme: mean screenshot luminance: light 0.941 (2), dark — (0)
