# QA-FIX · make the device runs trustworthy before the fix waves (FitBud UI, 1 Dec 2026)

**Source:** the QA agent's handoff [`docs/qa/QA-nightly-device-handoff.md`](../../qa/QA-nightly-device-handoff.md) ("Open items, in priority order"), the closing comments of PR #637 and PR #632, open PR [#641](https://github.com/thefitbud/thefitbud/pull/641) and its device runs, and branch `claude/serene-dijkstra-sazrhf` (banner drain, never opened as a PR).

## Why these go first (evidence)
Every wave ends with "ready for device run", where FitBud UI runs the wave's Maestro flows. Right now a red result can't tell a real bug from a harness failure:
- **The launch smoke fails on both platforms in every run started after 00:00 IST** (handoff item 1, PR #637). `launch` runs on every mobile PR and in every wave device run.
- **The Android sign-in read-back flake** fails PR runs intermittently: the typed email doesn't stick (handoff item 2; runs 46335888469, 46335088756; #641's F16 run 46365962393). Almost every flow starts with sign-in.
- **Flows that fail on `main` at steps unrelated to sign-in:** F17 at "Switch role", z12-29/1 at "How FitBud handles your data.", z12-36/2 at "Something different" (runs 46368001937, 46368338657), and F30 at `id: client-status` (handoff item 4). z12-36/2 is the Today / Diet journey that Wave 2 changes.
- **On iOS, the "reviewed your check-in" banner stays up longer than 15 s.** That caused 4 of 13 iOS failures in device-gate run 46318086750.

The QA tasks touch only Maestro flows, harness tests and one small app file. They cost few tokens; most of their time is device-run wall clock.

## Tasks (in order; one session each)
| Task | Title | Size | Model | Depends on |
|---|---|---|---|---|
| [QA-1](QA-1.md) | Finish and merge PR #641 (one shared sign-in helper) | S | haiku (update branch) + sonnet reviewer | — |
| [QA-2](QA-2.md) | Launch smoke passes at any hour (launch flows only) | M | sonnet | QA-1 |
| [QA-3](QA-3.md) | Android sign-in read-back flake | M | sonnet | QA-1 |
| [QA-4](QA-4.md) | Main-failing flows: F17, z12-29/1, z12-36/2, F30 | M | sonnet | QA-1 |
| [QA-5](QA-5.md) | iOS notice banner hold is capped; flows drain it by testID | S | sonnet | QA-2 |

**What to do with #641:** finish it (QA-1). It's done, tested (267 harness tests, a mutation-checked placeholder guard), mergeable, and only 4 docs commits behind. Its red device rows are the known `main` failures that QA-2 to QA-4 fix. Closing it would throw away a working consolidation that QA-3 builds on.

## Rules for QA-FIX tasks (exceptions to AGENTS.md "Usage on Claude Pro")
- **The PR device smoke is the evidence.** List the flows to run on a `Device flows:` line in the PR body (`device-scope` picks them up). Wait once for `device-report` as well as `ci`, `e2e` and `banned-strings`. Agents still never dispatch `device.yml`.
- **"Fails on `main` too" is a valid result** for a step this task doesn't own. Show it with a `main` run of the same flow (existing run IDs are fine), and list it rather than chase it.
- No blind retries. A retype or extra wait is allowed only behind a check that proves it's needed (for example, read-back shows the placeholder), and it must log a clear message.
- Never weaken an assertion to make a flow pass. Assert a stable testID instead of copy when the copy depends on the day.
