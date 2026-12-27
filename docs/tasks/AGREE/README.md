# AGREE · read the terms and agree before using FitBud

**Asked for by the owner, 27 Dec 2026:** "Our app should work as any app does: when we open an app it'll ask us to read the terms and agree. We should build that."
**Status:** built 27 Dec 2026 on `claude/magical-dijkstra-a09htc`. Not in [PRIORITY.md](../PRIORITY.md).
**Why it was needed:** privacy §6.1 already promised a consent box of its own and a record of the version each person agreed to. The invite screen only linked to the documents, and nothing was recorded.

Decisions: [DECISIONS.md](DECISIONS.md). Captures: [`docs/qa/AGREE-2/`](../../qa/AGREE-2/) (web), [`docs/qa/AGREE-3/`](../../qa/AGREE-3/) (phone).

## What people see

| Who | When | What |
|---|---|---|
| New client | On the invitation screen, before the code is emailed | The five documents and two boxes. "Join" does nothing until both are ticked. |
| Trainer, on web or phone | Once, after signing in | "Before you start": four documents and two boxes, then the workspace. |
| Client who already has an account | Once, after signing in | The same screen with the client documents. |
| Anyone, after a document changes | Next time they are online | "Our terms have changed", listing only the documents that changed. |

- The first box covers the terms and being 18 or over. The second is the consent to use of information, on its own, as privacy §6.1 says.
- Someone who does not agree can sign out, and is told where to write to close the account.
- Opening the phone app without a connection is never blocked. The question comes when the server is reachable.
- Signing out here does not delete logs the phone has not sent yet.

## Parts

| ID | Part | Where |
|---|---|---|
| AGREE-1 | Table, API, seed, account purge | `packages/core/src/legal-agreements.ts`, `apps/api/src/domain/legal-agreements.ts`, migration `0047_legal_agreements` |
| AGREE-2 | Trainer web page | `apps/trainer-web/src/auth/AgreementPage.tsx`, shown by `RequireAuth` |
| AGREE-3 | Phone screen and invitation boxes | `apps/mobile/src/screens/AgreementScreen.tsx`, `src/components/AgreementBoxes.tsx` |

API: `GET /me` returns `agreementsDue`. `POST /me/agreements` records them (409 `AGREEMENT_OUT_OF_DATE` when the version is no longer the current one). `POST /invitations/accept` takes the same list.

## Changing a legal document

A test ties each document's version to what people read, and fails when that changes: the text, a value filled into it from `legal-config.ts` (a period, a limit, an address), the effective date, or the lawyer's sign-off.

1. Edit `docs/legal/published/*.md` and run `node docs/legal/published/build-documents.mjs`, or change `packages/core/src/legal-config.ts`.
2. Choose, in `packages/core/src/legal-agreements.ts`:
   - **The meaning changed:** set a new `version` for that document. Everyone it applies to is asked again.
   - **A typo or layout fix:** keep the version. Nobody is asked.
3. Update the pinned hash in `legal-agreements.test.ts`.

The API and trainer web must be deployed together after a version change, so that the page shows the text the API asks about. A phone app with older text opens the web page instead.

## Before launch

The steps are in [manual-steps.md](../manual-steps.md). The published documents still say "not yet in force", and 13 legal values are empty (D-W14-31). People can agree today, but to that draft text. Get the lawyer's sign-off first, or bump the versions when it arrives and everyone is asked once more. The test above fails when the sign-off or a missing value is filled in, so this cannot be forgotten.

## Known limits

- Someone who does not agree can close the account only by email, because the in-app button is behind this step. It comes back after agreeing.
- If the phone app was opened offline, the question replaces the open screen when the connection returns. Logs are safe; text typed into an unsaved form is not.
- No run on a real phone yet. The phone screens were checked in the browser preview.

## Checks (27 Dec 2026)

| Check | Result |
|---|---|
| Build, lint and type checks for the whole repo | Pass |
| Unit and API tests, all packages | API 2,100, phone 2,859, trainer web 1,297, shared packages 640: all pass |
| Full trainer web browser suite on a fresh demo database | 154 pass, 1 failed: "TW-20 review" named a check-in that drops out of the demo data from 27 Dec. Fixed on this branch; its file passes (8 of 8) |
| Banned wording scan, with the agreement page added | Pass |
| Phone flow against the local API in the browser preview | A new client joins with the emailed code and is not asked twice; an existing client agrees and the app opens. iPhone size in light, Android size in dark |
| Breaking each rule on purpose (server, web, phone) | 20 of 20 noticed by the tests |
| Independent review | Two problems found, both fixed: unsent logs lost on sign-out (D-AGREE-13), and a version test that missed filled-in values (D-AGREE-4). The second look passed |
| Real phone, staging | Not run |
