# F-MFX1-5 · Intake review and first coaching setup on mobile

A trainer can take a client from a sent intake to a scheduled plan on the phone, as trainer web does (`OnboardingReviewPage`, `ConfigureCoachingPage`). Same endpoints, contracts and api-client methods; no API change.

The way through: **Review intake** on the client page → **Mark ready and set up coaching** → **Coaching setup** → **Save and build the plan** → the "Build a plan" sheet → publish.

## Decisions (26 Dec 2026)

There is no mobile frame for these screens. They follow the web's behaviour and the mobile prototype's style (D-MPX1-1), from the shared components. Each can be changed later.

| # | Decision | Why |
|---|---|---|
| 1 | Answers the form flags come first, under "Keep in mind". The limitation the client page already shows gets its own card there when the form does not flag it. | The contract says a flag is never inferred, and the standard intake flags nothing. The knee should still be read first. |
| 2 | Every answer shows in full; an empty one says "Not answered". | On a phone, scrolling is easier than "Show more" on each answer. |
| 3 | The intake opens again from "Goal and intake", read only. | It used to open the web. |
| 4 | The setup sends a draft and turns coaching on in one tap. There is no separate "Save draft"; leaving with changes asks first. | The first setup is short. A draft started on web is loaded and continued, and its notes are kept. |
| 5 | The goal comes from the intake: the option the client picked, or how their answer starts when that is short enough to read next to a name. The detail keeps the whole answer. | The coach checks and changes it in the same place. |
| 6 | Targets start at the usual values (3 workouts, 3 meals, weekly check-in). The hours to log in are closed behind "Change". | Few coaches change them at the start. The web's own saved defaults live in that browser, so the phone can't read them. |
| 7 | The check-in form shows only when the coach has forms of their own. | Otherwise there is nothing to choose. |
| 8 | If the setup was changed somewhere else, it offers "Load the latest" and overwrites nothing. When the stored setup is what this phone sent, an earlier answer got lost, so it carries on. | A retry after a dropped connection just works. |
| 9 | A client who is ready but not set up gets "Set up coaching" as the next step on the client page and "Coaching to set up" in the client list. "Build a plan" comes after it. | Until then nothing is scheduled, whatever is published. |
| 10 | Changing a setup that is already active stays on web. Its values show under "Goal and intake". | Not asked for; on web that is a new version with its own dates. |

Publishing before the setup is D-MFX1-24.

## Captures

Expo web on the local demo seed: copy, structure, states and values, not native layout. No device run.

| Step | Files |
|---|---|
| Intake to review, on the client page | `1-client-page-*` |
| Intake, short and in full | `2-intake-*`, `2-intake-full-*` |
| Coaching setup, short and in full | `3-setup-*`, `3-setup-full-*` |
| On to the plan | `4-build-a-plan-*` |
| Publishing before the setup: review, result, the setup, done | `5-publish-review-*`, `6-publish-result-*`, `7-setup-with-plan-*`, `8-done-*` |

Checked in the demo database after each path: 28 meals over 7 days for "Demo Indian meals", with the plan published after the setup and before it. Publishing alone made none.
