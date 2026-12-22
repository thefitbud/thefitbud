# Handoff UI visual check

Captured with Playwright (Chromium) on the demo seed, signed in as the demo trainer.
Web 1440×900 (`*-web.png`) and a phone width of 390×844 (`*-narrow.png`).

Screens: Clients (+ Updates filter, Paused filter), Check-ins (Upcoming tab), Progress
(same days of each week), Client settings (pause / paused / resumed), Coaching defaults,
Templates (use for a client), Plan editor (swap exercise).

Found and fixed while checking:

- Check-ins, Upcoming tab: the other tabs showed 0 and the lede said "Nothing to review";
  they now keep their counts. On a phone the five tabs pushed the page sideways; the tab
  strip now scrolls instead.
- Swap exercise: equipment showed as raw codes (`pull_up_bar`); it now reads "Pull up bar".
  Options with the same equipment as the exercise now come first.

Known, not from this work: the Templates page scrolls sideways at 390 px; the
"Clear reps" button in the plan editor sits oddly under the Reps field.
Not captured: a client who already has a draft in the template dialog (covered by a unit
test), and the real phone apps (iOS 393×852, Android 412×915).

## Decisions (Firoz, 22 Dec 2026)

- **Exceptions model:** keep as is. Severity, acknowledgement and the Open/Later/Reviewed
  queues stay; "only the trainer resolves an exception" still holds. Revisit after the beta.
- **Meal alternatives in the plan editor:** not built. Trainers swap meals by editing them.
- **Coaching defaults:** stay browser-only (per trainer, like Units). Moving them to the
  server is a later change that needs a migration and mobile support.

Decisions taken during the work (not yet confirmed by Firoz): "changed duration" skipped (no
planned duration in the plan model); mobile gets a Paused chip only (no Upcoming tab, no
pause control); pause keeps the client active, with only reminders and automatic exception
checks off.

Review follow-ups (not blocking): while a client is paused, their already-open exceptions are
also hidden from Home attention (nothing is resolved; they return on resume). Home "View all"
opens the Clients list on the Updates filter, because there is no cross-client Activity page.
The default mobile Activity feed now also lists changed-set events.
