# FitBud · rules for every agent

FitBud is an India-first coaching app for independent personal trainers: an MVP heading to a 20-trainer **closed** beta (TestFlight + Google Play closed testing). This file is the one rulebook for every agent (Grok/Cursor bots and Claude Code) and for developers. `CLAUDE.md` imports it and adds only Claude-specific notes.

Build the smallest coherent MVP that connects trainer expectations with low-friction trainee execution and surfaces meaningful exceptions to trainers. Do not broaden the product. A missing requirement is a question, not permission to invent a feature.

## Who does what

| Who | Does | Never |
|---|---|---|
| **Planning agents** (Grok bots in Cursor) | Turn `docs/tasks/` rows into task specs and batch files, check `main` for gaps, write decisions in. | Build product code, trigger Claude (no `@claude` comments, no API calls on the subscription). |
| **Coding agents** (Claude Code sessions) | One session per wave of `docs/tasks/PRIORITY.md`, coordinating a fresh sub-agent per task and a fresh reviewer per PR; merge and mark rows done (see "Usage on Claude Pro"). | Run remote or deploy commands, handle secrets. |
| **Firoz** (owner, tech@thefitbud.com) | Launches a batch, answers open decisions, does the manual steps (DNS, secrets, deploys, store consoles, device checks). | Review code line by line (see "No human code review"); review planning PRs (D-W3b-16). |

## Usage on Claude Pro (Firoz, 1 Dec 2026)

