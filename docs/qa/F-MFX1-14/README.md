# F-MFX1-14 · The phone app in navy-black, white and coral, 1 Jan 2027

Firoz asked for the phone app to match trainer web in colour only: layout, features and wording stay. Rules: [MOBILE-STYLE.md](../../design/MOBILE-STYLE.md). Decisions: D-MFX1-52 to D-MFX1-59 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md).

| Before | Now |
|---|---|
| Purple buttons, links, chosen tab and day; lavender backgrounds | Navy-black in light, white with navy text in dark; neutral greys |
| Purple calorie ring | Coral for today; navy for a past day |
| Red on things that weren't wrong (due, waiting to send, signing out) | Red only for what is wrong |
| Green on switches, initials and tiles | Green only for done |
| Every tag in a coach's list looked urgent | Attention is grey with an icon; red stays for Critical, overdue, pain and limitations |
| A skipped meal read a green "Logged" on Today | A grey "Skipped", as on Diet |
| On Android in dark, the knob of a switch vanished into the card | White knob on a grey track |
| Dark mode flashed white each time a client changed tabs | It stays dark |

Two small movements were added: today's coral ring closes into a green dot when the last thing is logged, and a row of bars turns green when it fills. Reduce Motion shows the end state at once.

## Checked

Expo web against the local API and demo seed. 157 screens in light and dark at 393×852, the ten tabs in dark at 412×915 and in light at 320×915. The sheets below show the main ones.

| Screens | Light | Dark |
|---|---|---|
| Client | `client-light.jpg` | `client-dark.jpg` |
| Trainer | `trainer-light.jpg` | `trainer-dark.jpg` |
| Signing in and joining | `joining-light.jpg` | `joining-dark.jpg` |

Contrast is measured for every pair in both themes by `palette.test.ts`, which also keeps purple out of the palette; `coloursFromTheme.test.tsx` keeps it out of the screens.

## Still to do

- No device run. The launch screen colour changed, so it needs a new build. Check on a phone: the launch screen, the status bar in both themes, the glide of the tab mark, and a push on the lock screen.
- The phone previews in trainer web still show the purple app. That belongs to the web side.
