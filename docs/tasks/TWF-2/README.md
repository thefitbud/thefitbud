# TWF-2 · trainer web UI fixes, part 2 (Firoz, 30 Nov 2026)

> **Order and parallelism (1 Dec 2026, Claude Pro):** [docs/tasks/PRIORITY.md](../PRIORITY.md) wins over the waves and "can run in parallel" notes below. One task per session; split tasks follow the "Split for Claude Pro" table in their file.

**Status:** Draft, written 30 Nov 2026 (IST) by the planning agent against `main` at `8eb7de22`, with open PR #640 (TWF-1) read.
**Depends on:** PR #640 (TWF-1, branch `claude/dreamy-darwin-e403r5`) merged to `main`. Every TWF-2 task starts from a `main` that already contains #640. Re-check each gap against that `main`.
**Design source:** `docs/design/v3-web/DESIGN-SYSTEM-v3-web.md` (tokens, button tiers §5.1, modal vs side panel §5.9), `apps/trainer-web/src/components/ui/*`, `apps/trainer-web/src/styles/tokens.css` and `kit.css`, `AGENTS.md`, `docs/design/*.md`. **Do not compare against the trainer web mocks**: Firoz said on 30 Nov 2026 that they are inconsistent. Decisions: [DECISIONS.md](DECISIONS.md) (`D-TWF2-n`); TWF-1's `docs/tasks/TWF-1/DECISIONS.md` (`D-TWF1-n`, on `main` once #640 merges) stays binding.
**Coordinator prompt:** [RUN-TWF-2-prompt.md](RUN-TWF-2-prompt.md).

## What TWF-1 (#640) covers vs TWF-2

Firoz's 30 Nov list, by his numbering in the request:

