### Device gate · android · FAIL

- light: 1 of 2 flows failed

Flows (2): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 2 | 1 | 1 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Launch smoke, trainer Attention loads: maestro.android.DeviceServerDiedException: Device server died during 'viewHierarchy' on emulator-5554 (112ms since last byte, connection age 137582ms): StatusRuntimeException: UNAVAILABLE: End of stream or IOException (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: unsteady — logcat stream restarted 1 time(s); boot: steady for 8 checks after 9s (0 drop(s) seen); theme light: steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 9s (0 drop(s) seen)
- build: full in 679 s
- theme: mean screenshot luminance: light 0.94 (2), dark — (0)
