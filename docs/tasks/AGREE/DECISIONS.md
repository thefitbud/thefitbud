# AGREE decisions

Decided 27 Dec 2026. The owner decided D-AGREE-1. The rest were taken by the implementing agent under "decide and note" and can be changed.

- **D-AGREE-1** (owner): people read the terms and agree inside the app, as in any other app.
- **D-AGREE-2**: **two boxes, neither ticked in advance.** One for the terms and being 18 or over, one for the use of information. Privacy §6.1 promises a separate box for consent. One "Agree" button without boxes would be quicker but would break that promise.
- **D-AGREE-3**: agreement is stored **per person, role, document and version**, with the time and whether it was web or phone. Someone who is both trainer and client agrees to each role's documents. Earlier versions stay as history. No IP address or device details are kept, because the policy does not mention them.
- **D-AGREE-4**: a version changes **only when someone decides it does**. A test fails when anything a person reads changes (text, filled-in values, sign-off), and the author picks between "ask everyone again" and "small correction". Asking again after every typo would teach people to tick without reading.
- **D-AGREE-5**: **people who already have an account are asked too**, once. Otherwise nobody who joined before this would have a record.
- **D-AGREE-6**: the apps stop at the agreement screen; **the API records but does not refuse other calls.** Refusing would break phones that have not updated yet, and would lose offline logs waiting to be sent.
- **D-AGREE-7**: accepting an invitation is **never refused** because of this list. If the documents changed while the screen was open, the person joins and is asked about the new version straight after.
- **D-AGREE-8**: **offline is not blocked** on the phone. Someone in a gym without signal can still log.
- **D-AGREE-9**: the phone shows its built-in text only when that is the version being agreed to. Otherwise it opens the public page, so nobody agrees to text they were not shown.
- **D-AGREE-10**: **no feature flag.** The release order (migration, API, then apps) is the switch: without the API there is nothing to ask.
- **D-AGREE-11**: agreement rows are **deleted with the account**, like the rest of the person's data. If the lawyer wants proof kept longer, the policy has to say so first.
- **D-AGREE-12**: demo people have already agreed, so test runs go straight in. Nova, the first-run trainer, has not, so the step can be tested.
- **D-AGREE-13** (after review): **signing out from the agreement screen keeps unsent logs on the phone.** The normal client sign-out warns about them first; this screen has no such warning, and it invites people to sign out. The same person gets them back at the next sign-in, and nobody else signing in on that phone can read or send them, as for an expired session (Z12-41).

**Cost:** nothing new to pay for. One small table, four or five rows per person and version, read in the same database trip `GET /me` already makes.
