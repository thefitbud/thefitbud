### Device gate · ios · FAIL

- light: 2 of 11 flows failed

Flows (11): `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`, `flows/v3/F07-diet-day.yaml`, `flows/v3/F08-log-it-myself.yaml`, `flows/v3/F09-diet-edit-delete-late.yaml`, `flows/v3/F10-offline-sync.yaml`, `flows/v3/F10b-offline-sync-offline.yaml`, `flows/v3/F10c-offline-sync-reconnect.yaml`, `flows/v3/F11-weekly-checkin.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 11 | 9 | 2 | 1 |

<details><summary>Failed flows</summary>

- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): Element not found: Text matching regex: How to do it
- light · F11 Weekly check-in, sent, and a reviewed one (Z12-46): No visible element found: "Acknowledged|Reviewed.*|.* · reviewed"

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 133 s
- theme: mean screenshot luminance: light 0.898 (22), dark — (0)
