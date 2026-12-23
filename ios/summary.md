### Device gate · ios · FAIL

- light: 5 of 10 flows failed

Flows (10): `flows/v3/F26-ended-reactivation.yaml`, `flows/v3/F27-offline-loading-errors.yaml`, `flows/v3/F28-settings-inperson-signout.yaml`, `flows/v3/F29-future-days.yaml`, `flows/v3/F30-trainer-back.yaml`, `flows/v3/F31-trainee-back.yaml`, `flows/v3/F32-client-profile-from-name.yaml`, `flows/v3/F33-workout-note.yaml`, `flows/v3/F34-meal-plan-tabs.yaml`, `flows/v3/F35-diet-edit-earlier-meals.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 10 | 5 | 5 | 1 |

<details><summary>Failed flows</summary>

- light · F26 Ended client and reactivation (Z12-53): Assertion is false: id: clients-filter-ended is visible
- light · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): No visible element found: "Meera.*"
- light · F29 Future days are view only (Z12-39): Assertion is false: ".*Logging opens on the day\..*" is not visible
- light · F31 Trainee back on both platforms (Z14-25): Element not found: Id matching regex: tab-progress
- light · F33 Workout note (type a note on the summary, save it, see it): Assertion is false: "View summary" is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 148 s
- theme: mean screenshot luminance: light 0.923 (24), dark — (0)
