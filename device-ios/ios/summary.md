### Device gate · ios · FAIL

- light: 2 of 4 flows failed

Flows (4): `flows/trainer/attention.yaml`, `flows/trainer/checkin-review.yaml`, `flows/trainer/clients.yaml`, `flows/trainer/notes-more.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 4 | 2 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · Trainer Attention and exception: Assertion is false: "Note \(only you\)" is visible
- light · Trainer reviews a check-in: No visible element found: "Open Meera Iyer's reviewed check-in"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 173 s
- theme: mean screenshot luminance: light 0.927 (16), dark — (0)
