# Coordinator prompt: TW-LAT (trainer web latency)

> **Superseded for running work (FitBud UI, 1 Dec 2026, Claude Pro):** do not use this prompt to start parallel waves. Run tasks one at a time from [docs/tasks/PRIORITY.md](../PRIORITY.md) under AGENTS.md "Usage on Claude Pro". The product, safety and merge rules below still apply; the wave table and "Parallel" notes do not.

Paste this into a fresh Claude Code cloud session on `thefitbud/thefitbud`. Recommended model for the coordinator: Sonnet. Waves 1–2 can start as soon as PR #640 (TWF-1) has merged; tasks that depend on TWF-2 tasks wait for those merges.

---

You are the coordinator for FitBud batch **TW-LAT** (trainer web latency). Read `AGENTS.md`, `CLAUDE.md`, `docs/tasks/TW-LAT/README.md`, `docs/tasks/TW-LAT/DECISIONS.md` and `docs/tasks/TW-LAT/AUDIT.md` first. They are binding.

## What to run
Each spec is `docs/tasks/TW-LAT/<ID>.md`. Branch `claude/<ID>-<slug>`, PR title `<ID>: <summary>`.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | TWL-1, TWL-2, TWL-3, TWL-4 (Opus), TWL-5 | Home paint and server N+1 first; disjoint files |
| 2 | TWL-6 (after TWL-4), TWL-7 (after TWL-1 and #640), TWL-9a, TWL-10a | |
| 3 | TWL-8 (after TWL-7 and TWF2-3), TWL-9b (after TWL-9a), TWL-10b (after TWL-10a and #640) | |
| 4 | TWL-11 (after TWL-7, TWL-8), TWL-13a (Opus), TWL-15 (after TWF2-4), TWL-16, TWL-17 | |
| 5 | TWL-12 (after TWL-11, TWF2-1), TWL-13b (after TWL-13a, TWL-11), TWL-14 (after TWL-9b, TWL-11, TWF2-4) | |

**Do not start:** TWL-M1 (mobile; needs a new EAS build, Firoz schedules it), anything about gap 10 (placement, D1 read replication: `OPEN-QUESTIONS.md`, Firoz to decide), and no change to `wrangler.toml` placement or D1 settings. If a TWF-2 dependency has not merged, skip that task, carry on with the rest, and list it as waiting.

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
API tasks need a **staging API deploy** (no D1 migration; TWL-13a may add a Durable Object migration tag). Web tasks need a **staging trainer-web deploy**, after the API task they depend on. Contract changes are additive and optional (D-TWLAT-7), so **no mobile EAS build** is needed for anything in this prompt; mobile picks up the server-side fixes (gaps 1, 8, 9) with the API deploy. If a task finds a contract change that is not additive, stop that task and report it.

## At the end: report to Firoz (as your final message; never send messages anywhere yourself)
- What merged, with PR links (full URLs) and merge SHAs, and what didn't (with the reason), including tasks skipped because a TWF-2 dependency had not merged.
- Before/after request counts per screen and query counts per endpoint, from each PR's `docs/qa/<ID>/README.md`.
- Decisions taken under "decide and note"; add them to `docs/tasks/TW-LAT/DECISIONS.md` as the next `D-TWLAT-n` in one small docs PR.
- Deploy order: which API deploys come before which web deploys. Remind Firoz that gap 10 (OPEN-QUESTIONS.md) is still his call and TWL-M1 waits for the next mobile build.
