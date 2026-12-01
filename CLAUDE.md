# FitBud · notes for Claude Code

All rules are in AGENTS.md, shared with the Grok/Cursor planning bots. This file adds only what is specific to Claude Code.

@AGENTS.md

## Claude Code only

- **Running work (Claude Pro, Firoz, 1 Dec 2026):** one session per wave of `docs/tasks/PRIORITY.md`, started with FitBud UI's wave prompt (`WAVE = N`). The session is a light coordinator: a fresh implementer sub-agent per row (only its task file), a fresh small reviewer sub-agent per PR, and the session ends after the wave with "ready for device run". See AGENTS.md "Usage on Claude Pro"; it wins over any batch or RUN prompt that asks for parallel lanes.
- **Reviewer:** a fresh, small subagent per code PR, given the task file, its decisions, the diff and (for UI) the QA captures only, never the implementer's conclusions or summary. It does the visual check for UI tasks and answers PASS or a numbered list of confirmed problems.
- **Models (updated 1 Dec 2026 for Claude Pro):**
  - **Sonnet** for implementers and reviewers by default.
  - **Haiku** for mechanical work: merging `main` into a branch, checking CI status, PR-body touch-ups, copy-only edits.
  - **Opus** only when the task file says so with a reason or after a Sonnet attempt failed for a real complexity reason; record why in the PR.
  - A task's `model` field is the planner's default; PRIORITY.md's Model column wins where they differ.
- **Report:** a short final message (what merged with PR links and SHAs, what's left, decisions taken). Batch-file Report sections are filled only when a task file asks.

## Concurrency (replaces "No agent cap", Firoz, 1 Dec 2026)

The 3 Nov 2026 "No agent cap" decision assumed Max-seat headroom. On Claude Pro it no longer holds: run **one implementer sub-agent at a time** inside the wave session, two only for a PRIORITY.md `∥` pair. The coordinator itself stays light: it starts sub-agents, waits for CI once per PR, merges, and updates PRIORITY.md. Two lanes never own the same file. Local e2e or capture sessions: at most two at once (only with a `∥` pair), spare ports per worktree (`FITBUD_API_PORT` / `FITBUD_WEB_PORT`), and kill everything you started when you finish.
