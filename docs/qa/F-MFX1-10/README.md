# F-MFX1-10 · Motion in the app

The eight animations Firoz chose from the mocks. The rules are in [DESIGN-SYSTEM-v3.md §7](../../design/v3/DESIGN-SYSTEM-v3.md), the pieces in `apps/mobile/src/motion/`. Each picture is a strip of frames from the running app, left to right.

| # | What | Files |
|---|---|---|
| 1 | App open: the logo draws over the app while it loads, about 1.7 s on a warm start, 2.2 s at most | `1-app-open-light` |
| 2 | A full page that waits: the same dots light up in turn | `2-waiting-page-light` |
| 3 | Loading: blocks in the shape of the page breathe, then the content fades in | `3-loading-light` |
| 4 | Opening a client, or any page from a list: in from the right | `4-open-a-client-light` |
| 5 | Changing tab: the mark glides, the page fades in | `5-change-tab-light` |
| 6 | Logging a set: tick, green across the row, the next row lights up, the rest bar rises | `6-log-a-set-*` |
| 7 | Logging a meal: the form folds away, "Logged" and the numbers follow | `7-log-a-meal-*` |
| 8 | Finishing a workout: the line turns green, the log fades, the tick draws | `8-finish-a-workout-*` |

Decision: D-MFX1-34 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md). Smaller choices:

| # | Choice | Why |
|---|---|---|
| 1 | Nothing waits for an animation, except about half a second when a workout is finished. | That is the beat in which the line fills. The log is saved before it. |
| 2 | Values that arrive from the server while a page is open don't animate in again. | Only what takes the place of a loading shape fades in. |
| 3 | The launch image is the plain page colour. | The app draws the logo itself; with both, it showed, vanished and was drawn again. |
| 4 | Under the logo the app is hidden from screen readers; from the moment the logo fades, taps reach the page. With Reduce Motion on, a ready app shows after 0.4 s. | Otherwise something could be picked that can't be touched yet. |
| 5 | Home's title sits where the other tabs' titles do (18 px lower than before). | With the tabs fading into each other, the jump showed. |
| 6 | The loading blocks change shade in 8 steps per half breath, not on every frame. | They move by a dozen shades at most, so it looks the same and the page is painted far less often. |

## Checked

On Expo web at 393×852, light and dark. With Reduce Motion on, the finished state is there in the first frame (`8-finish-a-workout-reduce-motion-dark`).

The device gate runs with motion off on both platforms (Android already did; the iPhone simulator does since PR 746). The simulator draws on the test machine's processor, next to the local API the page waits for, so motion there slows the page down in a way a phone does not. The gate therefore does not show the motion itself.

Not seen on a phone yet. The launch image needs a **new app build**; everything else is JavaScript. On a phone, check the hand-over from the launch image to the drawn logo in light and dark, and that an older Android phone keeps up. Android 12 and later always show the app icon for a moment first.
