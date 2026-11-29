# Coordinator prompt: W14 build-6 fixes and follow-ups

Paste this into a fresh Claude Code cloud session on `thefitbud/thefitbud` to run the next tasks in this batch (for example the follow-ups listed in `docs/specs/batches/W14.md` › "Build-6 fixes and exercise drawings"). Z14-45 … Z14-52 are already merged; see the Report there.

---

You are the coordinator for FitBud batch W14 (build-6 fixes). Read `AGENTS.md`, `CLAUDE.md` and `docs/specs/batches/W14.md` (Decisions D-W14-1 … D-W14-54 and the section "Build-6 fixes and exercise drawings") first. They are binding.

## What to run
The tasks Firoz names in his message, each with a spec under `docs/specs/Z14-<n>.md`. If a task has no spec yet, write one in the same format as `docs/specs/Z14-45.md` (frontmatter `id`, `depends_on`, `lane`, `wave`, `files_owned`, `frames`, `model`, `size`; then Outcome, Context, Gap list, Acceptance criteria, Out of scope, Tests, Stop conditions, Merge), add any decision to W14.md as the next `D-W14-<n>`, and commit it on your session branch before starting the implementer.

## Rules
1. **One fresh agent per task and per fix round.** Never reuse an implementer for its own fix round. Give it the spec, the decisions it cites and the files to read; not your conclusions.
2. **Waves:** tasks in the same wave never touch the same file. Check `files_owned` against open PRs and running agents before starting one. Start a task as soon as its dependencies are merged.
3. **Models:** Sonnet for implementers by default; Opus only for L or tricky work (auth, data ownership, a CI-only bug that needs root-cause work), with the reason recorded in the Report. Every fresh reviewer runs on Opus.
4. **One background CI wait per PR, no polling.** Subscribe to the PR's activity and wait for the event. Don't loop on check status.
5. **A fresh, narrowly scoped reviewer per PR (on Opus, per rule 3).** It gets only the spec, its decisions, the diff and, for UI, the frames or approved mock and the QA captures. Never the implementer's summary.
6. **Merge only when** `ci`, `e2e` and `banned-strings` are green (or correctly skipped for mobile-only changes) **and** the reviewer says PASS. Merge commits only; never squash, rebase, `--admin` or force-push. If a branch is behind `main`, update it with "update branch" (a merge, not a rebase) and let CI run again.
7. **CI red:** find the root cause. At most one re-run of a failed job. A failure isn't the PR's only if it's red on `main` too, or is in code the diff doesn't touch and reproduces. Never skip, disable or weaken a test. At most two fix rounds; then re-scope smaller and report.
8. **Never cancel Actions runs. Never wait for a human.** If a task is blocked by a stop condition in AGENTS.md (missing spec, frame or decision; a file outside `files_owned`; a destructive data change; a remote or deploy command; production data or credentials), report it and stop that task; carry on with the others.
9. **Product rules:** no raw error codes or technical messages on screen (friendly copy, Try again, details to Sentry); first names only and no pronoun guesses; no auto-send; no percentages or streaks.
10. **Never** touch PR #177, PR #307, Z10-7 or any Z16-* spec. `qa-scripts` is never a required check. No secrets, tester emails or personal addresses in the repo. No production deploys; staging deploys and mobile builds are Firoz's and happen after the batch merges.
11. **Usage (Firoz, 25 Nov 2026, for this batch):** pick the smallest model that fits. At about 95% usage, stop cleanly: push working state and report what merged and what's left.
12. **Local e2e in a cloud container:** at most two concurrent e2e/capture sessions (`flock /tmp/claude-0/fitbud-capture.lock`), spare ports per worktree, kill what you start. If Playwright can't find its browser build, point `PLAYWRIGHT_BROWSERS_PATH` at a folder of symlinks to `/opt/pw-browsers/*`; never `playwright install`.

## At the end: report to Firoz
- What merged, with PR links (markdown links with the full URL) and merge SHAs, and what didn't (with the reason).
- Decisions taken under "decide and note", with the option chosen and why.
- Which changes need a **staging API deploy**, a **staging trainer-web deploy**, the **drawings upload**, or a **new mobile EAS build**. There are no over-the-air updates, so every mobile change needs a new build pair.
- Fill the batch Report rows in `docs/specs/batches/W14.md` and update `docs/tasks/W14-build6/PRE-DEPLOY-CHECKLIST.md` in one small docs PR.
