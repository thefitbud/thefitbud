# F-MFX1-8 · Delete account for both roles, End coaching on mobile

A trainer can now delete their account on the phone. Before, only clients could; trainers had to use the web. Same endpoints, contracts and rules as before, no API or database change.

**Trainer:** More → **Delete account** → type DELETE → password or code → archived for 6 months. While clients are still coached, the page says how many and leads to Clients instead. There, a client's page → ⋯ → **End coaching** → confirm.

**Client:** the same screen as before, now also at More → **Delete account** (it was only under Account → Privacy), and beside Sign out during the intake and while waiting for the plan.

Decisions: D-MFX1-30 to D-MFX1-32 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md). Smaller choices:

| # | Choice | Why |
|---|---|---|
| 1 | If the number of active clients can't be read, the page opens as usual. | The server checks again and refuses; the same message then shows. |
| 2 | Open invites don't count as active clients. | The server doesn't count them, and an invite from a deleted trainer can't be accepted. |
| 3 | "Already ended" from the server counts as done. | Coaching was ended on the web, or by a tap whose answer got lost. |
| 4 | "Before you start" keeps its own line about closing an account by email. | That page already says how. |

## Checked

Run on Expo web against the local API and demo seed, nothing stubbed: a trainer with two clients was told to end coaching first, ended both, deleted the account, saw the archived notice, signed in again and reactivated. A client deleted, signed in again and reactivated. The offline message is from a cut connection.

| Step | Files |
|---|---|
| Trainer's More | `1-coach-more-*` |
| Clients still coached | `2-coach-active-clients-*` |
| End coaching: menu, question, offline, ended | `3-client-menu-*`, `4-end-coaching-*`, `5-coaching-ended-*` |
| Delete: confirm, password, archived, back again | `6-coach-confirm-*`, `7-coach-password-*`, `8-archived-*`, `9-coach-reactivate-*` |
| Client: More, waiting for the plan, intake | `10-client-more-*`, `11-client-waiting-*`, `12-client-intake-*` |

No device run. On a phone, check that the keyboard doesn't cover the DELETE and password fields, and that Android back closes the page.
