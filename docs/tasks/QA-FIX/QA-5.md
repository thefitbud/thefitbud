---
id: QA-5
title: "iOS notice banner hold is capped; flows drain it by testID"
batch: QA-FIX
depends_on: [QA-2]
lane: qa+mobile
files_owned:
  - apps/mobile/src/components/notice/noticeQueue.ts and noticeQueue.test.ts
  - apps/mobile/.maestro/common/wait-signed-in-home.yaml, common/wait-trainee-today-ready.yaml (banner drain step only)
  - scripts/qa/maestro-banner-drain.test.mjs (new)
frames: []
model: sonnet
size: S
---
## Outcome
A notice banner never stays on screen indefinitely (on iOS a pan hold without release kept it up for more than 15 s), and the shared waits drain it by `id: notice-banner`, not by its copy.

## Context
- Handoff follow-up: "The iOS 'reviewed your check-in' banner stays up longer than 15 s on the simulator (`NoticeHost.tsx` pan hold without release, or re-enqueue)". That caused 4 of 13 iOS failures in run 46318086750.
- Unmerged branch `claude/serene-dijkstra-sazrhf` (2 commits) already does this: it caps the hold in `noticeQueue.ts` with tests, drains by testID, and addresses its review nits. It predates #641 and also edits `device/z12-36/sign-in-password.yaml` (deleted by #641) and `common/sign-in-password.yaml`. **Start a new branch from `main`** and carry over only the files above.

## Acceptance criteria
- [ ] `noticeQueue` caps a held banner (the cap from the branch) and never re-enqueues the same notice forever. Unit tests from the branch pass.
- [ ] The two shared waits drain `id: notice-banner` with a bounded wait and never wait on banner copy.
- [ ] PR device smoke (`device-scope` runs every journey that uses the touched subflows): no new failures compared with the known list in QA-FIX/README.md. iOS launch passes.
- [ ] `pnpm --filter @fitbud/mobile lint typecheck test` and `node --test "scripts/qa/**/*.test.mjs"` pass.

## Do not
- Touch `common/sign-in-password.yaml`, `enter-email.yaml` or launch flows. Delete the old branch (report it instead).
