# MPX-1 · Mobile app in the prototype's style

Asked for by Firoz, 24 Dec 2026: every mobile screen, sheet and in-between state matches the prototype; screens it doesn't have follow its style. Trainee first, then trainer. Trainer web is out of scope.

- **D-MPX1-1** · Source · [`docs/design/mobile-prototype/`](../../design/mobile-prototype/README.md) replaces the v3 mocks and earlier frames for mobile (Firoz, 24 Dec 2026).
- **D-MPX1-2** · Colours · The prototype's palette lives in `@fitbud/ui-mobile`, not `@fitbud/tokens`, because trainer web reads the shared tokens. Dark is derived from the same hues and still follows the system (D-W12-12).
- **D-MPX1-3** · Week strip · The selected day is a filled violet cell and today is violet text; the coral ring is gone. A mark's shape carries the state too: dot done, ring partial or to do, bar missed. Each cell speaks its date and state.
- **D-MPX1-4** · Kept from the app where the prototype is thinner · The set table in the active workout, each meal's kcal on Diet, and the missed-workout notice stay, restyled.
- **D-MPX1-5** · Progress · One measurement at a time (Weight or Waist) with 2W / 1M / 3M. The weight and waist cards and the month labels under the chart are gone; every entry is in View entries.
- **D-MPX1-6** · Section headings · Sentence case, never caps. Small caps stay only for eyebrows inside a card.
- **D-MPX1-7** · Trainer plan editing on mobile · The earlier hold on templates, and on creating, assigning and editing plans from the phone, is lifted (Firoz, 24 Dec 2026). It uses the existing API.
- **D-MPX1-8** · Status bar · Every full page's root is `components/SafeArea`, which clears the Android status bar once however pages nest; pages in a full-screen `Modal` go in `ModalPages`. The old 24 pt top padding hid the missing inset, and the header block (`Mast`) has less. No screen adds its own inset.
- **D-MPX1-9** · Sheets · A white sheet with its title and a Close tile, no grab handle. A Cancel row repeated under the title's Close is dropped.
- **D-MPX1-10** · Privacy copy · More → Account → Privacy said step counts never leave the phone and the coach can't see them. That was wrong: the daily total is shared with the coach (AGENTS.md product rules, Steps setup). It now says so.
- **D-MPX1-11** · Launch screen · The splash uses the app's page colour and Inter (it was cream with a fallback monospace font), with a dark version for phones in dark mode. The app icon is unchanged. Needs a new build to show.
- **D-MPX1-12** · Sheets in dark mode · `BottomSheet` follows the system theme itself. Sheets opened from the app shell sat outside any page's theme and drew a white sheet with light text.
- **D-MPX1-13** · Trainer Home · The first tab is called Home and opens with a greeting, as in the prototype; "Needs you" heads its list. The four sections, their order and the Review / Reply actions are unchanged. The prototype's schedule and tasks are left out: nothing stores them.
- **D-MPX1-14** · Dark palette · The 24 Dec reference has its own dark theme, so dark now uses those colours instead of derived ones (replaces that part of D-MPX1-2). Two mobile tokens carry filled violet controls: `solid` and `onSolid`; `brand` in dark is for text, icons and links only. Macro bars are violet, green and orange. The app still follows the system setting, with no switch in the app.
- **D-MPX1-15** · Trainer Clients, Check-ins, More · One card per client: name, status and, below a rule, what waits. Search is always on the page and always covers every client, whatever filter was picked. The check-in that has waited longest leads its list on a violet card. Add client stays on web.
