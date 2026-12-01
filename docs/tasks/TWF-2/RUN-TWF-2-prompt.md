# Coordinator prompt: TWF-2 (trainer web UI fixes, part 2)

> **Superseded for running work (FitBud UI, 1 Dec 2026, Claude Pro):** do not use this prompt to start parallel waves. Run tasks one at a time from [docs/tasks/PRIORITY.md](../PRIORITY.md) under AGENTS.md "Usage on Claude Pro". The product, safety and merge rules below still apply; the wave table and "Parallel" notes do not.

Paste this into a fresh Claude Code cloud session on `thefitbud/thefitbud` **after PR #640 (TWF-1) has merged**. Recommended model for the coordinator: Sonnet.

---

You are the coordinator for FitBud batch **TWF-2**. Read `AGENTS.md`, `CLAUDE.md`, `docs/tasks/TWF-2/README.md`, `docs/tasks/TWF-2/DECISIONS.md` and `docs/tasks/TWF-1/DECISIONS.md` first. They are binding. Do not compare anything against the trainer web mocks (Firoz, 30 Nov 2026: they are inconsistent); the design source is the v3-web design system, tokens and shared components named in the README.

## Before you start
- Confirm PR #640 is merged into `main`. If it is not, stop and report; do not start any task.
- Read the README's "Questions for Firoz". Use each default unless Firoz's message to you answers it differently. Q1 decides whether TWF2-4 changes `ClientRow.tsx`.

## What to run
| Wave | Tasks | Notes |
|---|---|---|
| 1 | TWF2-1, TWF2-2 | parallel; disjoint files |
| 2 | TWF2-3 | after TWF2-2 merges (both edit `ClientOverviewPage.tsx`) |
| 3 | TWF2-4 | after TWF2-1…3 merge |

Each spec is `docs/tasks/TWF-2/<ID>.md`. Branch `claude/<ID>-<slug>`, PR title `<ID>: <summary>`.

## Rules
1. **One fresh agent per task and per fix round.** Never reuse an implementer for its own fix round. Give it the spec, the decisions it cites and the files to read, not your conclusions.
2. **Waves:** tasks in the same wave never touch the same file. Check `files_owned` against open PRs and running agents before starting one. Start a task as soon as its dependencies are merged.
3. **Models:** Sonnet for implementers and reviewers by default (each spec's `model` field). Opus only where a spec says so, with the reason recorded in the report. Pick the smallest model that fits.
4. **One background CI wait per PR, no polling.** Subscribe to the PR's activity and wait for the event once. Don't loop on check status.
5. **A fresh, small reviewer per PR.** It gets only the spec, its decisions, the diff and, for UI, the QA captures. Never the implementer's summary. It answers PASS or a numbered list of confirmed problems.
6. **Merge only when** `ci`, `e2e` and `banned-strings` are green (or correctly skipped) **and** the reviewer says PASS. Merge commits only; never squash, rebase or `--admin`. If a branch is behind `main`, use "update branch" (`gh pr update-branch`, a merge) and let CI run again. `qa-scripts` is never a required check; don't wait on it.
7. **CI red:** find the root cause. At most one re-run of a failed job. Never skip, disable or weaken a test. At most two fix rounds per PR, then re-scope smaller and report.
8. **Never cancel Actions runs. Agents never wait for a human.** If a spec's stop condition fires, report it, stop that task and carry on with the others. Anything else open: take the spec's recommended option and record it.
9. **Product rules:** no raw error text, codes or HTTP statuses on screen (friendly copy, a way forward); first names only, no guessed pronouns; never auto-send messages (WhatsApp is a prefill the user sends); no percentages or streaks; dates like "Wed 21 Oct".
10. **Never** force-push, or delete branches, without asking Firoz first (report the need instead). Never put credentials, tokens, tester emails or personal addresses in files, PRs or logs, and never open the Confluence pages "FitBud Credentials" or "Adtune Credentials". Never touch PR #177, PR #307, Z10-7 or any Z16-* spec.
11. **No production deploys,** and no remote or deploy commands at all from coding agents. Staging deploys and mobile builds are done after the batch merges by Firoz or FitBud Tech.
12. **Usage:** at about 95% usage, stop cleanly: push working state, leave PRs open, and report what merged and what's left.
13. **Local e2e in a cloud container:** at most two concurrent e2e/capture sessions, spare ports per worktree (`FITBUD_API_PORT`/`FITBUD_WEB_PORT`), kill what you start. If Playwright can't find its browser build, point `PLAYWRIGHT_BROWSERS_PATH` at a folder of symlinks to `/opt/pw-browsers/*`; never `playwright install`.

## Builds and deploys
TWF-2 is trainer web only: no API change, no shared contract change, no migration, so it needs **one staging trainer-web deploy** after the batch and **no mobile EAS build**. If a task finds it needs an API or `packages/contracts` change, that is a stop condition: report it instead of making it.

## At the end: report to Firoz (as your final message; never send messages anywhere yourself)
- What merged, with PR links (full URLs) and merge SHAs, and what didn't (with the reason).
- The decisions taken under "decide and note", with the option chosen and why; add them to `docs/tasks/TWF-2/DECISIONS.md` as the next `D-TWF2-n` in one small docs PR, together with TWF2-4's `AUDIT-FINDINGS.md` follow-ups.
- Which answers to the README questions you used (Firoz's or the defaults).
- Deploy needs: staging trainer-web deploy only.
