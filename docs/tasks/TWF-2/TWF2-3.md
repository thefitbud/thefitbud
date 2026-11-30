---
id: TWF2-3
title: "Add note and Reminders details open in the shared Modal instead of broken hand-rolled sidebars"
batch: TWF-2
depends_on: [TWF2-2]
lane: web
wave: 2
files_owned:
  - apps/trainer-web/src/components/workspace/WorkspaceModals.tsx and its tests
  - apps/trainer-web/src/components/workspace/ResponsivenessPanel.tsx (the RemindersDrawer component only) and ResponsivenessPanel.test.tsx
  - apps/trainer-web/src/components/NoteComposer.tsx and NoteComposer.test.tsx (only the action row, if it moves into the modal footer)
  - apps/trainer-web/src/pages/ClientOverviewPage.tsx (the Reminders and Coach notes side cards, the delete-note confirm, and the RemindersDrawer render only)
  - apps/trainer-web/src/pages/ClientWorkspaceLayout.tsx (only if the WorkspaceModals props change)
  - apps/trainer-web/e2e/twf2-3-note-reminders.spec.ts (new); existing e2e that select screen-TW-34 / screen-TW-31 (update selectors only)
  - docs/qa/TWF2-3/**
frames: []
model: sonnet
size: M
---
## Outcome
"Add note" / "Edit note" (from Overview › Coach notes and from the client header's Note button), the delete-note confirm, and Overview › Reminders › Details open as one consistent, properly styled dialog with a title, close button, scrolling body and footer, closing on Esc and scrim click with focus trapped and returned.

## Context
- Firoz, 30 Nov 2026: "Reminders container's details button opens a raw side bar which has no proper UI" and "Add note button from coach notes container opens broken side bar UI is not properly implemented. Same issue with note button in client header."
- Decisions **D-TWF2-4** (shared centred `ui/Modal`, 560 px; footer actions; title copy; delete the unused `responsiveness` branch) and **D-TWF2-5** (Details / Add note are ghost buttons). Design system v3-web §5.9. Shared pieces: `components/ui/Modal.tsx`, `components/ui/useDialog.ts`, `components/ui/Button.tsx`.
- Q2 in the README asks Firoz whether he prefers a right side panel; the default is the modal. Build it so the dialog choice lives in one place (both workspace dialogs go through the same wrapper), so a switch to `ui/SidePanel` is a one-line change.

## Gap list
Written against `main` at `8eb7de22`; re-check on the latest `main`.
- `WorkspaceModals.tsx:39-64` (note) and `:66-91` (responsiveness) hand-roll `drawer-backdrop` / `drawer-panel` with a text "×" close (`icon-btn`). The `.drawer-*` rules live in `styles/home.css:668-715` (Home's stylesheet), so on client pages the panel renders unstyled or half styled. No focus trap, no Esc.
- Nothing opens `{ type: "responsiveness" }` (only the type exists).
- `ResponsivenessPanel.tsx:330-460` `RemindersDrawer`: another hand-rolled `drawer-panel` with its own focus trap and inline styles; opened from `ClientOverviewPage.tsx:987-997` (Details, a raw `text-link` button) and rendered at `:1137-1147`.
- `ClientOverviewPage.tsx:1026-1034` Add note is a raw `text-link` button; `:1101-1135` delete-note confirm is a raw `<dialog open>` in a `modal-scrim`.

## Acceptance criteria
- [ ] Note add/edit, delete-note confirm and Reminders details all render through `ui/Modal` (via one wrapper); no `drawer-backdrop`/`drawer-panel` markup remains in these files.
- [ ] Note modal: title "Add note for {firstName}" / "Edit note for {firstName}"; body = the composer; Cancel (secondary) and Save note / Save changes (primary, disabled while saving) right-aligned at the bottom like a modal footer: either in the `ui/Modal` footer wired with the HTML `form=` attribute, or the composer's own action row given the footer styling. Pick one and record it. Saving closes the modal and shows the existing toast. Ended clients: no note modal (as today).
- [ ] Delete confirm: `ui/Modal` with Cancel (secondary) and Delete note (danger).
- [ ] Reminders details: title "Reminders · {firstName}", body = today's ResponsivenessPanel content, unchanged behaviour; closing returns focus to Details.
- [ ] Esc and scrim click close every one of them; focus moves in on open, is trapped, and returns to the opener; 44 px close target.
- [ ] Details and Add note are `ui/Button` ghost sm (D-TWF2-5). The dead `responsiveness` branch and type are removed.
- [ ] Screen ids `screen-TW-34` (note) and `screen-TW-31` (reminders) stay on the dialogs so existing tests keep their anchors.

## Tests to add
- `WorkspaceModals` tests: note modal opens from the header Note and from Overview (add and edit), Esc closes, focus returns; save path calls `onNoteSaved`.
- `ResponsivenessPanel.test.tsx`: RemindersDrawer renders in a `role="dialog"` with the title, Esc closes.
- `e2e/twf2-3-note-reminders.spec.ts`: open Add note from the header, type, save, toast; open Details, Esc, focus on Details. Mutation-check: fails if the old `drawer-panel` class is rendered.

## Visual check
- Note modal, delete confirm and Reminders details at 1440×900 and 1024×768 into `docs/qa/TWF2-3/`.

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
