---
id: DPF-1
title: "No raw error text: Nudge sheet 'Activity not found.' and the sign-in code screen's 'code 500'"
batch: DPF
depends_on: []
lane: api + mobile
wave: 8
files_owned:
  - apps/api/src/routes/notifications.ts (the nudge failure message mapping only, about lines 1000-1025) and its test
  - apps/mobile/src/trainer/sheets/NudgeSheet.tsx and its test
  - apps/mobile/src/trainer/ClientStatusScreen.tsx (`startNudge` and the sheet's `onSent` / refusal handling only)
  - apps/mobile/src/screens/auth/verifyCodeError.ts and verifyCodeError.test.ts
  - apps/mobile/src/screens/auth/authFlow.test.ts (only if it asserts the code text)
frames: []
model: sonnet
size: S
---
## Outcome
No technical text reaches the trainer's Nudge sheet or the trainee's sign-in code screen. Both show friendly copy with a way to retry, and the technical detail goes to Sentry.

## Context
Device pass on `b75a5323` (9–10 Dec 2026). Both are product bugs under Firoz's 20 Nov rule (D-DPF-4).
- Nudge sheet, Android dark, F20: the "Remind <client>" sheet with an "Overdue check-in" item selected shows a red "Activity not found." under the preview; Send reminder stays enabled and the sheet does not close. Trigger in the run: the light pass had already resolved the client's open items, so the sheet listed an item the server no longer had (a visited tab stays mounted, Z14-3, so `listExceptions` can be stale).
- Sign-in code screen, iOS light, F02b: red "Something went wrong (code 500). Try again." after the local API dropped one request ("Network connection lost"). Android shows the friendly copy.

## Gap list
Written against `main` at `b5ef3b3c`; re-check on the latest `main`.
- `apps/api/src/routes/notifications.ts:1008-1019`: any nudge failure code other than `RELATIONSHIP_ENDED`, `ACTIVITY_RESOLVED`, `NUDGE_LIMIT` and `NUDGE_RATE_LIMITED` falls through to the literal "Activity not found.". `NudgeSheet.tsx:336-338` prints the server message as it is.
- `ClientStatusScreen.tsx:312-345` (`startNudge`) builds the item list from `listExceptions`, which can be stale. It already shows the toast "Nothing open to remind about" (`:335`) when the list is empty.
- `apps/mobile/src/screens/auth/verifyCodeError.ts:36` returns `Something went wrong (code ${err.status}). Try again.` (D-QA1-4 chose this; D-DPF-4 replaces it).

## Acceptance criteria
- [ ] API: the fall-through maps to "That item is no longer open. Pick another or close this." (keep the code in the response body for logs). Unit test on the mapping, one case per code.
- [ ] Mobile: when the nudge answer is that fall-through code, the sheet refetches `listExceptions` (the one that built the list). If another open item exists the list is replaced and the first one is selected; if none, close the sheet and show the existing toast "Nothing open to remind about". Send reminder is disabled while the refetch runs. Test both branches.
- [ ] No nudge failure path leaves a string from the server's `message` that is not one of the curated lines above (the NudgeSheet already trusts four curated lines; keep that, and map anything else to "Couldn't send that reminder. Try again." with `reportError`).
- [ ] `verifyCodeError`: replace the line-36 text with "Something went wrong on our side. Try again." (the copy the check-in card already uses), and call `reportError("verifyCode", err)` with the status so Sentry keeps it. Update the unit test that asserts the code text. 401 and 429 copy unchanged.
- [ ] `rg "code \\$\\{" apps/mobile/src` finds no other user-facing status text on a screen path touched here; list anything found elsewhere in the PR as a follow-up, do not fix it.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- API mapping per code; the fall-through no longer returns "Activity not found.".
- NudgeSheet / ClientStatusScreen: stale item then refetch with one item left, and with none left.
- `verifyCodeError`: a 500 and a 502 give the friendly line and report the status.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| Android | Trainer, seeded client with open items | `F20-triage-nudge.yaml` (light) | Reminder sends |
| iOS | Trainee | `F02b*.yaml` (light) | Wrong code, expired code and a 500 each show friendly copy |
Plus the launch smoke on both platforms. The dark second-theme state (F20 after light) is handled in DPF-7, not here.

Flows for the coordinator's "ready for device run": `launch`, `flows/v3/F02b*.yaml`, `flows/v3/F20*.yaml`.
