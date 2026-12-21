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
