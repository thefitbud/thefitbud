---
id: TWF2-4
title: "Buttons and components audit: client header, Overview, Plan, Activity and Clients use the shared components and tiers"
batch: TWF-2
depends_on: [TWF2-1, TWF2-2, TWF2-3]
lane: web
wave: 3
files_owned:
  - apps/trainer-web/src/components/workspace/WorkspaceHeader.tsx and WorkspaceHeader.test.tsx
  - apps/trainer-web/src/pages/ClientOverviewPage.tsx and ClientOverviewPage.css (parts not changed by TWF2-2 / TWF2-3)
  - apps/trainer-web/src/pages/ClientPlanPage.tsx, ClientPlanPage.test.tsx and styles/plan.css
  - apps/trainer-web/src/pages/ClientActivityPage.tsx and components/activity/ActivityRow.tsx (button tiers only)
  - apps/trainer-web/src/pages/ClientsPage.tsx, components/FilterBar.tsx, styles/clients.css
  - apps/trainer-web/src/components/ClientRow.tsx (only if Firoz answered README Q1 "Quiet")
  - apps/trainer-web/e2e/banned-strings.spec.ts (the pre-existing unused-variable lint error only)
  - existing e2e specs whose selectors break because a class changed (selectors only)
  - docs/tasks/TWF-2/AUDIT-FINDINGS.md (new)
  - docs/qa/TWF2-4/**
frames: []
model: sonnet
size: M
---
## Split for Claude Pro (FitBud UI, 1 Dec 2026)
Run as **two PRs, one session each, in order**. Both append to the same `docs/tasks/TWF-2/AUDIT-FINDINGS.md` (4a creates it).

| Part | Gap items below | Files (subset of `files_owned`) | Size |
|---|---|---|---|
| **TWF2-4a** · header, Overview, Clients | Items 1, 2, 3, 6, 7, 8, 9, plus the `banned-strings.spec.ts` lint error. Also fix if still present: Clients "Next check-in" column header clips at 1440 (W14 follow-up). | `WorkspaceHeader.tsx` (+ test), `ClientOverviewPage.tsx` / `.css` (parts TWF2-2/3 did not change), `ClientsPage.tsx`, `FilterBar.tsx`, `styles/clients.css`, `ClientRow.tsx` (only if Q1 = "Quiet"), `e2e/banned-strings.spec.ts`, selector-only e2e edits, `AUDIT-FINDINGS.md`, `docs/qa/TWF2-4a/**` | M |
| **TWF2-4b** · Plan and Activity | Items 4 and 5. Also fix if still present: Plan headings render at 11 px at 1440 (W14 follow-up). | `ClientPlanPage.tsx` (+ test), `styles/plan.css`, `ClientActivityPage.tsx`, `components/activity/ActivityRow.tsx` (tiers only), selector-only e2e edits, `AUDIT-FINDINGS.md` (append), `docs/qa/TWF2-4b/**` | M |

Each part checks only its own acceptance criteria (the "owned surfaces" in each criterion are that part's files).

## Outcome
The client header, Client Overview, Plan and Activity tabs and the Clients page use one button system with the design system's tiers (one Primary per view, Quiet for row actions, Ghost for text actions, Danger only in confirms), shared components instead of hand-rolled ones, and no inline layout styles, so actions sit where a trainer expects them and look the same everywhere.

## Context
- Firoz, 30 Nov 2026 (common item): "Improper placement of buttons or wrong components used which cause bad UX or UI." Bounded audit and fix, not a redesign (**D-TWF2-6**).
- Decisions **D-TWF2-5** (text actions), **D-TWF2-6** (scope; AppShell findings only), **D-TWF2-7** (legacy → `ui/Button` mapping, no inline styles), **D-TWF2-8** (Plan part filter → `ui/Seg`; native status select stays). README Q1 (Clients row tier) and Q3 (header primary) set what may change.
- Design system v3-web §5.1 (buttons), §5.7 (fields), §5.9 (dialogs). Shared components: `components/ui/*` (`Button`, `Seg`, `Modal`, `SidePanel`, `Tabs`, `Chip`, `Pill`, `EmptyState`).

## Gap list (starting findings)
Written against `main` at `8eb7de22` plus #640's head. Re-check each on the latest `main`; drop what is already fixed and say so. Add anything else you find on the owned surfaces, then fix it or list it as a follow-up in `AUDIT-FINDINGS.md`.
1. **Two button systems on one screen.** `WorkspaceHeader.tsx:15-16` imports both the legacy `components/Button` and `components/ui/Button`; the pending-invite actions (`:277-300`) are raw `button-secondary` / `button-whatsapp` buttons; the WhatsApp actions (`:377-400`) hand-write `ui-btn ui-btn-secondary` classes; Reactivate and the next-step action use the legacy Button. Convert to `ui/Button` per D-TWF2-7 (WhatsApp glyph kept).
2. **Overview inline styles and hand-rolled buttons.** `ClientOverviewPage.tsx:976-981` "Set up plan" is `<Link className="button-primary" style={{ marginTop: 12, display: "inline-flex" }}>`; `:422` another `button-primary` link; `:593`, `:1472`, `:1485-1498` inline styles. Move to classes; links that look like buttons use the `ui-btn` classes; check that the view keeps one Primary.
3. **Overview text actions.** Remaining raw `<button className="text-link">` actions on Overview cards (`:742`, `:849`, `:908`, `:934`, `:1014`, `:1070-1088`, `:1416`) that perform an action become `ui/Button` ghost sm; the ones that navigate become `Link`s (D-TWF2-5). (TWF2-3 already converted Details and Add note.)
4. **Plan page.** `ClientPlanPage.tsx`: the `pp-part-segment` buttons (`:534-548` on `main`) become `ui/Seg` (D-TWF2-8); about a dozen raw `button-primary` / `button-secondary` / `button-ghost` buttons and links (`:241`, `:256`, `:416-421`, `:673`, `:1054-1062`, `:1153-1161`, `:1193-1200`, `:1265-1268` on #640's head) move to `ui/Button`; check that no state shows two Primaries at once.
5. **Activity row tiers.** `ActivityRow.tsx`: Remind is Quiet but View is Secondary in the same row; row actions are Quiet (§5.1). Keep Remind's #640 behaviour untouched.
6. **Clients page.** `ClientsPage.tsx:324` header "Add client" and `:459` empty-state "Add client" are both `button-primary` links, so the empty view shows two Primaries; keep the empty state's as Primary and make the header one Secondary while the list is empty (or hide it), and convert both to `ui-btn` classes. `:15` legacy Button import → `ui/Button`.
7. **Clients row tier (conditional).** Only if Firoz answered README Q1 "Quiet": `ClientRow.tsx` row action → `ui/Button` quiet at the same fixed width and column as #640 (D-TWF1-4). Otherwise leave it and record "kept Primary per Firoz's TWF-1 brief".
8. **Client header primary (no change).** Record README Q3 in AUDIT-FINDINGS.md; do not remove the header's next-step Primary.
9. **App shell (findings only).** Audit `layout/AppShell.tsx` (11 raw buttons: menu, search, bell, account, palette, help) for tier, 44 px targets and focus rings; write findings to AUDIT-FINDINGS.md; do not edit the file (D-TWF2-6).

## Acceptance criteria
- [ ] `docs/tasks/TWF-2/AUDIT-FINDINGS.md` lists every finding with file:line, the fix made (or "follow-up" with a reason), and before/after screenshots names.
- [ ] On the owned surfaces: no import of the legacy `components/Button`; no raw `className="button-…"` buttons or links; no inline `style={{…}}` used for layout (CSS custom-property hand-offs like `--pp-col` are fine).
- [ ] Each view has at most one Primary in any state; row actions are Quiet; dialog-opening text actions are Ghost; Danger only inside confirms.
- [ ] Plan part filter is `ui/Seg` with the same options and behaviour; keyboard works.
- [ ] No copy, flow, data or order changes beyond the findings; every touched control keeps its accessible name and 44 px target.
- [ ] The `banned-strings.spec.ts` lint error is fixed; `pnpm lint` is clean for trainer-web.

## Tests to add
- Update component tests that assert class names; add a test per surface that the legacy button classes are absent (e.g. `container.querySelector(".button-primary")` is null on the client header, Overview, Plan). Mutation-check one of them.
- Plan: `ui/Seg` part filter changes the listed versions.
- e2e: the existing client-page and Clients flows stay green; update selectors only.

## Visual check
- Before/after at 1440×900 for client header, Overview, Plan, Activity, Clients (empty and with rows) into `docs/qa/TWF2-4/`.

## Out of scope (all TWF-2 tasks)
- Product rules (AGENTS.md, never break): only the trainer resolves an exception; no auto-send; no percentages or streaks; dates like "Wed 21 Oct", never ISO or raw enums; ended clients are read-only; trainer web stays light only.
- Error copy: no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`. First names only, no guessed pronouns.
- Do not compare against the trainer web mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main` (which contains #640), updated by merging `main` (never rebase or force-push); never cancel an Actions run.

## Stop conditions
- PR #640 (TWF-1) is not merged yet.
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- An API, contract, migration or mobile change turns out to be needed.
- Everything else: take the recommended option and record it in the PR description as a proposed `D-TWF2-n` (the coordinator copies it into `DECISIONS.md` in its end-of-batch docs PR, so tasks never share that file). Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched e2e specs on spare ports, opens the PR, and ends. It never polls CI or runs its own review loop.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Ships with a staging trainer-web deploy; no mobile build.
