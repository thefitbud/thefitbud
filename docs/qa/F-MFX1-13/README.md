# F-MFX1-13 · One active coach at a time, 30 Dec 2026

Firoz: "If a client has active coaching relationship with a coach a new coach cannot have them onboarded so refuse it." Decision: D-MFX1-51 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md).

| Where | Before | Now |
|---|---|---|
| A coached client opens another coach's invite, signed in | They could join; the app then had two active coaches to choose from | "You already have a coach": who coaches them now, who invited them, what to do. Nothing is written and the invite stays good |
| The same, but the app didn't know yet when they tapped **Join** (another phone, or no connection for the check) | Joined | The API refuses (409 `ALREADY_COACHED`) and the same page opens, without the current coach's name |
| The same person, signed out | "Sign in to join", then as above | Unchanged up to signing in, then as above. If a sign-up with this invite had stopped halfway, the page shows at once, with **Sign in** |
| An earlier coach asks them to restart | They could confirm | Refused; the reason shows in the restart sheet, and the request waits |
| The coaching has ended, or the invite is from their own coach | Joins | Unchanged |

## Checked

Expo web against the local API and demo seed, end to end: Aarav (coached by Rahul) opened an invite from Priya and saw the page; **Got it** went back to Today; after Rahul ended the coaching the same invite showed **Join Priya** and joined.

| Screen | Files |
|---|---|
| The page, 393×852 light | `coached-light.png` |
| The page, 320×693 dark | `coached-dark-320.png` |

## Nightly Android flows

Five of the thirteen nightly flows had failed since the restyle of 25 Dec. The screens were right and the flows were out of date:

| Flow | Why it failed | Now |
|---|---|---|
| Trainer: clients, attention, note | The name also matches the new button under a client's row, which opens another tab of their page | They open the row by its id |
| Trainer: clients | "This week" is now part of "At a glance" | Looks for the card and its workouts line. It also scrolls to the first client, who starts below the fold on a long list |
| Trainee: progress | No "Measurements" heading any more | Looks for **Log weight**, **Log waist** and the week's workouts |
| Trainee: workout | After the summary it waited for "Done" to go away; the Workout tab's legend now says "Done" too | Waits for the summary to go and the tab bar to come back |

On 30 Dec the nightly workout flow stopped earlier, at "Workout done". On both of the pull request's Android runs (52759649334 and 52760183561, demo seed) the same flow finished the workout, shared it and came back to the tab, so that step works; the one nightly failure is not explained.
