### Device gate · android · FAIL

- light: 1 of 1 flows failed

Flows (1): `flows/v3/F17-role-switch.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 1 | 0 | 1 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F17 Role select, switch to coach view and Back (Z12-49): No visible element found: "Switch role" (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 9s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 73 s
- theme: mean screenshot luminance: light 0.887 (4), dark — (0)