The Claude account moved from Max 5x to **Claude Pro**, and the MVP launch moved to the first week of January 2027. Usage is the scarce resource. This section overrides anything in this file, `CLAUDE.md`, batch files or `RUN-*-prompt.md` files that assumes heavy parallelism (including CLAUDE.md's former "No agent cap").

- **The queue is [`docs/tasks/PRIORITY.md`](docs/tasks/PRIORITY.md), run one wave per Claude session.** Firoz pastes the wave prompt with `WAVE = N`. That session is a **light coordinator**: it reads AGENTS.md and PRIORITY.md, and for each row of the wave, in order, starts a **fresh implementer sub-agent** given only the task file (and, for split tasks, its part). It never builds code itself. After each mobile task merges it posts **ready for device run** with the `main` SHA and flows, then **keeps going** with the next rows; it does not stop or wait for the device pass (Firoz, 6 Dec 2026). FitBud UI runs device passes in parallel and sends findings back as new fix rows. The session ends when the wave's rows are done.
- **Parallelism:** one implementer at a time. Two only when PRIORITY.md marks the pair `∥` (both S, disjoint files). No speculative agents.
- **Skip ⛔ rows** and never wait for a human. Re-running the same wave prompt resumes at the first row that isn't `done`.
- **Implementers read narrowly:** the task file, the decisions it cites, `AGENTS.md`, and the files the task names. No repo-wide exploration, and no other batches, mocks or QA history unless the task file points there.
- **Cheapest model that fits:** the PRIORITY.md Model column (Sonnet by default; Haiku for copy-only edits, merging `main` into a branch and PR-body touch-ups; Opus only where the task file justifies it).
- **Reviewer:** a fresh, small Sonnet sub-agent given only the task file, its decisions, the diff and (UI) the QA captures, never the implementer's summary. Opus only where the row says so.
- **Checks once:** `pnpm build:packages`, then the touched package's lint / typecheck / tests, then the full root `pnpm lint && pnpm typecheck && pnpm test` once before the PR. Local e2e only when the task adds or changes an e2e spec. Never re-run checks or CI without a code change.
- **One background CI wait per PR, no polling loops.** Wait for `ci`, `e2e` and `banned-strings`. The device jobs and `qa-scripts` are not required; don't wait on them, **except in QA-FIX tasks**, where the PR device smoke is the evidence (wait once for `device-report`). At most one re-run of a failed job, after finding the cause.
- **Fix rounds:** up to two per PR without asking anyone (Firoz, 6 Dec 2026), each in a fresh small sub-agent given only the reviewer's numbered findings or the failing output. If the review keeps finding problems at the cap, the coordinator picks the simpler design option itself, records it as a decision, and does one final round; it asks Firoz only when the choice changes product scope. Still failing after that: mark the row `partial`, and move on.
- **Reviewer blocks only on real bugs** (Firoz, 6 Dec 2026): regressions, or bugs in behaviour the PR changed or added. Anything else (style, extra hardening, untested edge cases outside the change) is a non-blocking note that goes into PRIORITY.md as a follow-up row, not a fix round.
- **A red `main` from an unrelated test doesn't freeze the wave** (Firoz, 6 Dec 2026): the coordinator starts a small fix task for it as a side row and keeps working through the other rows. PRs that touch the failing area wait for the fix; others merge once their own required checks are green and the red job is the known unrelated failure (named in the PR).
- **Merge** after green `ci`, `e2e`, `banned-strings` and a reviewer PASS (merge commit, never squash or `--admin`), with the PRIORITY.md status change in the same PR.
- **Where a task file says "the coordinator"**, that means the wave session.
- **No device.yml dispatches, EAS builds or deploys.**
- **Running low on usage** (about 90%): start nothing new; let the running sub-agent push a working state (a draft PR); mark its row `partial (#PR): <what's left>`; end with a short report. Hard stop at 95%.
- **Keep it short.** PR bodies and reports cover what changed, checks run, decisions taken and what's left. No narratives, no pasted logs.

All standing rules below still hold: never wait for humans (decide and note), record decisions, never cancel Actions runs, no raw error text on screen, never tag Claude in GitHub comments or PRs, no real credentials anywhere, never force-push.

**Starting a batch from W5 on? Read first** the "Read first" section at the top of [docs/specs/batches/W5.md](docs/specs/batches/W5.md): W4 was run by a Cursor orchestrator agent, not Claude, and the beta plan changed (PLAN-v2.md).

**One batch runs in one tool.** Planning hands over through merged specs and batch files only. The flow is in `docs/specs/README.md`.

## Source of truth

1. **The task spec**, `docs/specs/<ID>.md`. Together with its batch file's decisions it is self-contained: you need nothing beyond them, the frames it names and the code it names. Its batch file is `docs/specs/batches/Wn.md`.
2. **Decisions** are written once, in the batch file, as `D-Wn-x` ("decided by <who>, <date>"). Specs cite the ID; they don't copy the text. Where a spec and its batch file disagree, the batch file wins; report the difference.
3. **Locked frames**, `docs/design/mockups/png/` (index and precedence: `docs/design/README.md`; also read `DESIGN-NOTES.md` and `DECISIONS-21OCT.md` there). Every frame is locked. Refer to a frame by its file name. `docs/spec/mockups*/` and older frames in git history are retired. **Trainer web screens follow `docs/design/WEB-STYLE.md`, which wins over every web and iPad frame or mock (D-WEB-38 to D-WEB-52): read it before you add or change a web screen, and use only the shared parts it names.** **Mobile screens follow `docs/design/mobile-prototype/`, which wins over every other mobile frame or mock (D-MPX1-1), for layout; its purple is retired, and colour and movement follow `docs/design/MOBILE-STYLE.md` (D-MFX1-52): read it before you add or change a mobile screen.** **From W12 on, the v3 mocks in `docs/design/v3/` (`png/`, `png-dark/`, refer to them by screen ID) win over any older frame for the same screen (D-W12-8, D-W12-17).**
4. **Content rules**, `docs/spec/01-product-rules.md` and `docs/spec/banned-strings.json`.
5. **QA reports**, `docs/qa/` (`QA-<ID or PR>.md`; index in `docs/qa/README.md`).
6. **Repository** contracts, code, Drizzle schema, migrations and tests for what is implemented.
7. **Confluence is reference only** (D-W2-10). Read it if the connector is available and the spec points to it. Never block on it. If it disagrees with the spec, follow the spec and report the difference in the PR.

Any other conflict between these sources: stop and report it; never silently pick an interpretation. When an accepted decision changes the documented model, update the doc it changes.

## Stop and ask

There is **no mid-task human approval** (owner, 30 Oct 2026): if the spec decides it (a new provider, an auth change), build it. Stop and report (comment on the PR or end the session with a question) only when:
- The spec has no task file, or a frame or decision it needs is missing or still **Open**.
- The work would make a destructive or irreversible migration, rewrite historical coaching records, change published-plan immutability or discard user data, and the spec doesn't say so explicitly.
- A file outside the spec's `files_owned` must change.
- The work needs a remote or deploy command, a production credential or production data. Agents never have these.

**Decide and note (Firoz, 7 Nov 2026):** when a decision comes up during implementation, proceed with your recommended option instead of waiting on Firoz/Lokesh; do not wait for a human to answer (Firoz, 12 Nov 2026). Record each such choice in the batch's final report: the question, the option taken, and why. Firoz/Lokesh will review after the work and can change it if needed. This does **not** weaken the hard stops above. Still stop and report when a spec, frame, or decision the task needs is missing or still **Open**; when the work would make a destructive or irreversible data change the spec does not explicitly allow; when a file outside `files_owned` must change; or when the work needs a remote/deploy command, a production credential, or production data. The older bullet that said to stop on every open product question is superseded: take your recommended option and record it.

**Model switches (Firoz, 12 Nov 2026):** you may use a different model than your lane or spec prescribes when the task really needs it (for example opus for a hard bug or a tricky diff). Check the result with tests and a fresh review, and record which model you used and why in the batch report.

## Before each task: check the spec against `main`

Specs are written before the batch runs, and `main` moves. Before building, re-check each item of the spec's gap list against the latest `main`. Drop what is already done and say so in the PR ("already on main via #NN"). If what is left no longer matches the outcome, stop and report instead of rescoping on your own.

## Commands (repo root; Node 22.23+, pnpm 9.15.4)

```bash
pnpm install
pnpm setup:local          # creates apps/api/.dev.vars
pnpm build:packages       # needed before lint/typecheck/test
pnpm db:reset             # migrations + library + realistic demo seed (~2.5 min)
pnpm api                  # API on 8787
pnpm web                  # trainer web on 5173 (proxies /api to the API)
pnpm lint && pnpm typecheck && pnpm test   # what the required `ci` check runs
pnpm affected             # lint/typecheck/test for packages changed since HEAD^1
```

Trainer-web e2e (Playwright). Global setup **resets the local DB and restarts the API**:
```bash
cd apps/trainer-web
FITBUD_API_PORT=8788 FITBUD_WEB_PORT=5174 pnpm test:e2e          # full e2e on spare ports
FITBUD_API_PORT=8788 FITBUD_WEB_PORT=5174 pnpm test:e2e:banned   # banned-strings scan only
```
On the default port 8787, global setup kills every local wrangler/workerd; on any other port only what listens there. `SKIP_E2E_API_BOOT=1` reuses a running, seeded API. `TRAINER_WEB_URL` reuses a running web server.

Demo sign-in: `rahul.coach@demo.fitbud.test` / `FitBud-demo-2026`. All personas: `docs/LOCAL_TESTING.md`.

## Visual check (UI tasks)

1. Run the app on the demo seed.
2. Capture the screen with Playwright at the frame's viewport: web 1440×900, iPad 1024×768 / 768×1024, iOS 393×852, Android 412×915.
3. Save the screenshots to `docs/qa/<ID>/` and put them next to the frame in the PR.

PASS means layout, copy and every state match the frame. Tests and CI passing are not enough. Don't invent screens, states or copy.

## Product rules (never break)

- No auto-resolve: only the trainer resolves an exception. A late log is "logged late", never auto-closed. Exceptions keep their source signal.
- No auto-send: WhatsApp is a wa.me prefill that the user sends, contextual and secondary.
- No percentages or streaks. No invented insights, risk scores, diagnoses, coaching recommendations or unsupported live data. FitBud presents context to trainers; it never makes automatic coaching decisions.
- Dates read like "Wed 21 Oct". No ISO dates or raw enum values in the UI.
- Touch targets are at least 44 pt; web is keyboard-accessible. Keep semantic status colours, and never show state by colour alone.
- Ended clients are read-only, on both the server and the UI.
- Payments are tracking only (amount, subscription type, coaching mode, start and due dates, paid/unpaid, method Cash/UPI/Bank). No collection, gateway, invoices or session counting.
- External meeting links on calendar entries are fine. No in-app chat, video or voice calling, organization roles or trainer-team permissions.
- Steps (HealthKit / Health Connect, trainer-visible) and push notifications are in the MVP.
- Exercise drawings and wger exercise text are CC BY-SA: show the credit wherever they appear (`docs/spec/credits-and-licences.md`).
- Theme: on mobile the app follows the system light or dark setting, with no in-app switch (D-W12-12, superseding "light only" for mobile); trainer web stays light only, with dark variables defined but off (D-W12-14).
- Every visible dynamic value has a defined backend source.
- Design from domain state and transitions, not from a feature inventory or screen appearance alone. One dominant purpose and primary action per screen or card; progressive disclosure (attention summary → client workspace → history). Prefer clear lists and hierarchy over cards, pills, gradients and decorative analytics; motion only for state, completion, transition or feedback.

## Architecture

```
apps/api            API, authorization, D1, R2, sync, jobs, realtime coordination, trainer MCP endpoint (`src/mcp`)
apps/trainer-web    Trainer web app (online-only)
apps/mobile         Role-aware trainer and trainee Expo app
packages/contracts  Shared Zod request, response and domain schemas
packages/core       Platform-independent domain rules
packages/api-client Typed API client
packages/ui-mobile  Mobile UI primitives
packages/config     Shared workspace configuration
```
Update this map when the structure changes.

- Apps depend on packages, never on another app's source. Only `apps/api` touches D1 or R2; schema and migrations live there.
- Shared validation lives in `packages/contracts`; web and mobile use `packages/api-client`, not handwritten clients. Don't duplicate domain types across apps.
- `packages/core` holds only genuinely shared rules and stays free of Cloudflare and any other provider.
- Cloudflare (D1, R2, Workers, Queues, Cron, Durable Objects) is replaceable infrastructure, not a product concept. Keep provider code inside the API boundary; contracts describe FitBud behaviour. No speculative abstractions (multi-provider or otherwise) for possible future requirements. Cloudflare stays the MVP infrastructure unless an explicit architecture decision changes it.
- D1 and the API are authoritative. SQLite, notifications and realtime events are projections or delivery, never workflow state. REST + sync for state; Durable Objects/WebSockets only for selected change notifications; everything stays correct without realtime.

## Domain invariants

- Trainer and trainee surfaces show the same coaching state.
- A trainer accesses only relationships they own; a trainee only their own permitted records.
- Published plan versions are immutable. An adjustment creates a new version with an effective time; history references the version used at execution time.
- Missed and overdue states are derived from persisted expectations and observations.
- The normal trainee path needs minimal input; ask for detail only when the workflow requires it.

## API, data, offline and push

- **API:** resolve actor, role and ownership on the server for every protected request; never trust client-sent owner, trainer, trainee or role fields. Shared schemas in and out. Stable domain error codes, one error body. API error messages must be static text, or static text with a derived numeric value such as a retry window. They must never include user data, IDs, or anything taken from the request, so clients can show them as-is (D-W3-12, D-W3b-7). Opaque cursor pagination for changing collections. UTC timestamps plus stored user timezones. Idempotency keys for retryable and offline mutations. Optimistic concurrency on drafts and sync records; return conflicts, never silently overwrite. No sensitive data in errors, logs, notifications or analytics.
- **Database:** every protected entity has an ownership field or an unambiguous path through the coaching relationship. Committed Drizzle migrations for every change; never edit an applied migration. Constraints for important invariants where D1 allows. Stable UUIDs for public and offline-created records; versions and timestamps on sync records; tombstones where offline clients must see deletes. R2 metadata and ownership live in D1; raw object keys are never authorization. No tenant or organization layer.
- **Offline (mobile):** write to SQLite before enqueueing in the outbox; one mutation UUID and idempotency key per logical action, reused on retry; apply server results transactionally to local state and outbox; advance the sync cursor only after applying; conflict behaviour defined per entity; files upload separately from structured mutations. Don't claim offline support until airplane-mode create, restart, reconnect, retry and duplicate delivery are tested. No universal last-write-wins.
- **Push and realtime:** push payloads carry routing only in `data`, no coaching details; the only exception is the coach-authored nudge title and body shown as the push text (D-W12-9). Trainer notifications about a client's meal edit or removal (D-W14-23) also show generated lock-screen copy (first name, meal, kcal change), still with no free text from the client. Reminder evaluation uses authoritative schedules and completion state; dedupe before delivery; record provider acceptance separately from completion. Realtime events carry ids, event type and server version; on receipt, refetch or sync.

## Client error handling (mobile and web)

- **No misleading catch (D-W3-12, D-W3-18):** a `catch` must not show a message that blames a cause it did not check. Test: if the catch body shows fixed text such as "wrong code", "wrong password" or "too many tries", the branch must first check the API status or error code that proves it (`OTP_INVALID`, `INVALID_CREDENTIALS`, `429`). Auth flows still classify via `apps/mobile/src/lib/authErrors.ts` (and trainer-web `auth-flow.ts`) and go through `reportError`, which in dev logs the error name, message and zod issue paths. A ZodError is a client/server disagreement, never the user's mistake or a connection problem. Never log tokens, refresh tokens, codes, passwords or email addresses, including inside paths. No bare `catch {}` around a call whose failure the user can see. Origin: 3 Nov 2026, a stale `packages/contracts/dist` made a correct login code read "That code didn't work".
- **No raw technical error copy on user screens (Z12-64, standing W12+):** never render `err.message` / `failure.message` / stacks / HTTP status numbers / bare error codes into the UI. Map every failure through `userFacingMessage` / `userFacingError` from `@fitbud/api-client` (offline → "You're offline. We'll retry when you're back."; 5xx/unknown → "Something went wrong on our side. Try again."; known API codes and curated safe API bodies stay human). Keep Try again / Retry actions. Log details via `reportError` / Sentry (scrubbed). Guarded by `scripts/check-user-facing-errors.mjs`, eslint `no-raw-error-message`, and `docs/spec/banned-strings.json` (`request-failed-status`).

## Tests

- Tests exercise real workflows on persisted domain data through the same contracts and resolution logic as production. No mock-only domain keys or shortcuts that bypass configuration, lookup, ownership, versioning or state transitions. Fixtures look like realistic product data; a test helper creates the same persisted entities and valid relationships the production workflow expects. When a decision changes the data model or workflow, update the affected fixtures and integration tests.
- Never weaken validation, authorization or tests, or add test-only behaviour to domain logic, to make a change pass.
- Onboarding: invitation pins an exact form version → submission → trainer review → coaching-ready. A later form version never retargets an issued invitation. Cover global and trainer-specific definitions, and check the submitted response stays tied to the pinned version on both paths.
- Subscriptions: persisted relationship-owned subscription version; plan name, payment frequency, civil start and renewal dates, renewal state in the trainer's timezone, the attention list and `subscription_renewal_reminder`.
- Run what the change touches: lint, typecheck, unit, contract, API authorization, migration validation, integration, e2e for critical paths, offline/retry for sync changes, accessibility and the visual check for UI. Never report a check as passing unless it ran; say plainly what you could not run.

## Git, PRs and merging

- **Coding: one task, one branch, one PR, off the latest `main`**, branch `claude/<ID>-<slug>`. **Planning: one branch and PR per batch**, `grok/<batch>-specs`. PR title `<ID>: <summary>`; fill in `.github/pull_request_template.md`. Don't stack unless the spec says to. A slice may span the API, contracts, api-client and both apps; don't split one feature by directory, and keep no long-lived workstream branches or parallel backend and frontend copies of one feature.
- **Planning PRs are the save point.** A planning agent opens its batch's PR as a draft on the first commit, and the description lists every spec in the batch with a tick as each is written. If the planner stops (for example, Grok's weekly limit), a Claude Code session may read that PR and finish the unticked specs; it writes specs only, and building still waits for Firoz's launch. **Agents review and merge planning PRs; Firoz does not review them** (owner, 4 Nov 2026, D-W3b-16). A planning PR gets a fresh reviewer the same way a code PR does — given the batch file, the task rows it came from and the diff, never the writer's summary — and a coding agent merges it once that review passes. Building still waits for Firoz's launch.
- Update a branch by merging `main` into it. Never rebase, force-push, amend a pushed commit or skip hooks. Never hop branches silently. Never delete or rewrite unrelated work, yours or anyone else's.
- **Keep PRs pure.** Backend/migration PRs are separate from UI PRs. One migration at a time: take the next free number from `apps/api/drizzle/meta/_journal.json` when the PR opens, renumber your own unmerged migration at merge time if another landed first. Never edit a migration that is merged or applied. Commit only the task's slice, never unrelated changes or secrets. Session plans are temporary; add a plan file only when a task requires a multi-session plan.
- **Merging** (coding PRs, by coding agents, when the batch file or the standing authorization below allows it): merge commits only, bottom-up, when `ci` is green and review passed. Never squash, never `--admin`. Never close PRs, change labels or delete branches. (The old "never touch PRs labelled `do-not-merge`" rule was retired by Firoz on 5 Nov 2026; see W5.md Report.)
- **Never cancel or force-cancel GitHub Actions runs** (Firoz, 12 Nov 2026), on any PR or branch. If runners are backed up, wait.
- **Never run remote or deploy commands** (`wrangler deploy`, `d1 … --remote`, `seed --remote`, `eas submit`, store consoles). Firoz runs them. **No secrets** in code, chat, logs or commits; only `.example` env files and the demo seed.

