# F-MFX1-11 · Joining from an invite

Follows #744, which made invite links open the app. The screens behind the link now match the rest of the app, one step at a time: the invite → your details → the emailed code → "Email confirmed" → the intake form.

Decisions: D-MFX1-35 to D-MFX1-37 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md). What was wrong, and what happens now:

| # | Before | Now |
|---|---|---|
| 1 | An expired, revoked or used invite showed the whole form and failed at the end, sometimes as "You're already coaching with someone". | It is read first and says what it is, with the way on: sign in, or paste a new link. |
| 2 | A mobile number that another account uses ended in a server error with no way past it. | Said at the field. Another number, or none, joins without a new code (API: 409 `MOBILE_IN_USE`). |
| 3 | A mobile number with missing digits was dropped without a word. | Refused at the field. Empty is still fine. |
| 4 | After a wrong code, new digits were ignored until all six were deleted. | The next digit starts a new code. Also for signing in with a code and for a forgotten password. |
| 5 | Going back from the code, or a failed last step, meant a new code. | The code just sent, or the email already confirmed, still counts. |
| 6 | A signed-in person without a coach had no way out of this page. | **Sign out** is there. |
| 7 | In the intake, "Submit intake" did nothing visible when the missed question was off screen. | The bar says that some answers are still needed. |
| 8 | The invite page told people without a link to tap "Have a code?", which the app doesn't have. | It says to come back to the page after installing and tap **Open in FitBud**. |
| 9 | An email that already has an account ended in a server error after the code, and signing in lost the invite. | "You already have an account" with **Sign in**; the same invite opens again after it, with nothing to fill in (API: 409 `ACCOUNT_EXISTS`, D-MFX1-37). |
| 10 | An invite link tapped while signed in with a coach did nothing. | It opens over the client view, with **Not now** to go back. |
| 11 | On an iPhone the top of each code digit was cut off, and the whole code showed faintly behind the first box (Firoz, device test, 30 Dec 2026). The box in use was a little bigger than the others. | Whole digits, nothing behind them, six equal boxes. One component, so also for signing in, a forgotten password and Delete account. Signing in now says "Checking your code…", as the invite does, and a new code sent after going back starts with empty boxes. |

A wrong code is gone after going back and on again, an answer that arrives after going back doesn't join behind the client's back, and an answer for one invite never lands on another one opened meanwhile (both from the review).

Invites last 14 days, so the frame's "7 days" is left out.

## Checked

Run on Expo web against the local API and demo seed: two clients joined from their invite, one with a number that was taken. Only the speed of two answers was changed, to photograph the loading states.

For D-MFX1-37, two of Rahul's clients (`aarav.ontrack`, `harpreet.ready`) joined Priya from a new invite, signed out at first: 409, sign in, the same invite, joined, the intake form.

| Step | Files |
|---|---|
| Reading the invite, details, what is missing, number taken | `1-*`, `2-*`, `3-*`, `12-*` |
| Code, wrong code, confirmed | `4-*`, `5-*`, `6-*` |
| Intake, answers missing | `7-*`, `8-*` |
| Used invite, unknown link, paste a link | `9-*`, `10-*`, `11-*` |
| Checking the code, typing the code (sign-in) | `15-*`, `16-*` |
| The email has an account; the same invite after signing in | `13-*`, `14-*` |

A browser does not cut text the way iOS does, so row 11 is worked out from React Native's iOS code and Inter's measurements: at size 24 a line of 21 loses 2.2 pt of each digit, as in the photo, and a line of 30 loses nothing. A sweep of every screen the mobile tests draw, and of the styles in the source, found no other text with a line lower than its letters.

No device run. On a phone, check that a link from WhatsApp opens the app, both when it is closed and when it is open, and that the code from the email is offered above the keyboard. "Continue on web" on the invite page still leads to trainer web, which has no page for clients (noted in #744).
