### Device gate · ios · FAIL

- light: 2 of 8 flows failed

Flows (8): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`, `flows/auth/sign-in-code.yaml`, `flows/v3/F01-first-install.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F02b-auth-errors.yaml`, `flows/v3/F16-expiry-errors-ended.yaml`, `flows/v3/F17-role-switch.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 8 | 6 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · Launch smoke, trainee Today loads: Assertion is false: ".*reviewed your check-in.*" is not visible
- light · F17 Role select, switch to coach view and Back (Z12-49): No visible element found: "Switch role"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 121 s
- theme: mean screenshot luminance: light 0.876 (27), dark — (0)