| # | Item | Where |
|---|---|---|
| 1 | Sidebar wordmark "FitBud" | TWF-1 (#640, D-TWF1-1) |
| 2 | Clear "Select all" for Resolve several | **TWF-2 · TWF2-1** |
| 3 | Notification panel styled | TWF-1 (#640, D-TWF1-6a) |
| 4 | Notification panel closes on outside click / Esc / route change | TWF-1 (#640, D-TWF1-6b) |
| 5 | Remove ⌘K hint from header search | TWF-1 (#640, D-TWF1-2) |
| 6 | Improper button placement / wrong components | **TWF-2 · TWF2-4** (bounded audit + fix) |
| 7 | Two search bars on Clients | TWF-1 (#640, D-TWF1-3) |
| 8 | Clients row actions aligned | TWF-1 (#640, D-TWF1-4); tier question below |
| 9 | Remove Remind from client header | TWF-1 (#640, D-TWF1-5) |
| 10 | Overview: one exceptions summary row with Review | **TWF-2 · TWF2-2** |
| 11 | Reminders "Details" opens a raw sidebar | **TWF-2 · TWF2-3** |
| 12 | Add note (Coach notes and header Note) opens a broken sidebar | **TWF-2 · TWF2-3** |
| 13 | Plan › Versions chevron | TWF-1 (#640, D-TWF1-7) |
| 14 | Activity › Remind limit inline | TWF-1 (#640, D-TWF1-8a/b) |

Deferred or skipped by #640: **Sentry** for unexpected remind errors (trainer web has no Sentry client, D-TWF1-8c). That is not a UI fix; it is listed as follow-up F-TWF2-3 below, not as a startable task. #640 also notes a pre-existing lint error in `apps/trainer-web/e2e/banned-strings.spec.ts` (unused variable); TWF2-4 fixes it in passing because it owns no other e2e file.

## Tasks and waves

| Task | Title | Size | Model | Wave | Depends on |
|---|---|---|---|---|---|
| [TWF2-1](TWF2-1.md) | Resolve several: a clear "Select all" button | S | sonnet | 1 | #640 |
| [TWF2-2](TWF2-2.md) | Client Overview: one exceptions summary row with Review | M | sonnet | 1 | #640 |
| [TWF2-3](TWF2-3.md) | Add note and Reminders details on the shared dialog components | M | sonnet | 2 | TWF2-2 |
| [TWF2-4](TWF2-4.md) | Buttons and components audit: shared chrome, Clients, Client details | M | sonnet | 3 | TWF2-1, TWF2-2, TWF2-3 |

Wave 1 tasks own disjoint files and can run in parallel. TWF2-3 waits for TWF2-2 because both edit `ClientOverviewPage.tsx`. TWF2-4 runs last because it touches files the others own. Opus is not needed: nothing here is L, and the shared component work reuses existing `ui/Modal` / `ui/SidePanel` instead of building a new one (D-TWF2-4).

## File overlaps

| File | TWF-2 owner | Also changed by |
|---|---|---|
| `components/side-panel/BulkPanel.tsx`, `side-panel.css` | TWF2-1 | — |
| `pages/ClientOverviewPage.tsx` (Needs attention section) | TWF2-2 | TWF2-3 (side cards, dialogs), TWF2-4 (remaining buttons); TW-LAT TWL-7 (data loading) |
| `pages/ClientOverviewPage.css` | TWF2-2 | TWF2-4 |
| `components/workspace/WorkspaceModals.tsx` | TWF2-3 | — |
| `components/workspace/ResponsivenessPanel.tsx` (`RemindersDrawer`) | TWF2-3 | TW-LAT TWL-7 (fetch only) |
| `components/NoteComposer.tsx` | TWF2-3 | — |
| `components/workspace/WorkspaceHeader.tsx` | TWF2-4 | #640 (Remind removed) |
| `components/ClientRow.tsx`, `styles/clients.css` | TWF2-4 (only if Firoz answers Q1 "Quiet") | #640 |
| `pages/ClientPlanPage.tsx`, `styles/plan.css` | TWF2-4 | #640 (Versions chevron); TW-LAT TWL-15 |
| `layout/AppShell.tsx` | none (TWF2-4 lists findings only) | #640; TW-LAT TWL-6 |

Cross-batch: run TWF-2 before TW-LAT TWL-7 (client page parallel round), or run TWL-7 only after TWF2-3 merges. Both batches depend on #640.

## Questions for Firoz

These do not block the batch. Each has a default that the agents use unless Firoz answers differently before the task starts.

1. **Clients row button tier.** #640 made each row's next-step action a navy **Primary** button, as the TWF-1 brief asked. The web design system (§5.1) says "Primary: one per view" and "Quiet: row actions (Use for client, Review, Open)". Should Clients rows switch to the Quiet tier (same fixed width and column)? *Default: keep #640 as built; TWF2-4 changes it only if Firoz says "Quiet".*
2. **Dialog type for Add note and Reminders details.** The design system (§5.9) says a side panel is for panels opened from a list that stays useful beside it, and a centred modal is for anything opened from a detail page or asking one decision. Add note and Reminders details open from the client page, so TWF2-3 rebuilds both on the shared centred `Modal` (560 px), D-TWF2-4. Would you rather keep them as right-hand side panels? *Default: centred modal. Switching later is a one-component change (`Modal` ↔ `SidePanel`; both use the same `useDialog`).*
3. **Client header primary button.** The design system (§6, Client Overview) says the client header has no primary button (actions: WhatsApp, Nudge, Note, ⋯), but the live header shows a primary next-step button (Set up plan / Review intake). TWF2-4 leaves it as is and records it. Should it go? *Default: keep it.*

## Follow-ups (not startable in this batch)

- **F-TWF2-1** Migrate the rest of trainer web from the legacy `components/Button.tsx` (31 importers) to `components/ui/Button.tsx`, then delete the legacy one. TWF2-4 converts only the surfaces in scope.
- **F-TWF2-2** A shared custom Select/Combobox (design system §5.7 bans native `<select>` look); the Plan page status filter still uses a native `<select>` because no shared component exists.
- **F-TWF2-3** Error reporting in trainer web (no Sentry client today, D-TWF1-8c). Needs a decision on a provider and DSN handling before it can be specced.

## Deploys

Trainer web only: a **staging trainer-web deploy** after the batch merges. No API change, no migration, no mobile build, no shared contract change (if a task finds it needs one, it stops; see each spec).
