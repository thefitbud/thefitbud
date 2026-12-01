---
id: QA-1
title: "Finish and merge PR #641: every flow signs in through one shared helper"
batch: QA-FIX
depends_on: []
lane: qa
files_owned:
  - PR #641's branch `claude/quirky-maxwell-aq9cnz` (merge `main` into it only)
frames: []
model: haiku (update branch), sonnet reviewer
size: S
---
## Outcome
PR #641 is merged, so every sign-in path uses `common/enter-email.yaml` and `common/submit-password.yaml`, with no taps on placeholders.

## Steps
1. `gh pr update-branch 641` (a merge, not a rebase). No code changes.
2. Wait once for `ci`, `e2e`, `banned-strings`, `device-harness-tests` and `device-report`.
3. Start a fresh Sonnet reviewer. Give it the PR body (its "Acceptance criteria" are the spec), `apps/mobile/.maestro/README.md` and the diff.
4. Merge with a merge commit if the reviewer says PASS **and** every red device row is one of these known failures, at the same step:
   - z12-29/1 at "How FitBud handles your data.", z12-36/2 at "Something different", F17 at "Switch role" (QA-4);
   - iOS trainee Today waits after 00:00 IST (QA-2);
   - the Android read-back `Email field holds [placeholder]` (QA-3).

   Anything else red: one fix round, limited to the flow files #641 already touches, then report.
5. #641 has no diff of yours, so mark the QA-1 row `done (#641)` in QA-2's PR.

## Do not
- Fix the known failures here. Add retries. Touch app code.
