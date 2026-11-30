# TWF-1 · trainer web quick fixes

Scope: `apps/trainer-web`, `apps/api` (item 8 only), `packages/contracts`/`api-client` if a typed limit response is needed. No mobile. Design source: repo tokens, shared components, AGENTS.md, docs/design* (not the trainer web mocks). Each item: unit/component test + e2e where a page flow is touched. File lists are discovered by the implementer and recorded in the PR.

1. **Wordmark** — Goal: sidebar reads "FitBud". Files: sidebar/layout component. Acceptance: no lowercase "fitbud" wordmark in UI. Test: component test on text; banned-strings e2e stays green.
2. **Header search** — Goal: remove ⌘K hint/icon. Files: header search in layout. Acceptance: no ⌘K/kbd hint shown. Test: component/e2e asserts absent.
3. **Clients page search** — Goal: one search bar (page-level, wired to list). Files: clients page, header. Acceptance: exactly one searchbox on /clients and it filters. Test: e2e count + filter.
4. **Clients row actions** — Goal: fixed right-aligned action column; one next-step button per row at equal width (shared Button, primary); other actions in the existing ⋯ menu, else dropped and row click opens client. Acceptance: all row buttons share x-position and width. Test: e2e bounding-box check.
5. **Client header Remind** — Goal: remove "Remind" button; Activity tab keeps reminding. Test: e2e absent in header, present in Activity.
6. **Notification popover** — Goal: ~360px popover anchored to bell, shared card/list styles; row = icon, bold title, one-line body, relative time, unread dot; empty state; closes on outside click, Esc, route change, bell; focus in on open, back to bell on close. Test: component + e2e of each close path and focus.
7. **Plan › Versions disclosure** — Goal: chevron button replaces Hide/Show text; aria-expanded; rotates. Test: component test aria-expanded toggles.
8. **Activity › Remind limit** — Goal: no error page after rapid taps. Typed API limit response (static message, retry info), inline friendly copy "You've already reminded {firstName} today. You can remind again tomorrow.", button disabled while limited, debounce in flight, Sentry only for unexpected errors, no raw status text. Test: API test for limit code; web test for inline copy + disabled; e2e 3 rapid taps shows no error page.
