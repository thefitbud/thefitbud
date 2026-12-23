### Device gate · android · FAIL

- light: 5 of 14 flows failed

Flows (14): `flows/v3/F22-reply-question.yaml`, `flows/v3/F23-review-checkin.yaml`, `flows/v3/F24-session-diet-review.yaml`, `flows/v3/F25-clients-activity.yaml`, `flows/v3/F26-ended-reactivation.yaml`, `flows/v3/F27-offline-loading-errors.yaml`, `flows/v3/F28-settings-inperson-signout.yaml`, `flows/v3/F29-future-days.yaml`, `flows/v3/F30-trainer-back.yaml`, `flows/v3/F31-trainee-back.yaml`, `flows/v3/F32-client-profile-from-name.yaml`, `flows/v3/F33-workout-note.yaml`, `flows/v3/F34-meal-plan-tabs.yaml`, `flows/v3/F35-diet-edit-earlier-meals.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 14 | 9 | 5 | 1 |

**Infra retries:** none

<details><summary>Failed flows</summary>

- light · F22 Coach replies to a question (Z12-53): Assertion is false: "Answered|Undo|Needs you" is visible (not retried: not an infrastructure failure)
- light · F25 Clients, activity and client detail (Z12-53): Assertion is false: "about|Send reminder|Close|Cancel|Nothing open to remind about" is visible (not retried: not an infrastructure failure)
- light · F26 Ended client and reactivation (Z12-53): Assertion is false: id: clients-filter-ended is visible (not retried: not an infrastructure failure)
- light · F28 Settings, in-person meal log, sign out (Z12-52 meal steps): Assertion is false: "Log meal|Outcome|Modified|Something different" is visible (not retried: not an infrastructure failure)
- light · F33 Workout note (type a note on the summary, save it, see it): Assertion is false: "View summary" is visible (not retried: not an infrastructure failure)

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- adb: steady — logcat stream restarted 0 time(s); boot: steady for 8 checks after 10s (0 drop(s) seen); theme light: steady for 8 checks after 8s (0 drop(s) seen); retry (light): steady for 8 checks after 7s (0 drop(s) seen)
- build: cache-hit in 64 s
- theme: mean screenshot luminance: light 0.901 (38), dark — (0)
