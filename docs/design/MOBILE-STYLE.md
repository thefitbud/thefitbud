# How the phone app uses colour and movement

**This page is the current colour and movement style of the phone app (`apps/mobile`, trainer and client, iOS and Android). Read it before you change or add a mobile screen.** Colours follow trainer web's ([`WEB-STYLE.md`](WEB-STYLE.md)); layout stays with [`mobile-prototype/`](mobile-prototype/README.md), whose purple this page replaces (Firoz, 31 Dec 2026, D-MFX1-52).

- **Values** live in `packages/ui-mobile/src/palette.ts`. `palette.test.ts` beside it measures contrast in both themes. `apps/mobile/src/components/coloursFromTheme.test.tsx` compares the table below with it and keeps purple out of the screens.
- `packages/tokens` belongs to trainer web. Don't change it for the phone app.
- The app follows the phone's light or dark setting. There is no switch in the app (D-W12-12).

## The idea

1. A client opens the app to log one thing. The next thing to log is the darkest block on a light screen and the white button on a dark one. Everything else is quieter.
2. Colour is news. A calm screen is navy, white and grey; coral, red and green each say one thing, so they are seen when they appear.
3. Finishing something feels finished: what was coral or navy turns green, once, in place. That is the reward. No confetti, points, streaks or praise.

## Colour (checked)

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F1F1F4` | `#111113` | The page |
| `card` | `#FFFFFF` | `#1B1B1E` | Cards, sheets |
| `solid` | `#17122E` | `#F4F4F6` | Main button, chosen tab, chosen filter, switch that is on |
| `onSolid` | `#FFFFFF` | `#17122E` | Words and icons on `solid` |
| `day` | `#17122E` | `#F4F4F6` | The selected day |
| `brandTint` | `#E9E8ED` | `#33333A` | Quiet button, icon tile, neutral tag |
| `fill2` | `#E6E5EA` | `#33333A` | Notice on the page, segmented control |
| `heroB` | `#17122E` | `#29292E` | The one dark card on a page |
| `ink` | `#1E1B38` | `#F4F4F6` | Titles and values |
| `ink2` | `#4B4A62` | `#C2C2CB` | Text that explains |
| `ink3` | `#5F5F76` | `#A8A8B3` | Second lines, times |
| `line` | `#E6E5EA` | `#2E2E33` | Lines between rows |
| `coral` | `#FF587D` | `#FF587D` | Live today (see below) |
| `crit` | `#C62839` | `#FF8F95` | What is wrong |
| `critTint` | `#FCEAEC` | `#472126` | Behind words that are wrong |
| `done` | `#08755E` | `#73E6C5` | What is done |
| `tickDone` | `#0B8B72` | `#0F9A7F` | Finished bars and day dots |

Navy would vanish on a dark screen, so whatever is navy in light turns white with navy on it.

### Which colour goes where

| Colour | Means | Where | Never |
|---|---|---|---|
| **Navy** (white in dark) | Do this, or this is chosen | Main button, chosen tab, day, filter or option, macro and progress bars, chart lines | On two buttons side by side |
| **Coral** | Live today, or new | Calorie ring for today, today's open ring in the week strip (not on a rest day), this week's bar, the latest point on a chart, unread dots, a record just set, the rest timer | On a button, on words, on a large area, on a past day |
| **Red** | Something is wrong | Missed, overdue, critical, pain, a limitation, failed, a wrong field, deleting or ending for good | "Due", "waiting to send", notifications off, signing out |
| **Green** | Done | Logged, finished, reviewed, on track, sent, a full row of bars | Anything not finished, decoration, a switch |
| **Grey** | Everything else | Initials, icon tiles, neutral tags, "Attention" and "Off plan" tags | |

- Colour is never the only sign. Done is also a tick or a filled dot, missed a bar or a cross, today an open ring.
- In a coach's list red stays for **Critical**, overdue, pain and limitations. "Attention" is a grey tag with a warning icon, so the urgent rows are found first.
- One dark card (`HeroCard`, `DarkCard`) on a page, for its main thing. Flat, no gradient. The shaded area under a chart line is the only fade.
- A quiet block that sits on the page uses `fill2` or `brandTint`. `fill` is the page's own colour and vanishes there; it is for blocks inside a card.
- `brandInk` and `ink` are the same to the eye. To set a value apart, use weight, or `ink` beside `ink3`.
- Never write a literal colour in a screen. Two exceptions: WhatsApp's own green, and the pictures of the phone's lock screen (`trainee/notifications/`), which look the same in both themes.

## Movement

Movement answers "what did my tap change?". The full list is in [`v3/DESIGN-SYSTEM-v3.md`](v3/DESIGN-SYSTEM-v3.md) §7, the pieces are in `apps/mobile/src/motion/`.

| When | What moves |
|---|---|
| The last thing planned for today is logged | Today's coral ring in the week strip closes into a green dot, 420 ms, once |
| The last bar of a row fills (sets, meals, workouts) | The row washes to green |
| Another tab is tapped | The solid mark glides over; icon and word change colour as it passes, so nothing is unreadable halfway |
| A set is logged | The row turns green under its tick |

- With Reduce Motion on, the end state is there at once.
- Opening a screen on something already done shows it done. It doesn't replay.
- Nothing waits for an animation, nothing bounces, no number counts up.
