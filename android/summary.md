### Device gate · android · FAIL

- light: 3 of 13 flows failed

Flows (13): `device/z12-40/1-day-moves.yaml`, `device/z12-44/1-workout-tab.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`, `flows/v3/F01-first-install.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F02b-auth-errors.yaml`, `flows/v3/F03-first-workout.yaml`, `flows/v3/F04-plan-deviation.yaml`, `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 13 | 10 | 3 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Z12-40 Moving between days (swipe, cached days, header): Assertion is false: "Email field holds [o], expected aarav.ontrack@demo.fitbud.test" is visible (not retried: not an infrastructure failure)
- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): Assertion is false: "How to do it" is visible (not retried: not an infrastructure failure)
- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): Element not found: Text matching regex: How to do it (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 8s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen)
- build: cache-hit in 52 s
- theme: mean screenshot luminance: light 0.903 (39), dark — (0)
