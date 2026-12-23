### Device gate · ios · FAIL

- light: 4 of 11 flows failed

Flows (11): `flows/v3/F12-progress-weight.yaml`, `flows/v3/F13-notifications-deep-links.yaml`, `flows/v3/F15-settings-account.yaml`, `flows/v3/F16-expiry-errors-ended.yaml`, `flows/v3/F17-role-switch.yaml`, `flows/v3/F20-triage-nudge.yaml`, `flows/v3/F21-review-resolve-notes.yaml`, `flows/v3/F22-reply-question.yaml`, `flows/v3/F23-review-checkin.yaml`, `flows/v3/F24-session-diet-review.yaml`, `flows/v3/F25-clients-activity.yaml`

| theme | flows | passed | failed | Maestro exit |
|---|---|---|---|---|
| light | 11 | 7 | 4 | 1 |

<details><summary>Failed flows</summary>

- light · F15 More, reminders, account, help, profile, password, sign out (Z12-49): Assertion is false: "Use phone's time zone" is visible
- light · F22 Coach replies to a question (Z12-53): Assertion is false: "Answered|Undo|Needs you" is visible
- light · F23 Coach reviews a check-in (Z12-53): Assertion is false: "Undo|Check-ins|Reviewed|Reply sent" is visible
- light · F25 Clients, activity and client detail (Z12-53): Assertion is false: "about|Send reminder|Close|Cancel|Nothing open to remind about" is visible

</details>

**Device log:** clean

**Evidence (not part of the verdict):**

- build: cache-hit in 75 s
- theme: mean screenshot luminance: light 0.892 (56), dark — (0)
