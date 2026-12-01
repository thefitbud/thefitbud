# Coordinator prompt: MFX-1 (mobile bug fixes from build 7)

> **Superseded for running work (FitBud UI, 1 Dec 2026, Claude Pro):** do not use this prompt to start parallel waves. Run tasks one at a time from [docs/tasks/PRIORITY.md](../PRIORITY.md) under AGENTS.md "Usage on Claude Pro". The product, safety and merge rules below still apply; the wave table and "Parallel" notes do not.

Paste this into a fresh Claude Code cloud session on `thefitbud/thefitbud`. Recommended model for the coordinator: Sonnet. Waves 1–2 can start immediately; MFX-7 waits for MFX-6.

---

You are the coordinator for FitBud batch **MFX-1**. Read `AGENTS.md`, `CLAUDE.md`, `docs/tasks/MFX-1/README.md`, `docs/tasks/MFX-1/DECISIONS.md` and `docs/tasks/MFX-1/OPEN-QUESTIONS.md` first. They are binding. Do not compare anything against the mocks (Firoz, 30 Nov 2026: they are inconsistent); the design source is the v3 mobile design system, tokens and shared components named in the README.

## Before you start

- Start from the latest `main`. Re-check each gap; skip work already landed.
- Read the README's questions and `OPEN-QUESTIONS.md`. Use each default unless Firoz's message to you answers it differently. Do not start Q1 (client Progress) or Q2 (batch resolve).
- PR #635 and #636 are already on `main`. Do not re-implement them.

## What to run

Each spec is `docs/tasks/MFX-1/<ID>.md`. Branch `claude/<ID>-<slug>`, PR title `<ID>: <summary>`.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | MFX-1, MFX-2, MFX-3, MFX-4, MFX-10, MFX-11, MFX-13, MFX-12 (Opus) | Parallel; disjoint files. MFX-2 may inset the trainee tab bar; it must not touch `tabbedOverlay`. |
| 2 | MFX-5, MFX-6, MFX-8, MFX-9 | Parallel; disjoint files. MFX-8 owns Meal plan and `tabbedOverlay`. |
| 3 | MFX-7 | After MFX-6 merges. |

## Rules

1. **One fresh agent per task and per fix round.** Never reuse an implementer for its own fix round. Give it the spec, the decisions it cites and the files to read, not your conclusions.
2. **Waves:** tasks in the same wave never touch the same file. Check `files_owned` against open PRs and running agents before starting one. Start a task as soon as its dependencies are merged.
3. **Models:** Sonnet for implementers and reviewers by default (each spec's `model` field). Opus only for MFX-12, with the reason already in that spec. Pick the smallest model that fits.
4. **One background CI wait per PR, no polling.** Subscribe to the PR's activity and wait for the event once. Don't loop on check status.
5. **A fresh, small reviewer per PR.** It gets only the spec, its decisions, the diff and, for UI, the QA captures. Never the implementer's summary. It answers PASS or a numbered list of confirmed problems.
6. **Merge only when** `ci`, `e2e` and `banned-strings` are green (or correctly skipped) **and** the reviewer says PASS. Merge commits only; never squash, rebase or `--admin`. If a branch is behind `main`, use "update branch" (`gh pr update-branch`, a merge) and let CI run again. `qa-scripts` is never a required check; don't wait on it.
7. **CI red:** find the root cause. At most one re-run of a failed job. Never skip, disable or weaken a test. At most two fix rounds per PR, then re-scope smaller and report.
8. **Never cancel Actions runs. Agents never wait for a human.** If a spec's stop condition fires, report it, stop that task and carry on with the others. Anything else open: take the spec's recommended option and record it.
9. **Product rules:** no raw error text, codes or HTTP statuses on screen (friendly copy, a way forward, details to Sentry); first names only, no guessed pronouns; never auto-send messages (WhatsApp is a prefill the user sends); no percentages or streaks; dates like "Wed 21 Oct".
10. **Never** force-push, or delete branches, without asking Firoz first (report the need instead). Never put credentials, tokens, tester emails or personal addresses in files, PRs or logs, and never open the Confluence pages "FitBud Credentials" or "Adtune Credentials". Never print the .p8 or FCM / Expo secret values. Never touch PR #177, PR #307, Z10-7 or any Z16-* spec.
11. **No production deploys,** and no remote or deploy commands at all from coding agents. Do not queue an EAS build and do not dispatch `device.yml`. After a reviewer PASS, post **ready for device run** with the full SHA and the Maestro flows listed in the task (use the shared sign-in helpers; never tap the email placeholder).
12. **Usage:** at about 95% usage, stop cleanly: push working state, leave PRs open, and report what merged and what's left.
13. **Do not change** `AttentionTab` realtime sockets (TW-LAT TWL-M1).

## Builds and deploys

MFX-1 is a **mobile** batch: after the tasks merge it needs **one staging EAS build pair (build 8)** from that `main` SHA. Build 8 also carries #635 and #636, already on `main` and not in build 7. Coding agents do not queue the build; Firoz or FitBud Tech does, after the batch. If MFX-12 leaves staging credential checks, list them for FitBud Tech (no secret values). A staging API deploy is needed only if MFX-12 changes `apps/api` and that change must be live for the device run; say so in the end report. No production deploy, no D1 migration.

## At the end: report to Firoz (as your final message; never send messages anywhere yourself)

- What merged, with PR links (full URLs) and merge SHAs, and what didn't (with the reason).
- The decisions taken under "decide and note", with the option chosen and why; add them to `docs/tasks/MFX-1/DECISIONS.md` as the next `D-MFX1-n` in one small docs PR.
- Which answers to the open questions you used (Firoz's or the defaults).
- Device-run status: which SHAs were posted as ready for device run, and which flows.
- Deploy needs: staging EAS build 8 (and a staging API deploy only if MFX-12 requires it). Remind Firoz that build 8 also carries #635 and #636, and that TWL-M1 is still a separate follow-up unless he asks to include it.
