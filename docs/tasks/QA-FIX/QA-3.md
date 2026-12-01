---
id: QA-3
title: "Android sign-in: the typed email always sticks"
batch: QA-FIX
depends_on: [QA-1]
lane: qa
files_owned:
  - apps/mobile/.maestro/common/enter-email.yaml (from #641)
  - apps/mobile/src/screens/auth/SignInScreen.tsx and its tests (only if the cause is in the app)
  - scripts/qa/device/harness.test.mjs (only the enter-email expectations)
  - docs/qa/QA-3/FINDINGS.md (new, short)
frames: []
model: sonnet
size: M
---
## Outcome
On Android, the email typed into `sign-in-identifier` is always in the field before submit, including the second sign-in after Sign out (F16) and after a cold launch.

## Context
- Handoff item 2. Failing runs: 46335888469 and 46335088756 on `main`, and 46365962393 (#641, F16 after Sign out). The read-back says `Email field holds [you@example.com or 9876543210]`, so the typed text never reached the field.

## Steps
1. Read the failing runs' artifacts with `gh run view <id> --log-failed` / `gh run download` (screenshots and hierarchy only). Decide which of these it is:
   - (a) the keyboard isn't attached yet even though `focused: true`;
   - (b) the app resets or remounts the field after typing (auth state settling after Sign out);
   - (c) a Maestro `inputText` race.

   Write 5–10 lines in `FINDINGS.md` with the evidence.
2. Fix where the cause is:
   - (b) in `SignInScreen.tsx`: don't reset or remount the identifier once the user has typed, and add a unit test.
   - (a) or (c) in `enter-email.yaml`: wait for a stable signal before typing. One retype is allowed only when the read-back shows the placeholder, and it must log "retyped email after empty read-back".

## Acceptance criteria
- [ ] The cause is named in FINDINGS.md with evidence.
- [ ] PR device smoke with `Device flows: launch,F02-sign-in.yaml,F16-expiry-errors-ended.yaml` has no read-back failure on Android in two runs.
- [ ] No placeholder taps. No unconditional retypes. The harness test from #641 still passes.
- [ ] If app code changed: `pnpm --filter @fitbud/mobile lint typecheck test` passes.

## Do not
- Touch `common/sign-in-password.yaml`, `submit-password.yaml` or other flows.