## No human code review (owner, 31 Oct 2026)

No person reads code line by line. Agents write, review and merge code at every level, including auth, security, data, migrations and infrastructure config. **Since 4 Nov 2026 (D-W3b-16) this covers planning PRs too**: agents review and merge the specs, and Firoz does not review them. This overrides any spec, batch file or template text that asks Firoz to review or approve code (such as older "What Firoz reviews" lines); treat it as superseded and update it when you touch that file.

Agents compensate with care:
- Every code PR gets a **fresh reviewer** that sees only the spec, its batch file's decisions, the diff and, for UI, the named frames and the QA screenshots; never the builder's conclusions.
- Extra scrutiny and tests on auth, data and security changes; mutation-checked tests for fixes.
- Up to two fix rounds from review (see "Fix rounds" above), then decide the simpler option or re-scope smaller.

**Standing authorization (owner, 31 Oct 2026), for coding agents only:** open the PR when the work is done, get the fresh review, fix what it confirms, and merge once `ci` is green and review passes. This counts as the batch file allowing the merge. The stop rules above still apply.

## Definition of done

The user outcome works and the acceptance criteria are met; nothing unrelated was added; role and ownership boundaries hold; contracts and consumers agree; schema changes have migrations; retryable mutations are idempotent; offline and realtime behaviour stays correct; relevant checks pass; errors are actionable and logs carry nothing sensitive; UI states are backend-realistic, accessible and match the frames; docs changed by a decision are updated; the final diff was reviewed for regressions, stale code and scope creep. Report the checks you ran and their results.
