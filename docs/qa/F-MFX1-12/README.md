# F-MFX1-12 · Fixes from Firoz's device test, 30 Dec 2026

Firoz reported three things and asked for a look at what else is broken. Rows 1 to 3 are the report; the rest came from reading the same paths. Decisions: D-MFX1-38 to D-MFX1-50 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md).

| # | Before | Now | Needs |
|---|---|---|---|
| 1 | A lunch logged early in the day could not be sent: "The log time is before this item's window opened." | Accepted from the start of its day. One already stuck goes through with **Try again**. | API |
| 2 | A new client who deleted their account landed on "This invite was already used". | They land on Sign in. The link that opened the app opens its invite once. | App |
| 3 | During a trainer's deletion a spinner stood over Cancel, which still worked. | The button says "Deleting…" and nothing leads away until the answer comes. | App |
| 4 | With photos asked for on a meal, that meal could not be logged at all. | The photo never holds the log back. | API |
| 5 | A log made offline got the time it arrived, so an on-time meal read as late and a workout as minutes long. | It keeps the time it was made. | API |
| 6 | Sign-in and Reset password by mobile number: no code came. | It goes to the email address on that account, and the page says so. | Both |
| 7 | Asking an ended client to rejoin failed for good after one unanswered request, and the error showed behind the sheet. | A request that ran out makes room for the next. Errors show in the sheet. | Both |
| 8 | A workout started offline didn't ask for the effort rating, and the finish was refused later. Reopening it offline showed no sets. | It asks. The sets are there. | Both |
| 9 | Check-in answers saved offline could make the server refuse the submission. | The submission replaces the drafts still waiting. | App |
| 10 | **Enter code**, after coaching ended, joined at once, without showing whose invite it was or what to agree to. | It opens the invite's own page. | App |
| 11 | Coach: a second **Mark reviewed** swipe took back the first. An ended client's check-in still offered Reply and Mark reviewed. | Both are sent. The check-in is read only. | App |
| 12 | Android's Back on the code, reset and invite pages left the app. On an iPhone the keyboard could cover the field. | Back goes one page back. The field stays above the keyboard. | App |
| 13 | Refused logs showed the server's own sentence. | They say it in the client's words. | App |

## Checked

Expo web against the local API and demo seed, 393×852 light and 320×693 dark. The deletion request was held for four seconds and then dropped, to photograph it; no account was deleted.

| Screen | Files |
|---|---|
| Deleting (row 3), before and now | `1-deleting-before-*`, `1-deleting-*` |
| Code asked for with a mobile number (row 6) | `2-code-by-mobile-*` |

No device run. A browser has no hardware Back and no on-screen keyboard, so check on a phone: the delete page, the keyboard on the longer forms on an iPhone, Back on the code and reset pages on Android, and a set logged in flight mode with the app closed and opened again.
