# TWF2-4 audit findings

Part 4a (header, Overview, Clients, app shell) is below. Part 4b (Plan, Activity) appends its own section.
Before/after screenshots were not captured for 4a (no seeded app run in this session); the unit tests assert the class changes.

## 4a · header, Overview, Clients

| # | Where (before, on `main` 5d9496cf) | Finding | Fix |
|---|---|---|---|
| 1 | `WorkspaceHeader.tsx` imports | Legacy `components/Button` and `ui/Button` both used. | Legacy import removed; Reactivate and the next-step Primary use `ui/Button` primary. |
| 2 | `WorkspaceHeader.tsx` pending-invite actions | Raw `button-secondary` / `button-whatsapp` anchor and buttons. | `ui-btn ui-btn-secondary` anchor (glyph kept) and `ui/Button` secondary. |
| 3 | `WorkspaceHeader.tsx` WhatsApp actions | Hand-written `ui-btn ui-btn-secondary` classes on an `<a>` and a disabled `<button>`. | Already on the `ui-btn` classes on `main`; left as is (the `<a>` has no component equivalent, the disabled one keeps its `wsh-wa` layout classes). |
| 4 | `ClientOverviewPage.tsx` "Set up plan" | `button-primary` link with inline `style`; second Primary beside the header's next-step "Set up plan". | `ui-btn ui-btn-secondary ov-setup-plan` (class in `ClientOverviewPage.css`); the header keeps the view's one Primary. |
| 5 | `ClientOverviewPage.tsx` "Open onboarding" | `button-primary` link; header also shows a Primary next step. | `ui-btn ui-btn-secondary`. |
| 6 | `ClientOverviewPage.tsx` inline styles (week range, ended notes body, note text and time) | Layout and typography in `style={{…}}`. | Moved to classes in `ClientOverviewPage.css`. The progress-bar `width: N%` stays inline (data-driven value, not layout). |
| 7 | `ClientOverviewPage.tsx` Retry (week load, ended-view load) and note Edit / Make private / Delete | Raw `<button className="text-link">` performing actions. | `ui/Button` ghost sm (D-TWF2-5). Delete stays Ghost: Danger is only for confirms. |
| 8 | `ClientOverviewPage.tsx` Review day, View all activity, Open, Open plan, Open settings | `Link` + `text-link`; they navigate. | Kept as links (D-TWF2-5). |
| 9 | `ClientsPage.tsx` empty view | Header and empty-state "Add client" both `button-primary` (two Primaries). | Both are `ui-btn` links; the header one is Secondary while the list is truly empty, Primary otherwise. Legacy `Button` import replaced with `ui/Button` (Clear filters, Load more). |
| 10 | `ClientRow.tsx` row action | Primary (`components/Button`), per #640. | Kept per README Q1 default ("keep as built"; no answer recorded). So the file still imports the legacy Button, and a Clients list with rows shows several Primaries (one per row) plus the header's. Follow-up if Firoz answers "Quiet". |
| 11 | Clients table "Next check-in" column header | 96 px column with a no-wrap header clipped at 1440. | `.col-checkin` widened to 116 px in `styles/clients.css` (not visually verified). |
| 12 | `e2e/banned-strings.spec.ts` | Unused `resolveClientWorkspacePath` and `API`. | Removed. |
| 13 | README Q3 (client header Primary) | Design system §6 says the header has no Primary; live header shows the next-step button. | Left in place per Q3 default; no change. |
| 14 | `workspace.css:2144-2158` (not owned) | `.wsh-acts .button-primary.wsh-reactivate` 36 px override no longer matches now that Reactivate is `ui-btn-primary`. Dead CSS; `ui-btn` md height is `--h-md`. | Follow-up: delete or retarget the rule in a task that owns `styles/workspace.css`. |

## 4a · app shell (`layout/AppShell.tsx`), findings only (D-TWF2-6)

Not edited. Checked by reading the markup and CSS, not by running the app.

- Menu, search, bell and account buttons are icon or composite controls with `aria-label`s and their own classes (`shell-menu-btn` 44x44, `shell-acct` min-height 44). `shell-menu-btn` has a `:focus-visible` rule; a `:focus-visible` rule for `shell-search`, `shell-bell` and `shell-acct` was not found in the files grepped (follow-up: confirm focus rings).
- Help dialog (`~:1065-1075`): "Email support" is a raw `button-primary` link and "Close" a raw `button-secondary` button; they should be `ui-btn` primary and secondary (follow-up, file owned by TW-LAT TWL-6 and #640).
- Account-menu and nav items (`shell-menu-item`, nav rows) are list-style menu buttons, not button tiers; no change suggested.
