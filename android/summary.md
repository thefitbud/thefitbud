### Device gate · android · FAIL

- light: 8 of 14 flows failed

Flows (14): `device/z12-40/1-day-moves.yaml`, `device/z12-44/1-workout-tab.yaml`, `device/z12-44/2-finish-workout.yaml`, `device/z12-44/3-no-plan.yaml`, `device/z12-46/1-no-plan.yaml`, `flows/v3/F01-first-install.yaml`, `flows/v3/F02-sign-in.yaml`, `flows/v3/F02b-auth-errors.yaml`, `flows/v3/F03-first-workout.yaml`, `flows/v3/F04-plan-deviation.yaml`, `flows/v3/F05-exercise-detail-rest.yaml`, `flows/v3/F06-interruptions.yaml`, `flows/v3/F06b-interruptions-offline.yaml`, `flows/v3/F06c-interruptions-end.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 14 | 6 | 8 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · Z12-40 Moving between days (swipe, cached days, header): Unknown error (not retried: no Maestro command log for the flow, so app steps cannot be ruled out)
- light · F01 Onboarding states, intake and waiting for the coach (Z12-49): Assertion is false: "Email field holds [you@example.com or 9876543210], expected vikram.onboarding@demo.fitbud.test" is visible (not retried: not an infrastructure failure)
- light · F03 First workout (start, keypad, log, record, rest, rest ended, finish early sheet): No visible element found: "Log workout|Start workout" (not retried: not an infrastructure failure)
- light · F04 Plan deviation (swipe to skip, Undo, edit a logged set, mark not done, exercise menu, skip exercise): No visible element found: "Log workout|Start workout" (not retried: not an infrastructure failure)
- light · F05 Exercise detail and rest (How to, History, rest +15 / −15 / Skip, rest ended): No visible element found: "Log workout|Start workout" (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 1 (minimise, kill and resume, pause, discard confirm): No visible element found: "Log workout|Start workout" (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 2 (offline mid-workout, W-20): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)
- light · F06 Interruptions, part 3 (back online; light finishes early, dark discards): Assertion is false: "Minimise workout" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: unsteady — logcat stream restarted 1 time(s); boot: steady for 8 checks after 11s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 76 s
- theme: mean screenshot luminance: light 0.931 (28), dark — (0)
