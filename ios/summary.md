### Device gate · ios · FAIL

- light: 2 of 2 flows failed

Flows (2): `device/launch/1-trainee-today.yaml`, `device/launch/2-trainer-attention.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 2 | 0 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · Launch smoke, trainee Today loads: Assertion is false: id: sign-in-identifier, focused is visible
- light · Launch smoke, trainer Attention loads: Assertion is false: id: sign-in-identifier, focused is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: full in 1819 s
- theme: mean screenshot luminance: light 0.881 (2), dark — (0)
