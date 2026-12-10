---
id: DPF-4
title: "Weekly check-in: the weight starts at the last value"
batch: DPF
depends_on: []
lane: mobile
wave: 8
files_owned:
  - apps/mobile/src/trainee/CheckinScreen.tsx (the weight field and the form's initial values)
  - apps/mobile/src/trainee/CheckinScreen*.test.tsx (the tests it touches)
  - apps/mobile/.maestro/flows/v3/F11-weekly-checkin.yaml (step 1 only: add the prefill assertions)
frames: []
model: sonnet
size: S
---
## Outcome
Step 1 of the weekly check-in shows the last weight in the field (for example 62.4 kg when the link says "Last: 62.4 kg • Sat 14 Nov") and the − / + buttons move from it.

## Context
Firoz, 10 Dec 2026: step 1 shows the WEIGHT as a long dash with "kg" next to the − / + buttons. The Progress "Log weight" sheet already opens at the latest weight (`ProgressTab.tsx:661-677`), so the two screens should agree. The device pass found that sheet is a typed keypad (F10b); the check-in keeps its − / + steppers (D-DPF-3: same starting value, not the same control).

## Root cause
`CheckinScreen.tsx:436` shows `shown = answered ? String(numeric) : "—"`. The last weight is kept out of the form values on purpose (`:650-681`, D-W6-34): it is loaded into `lastWeight` as a hint only, so an unconfirmed old weight is never sent. The steppers already start from `lastWeight.value` (`:429-434`), so the first press goes from 62.4 to 62.5 while the field shows a dash until then. D-DPF-3 reverses the hint-only rule for the weight field because Firoz asked for it.

## Gap list
Written against `main` at `b5ef3b3c`; re-check on the latest `main`.
- Put the last weight into the form's initial values for the weight field when the check-in has no stored answer for it (`valuesFromStoredAnswers` result empty for that field), once `getProgressSummary` has answered, and only if the trainee has not typed or pressed anything in the meantime. A stored answer on a draft always wins.
- Show the "Last: 62.4 kg • Sat 14 Nov" line as a plain reference. It no longer needs to be a button (remove the "Use last weight" press, or keep it disabled-looking only if removing it breaks tests).
- With no previous weight the field stays a dash and the steppers start at 70, as now.
- The prefilled value is saved to the draft and counted as answered like any other value, and is what a send submits. The trainee can change it with − / + first.
- Keep other measurements (waist and the rest, `MeasureRow`) as they are.

## Acceptance criteria
- [ ] Step 1 opens with the last weight in the field and "Last: …" under it; − / + move it by 0.1 kg.
- [ ] No previous weight: dash, steppers from 70, nothing counted as answered.
- [ ] A draft with a stored weight keeps it (not replaced by the last weight).
- [ ] The step counts the prefilled weight as answered, so Next is enabled when weight is the only required field; the sent check-in carries the prefilled value.
- [ ] Opening, backing out and reopening the check-in does not move the value.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; update tests that assumed the dash.

## Tests to add
Prefill with a last weight; no last weight; stored draft wins; the slow `getProgressSummary` answer does not overwrite a value the trainee already changed.

## Device run
F11 gains, at step 1: assert the weight field shows a number, not "—" (the seeded trainee has weigh-ins), tap Increase weight once, assert the value changed. Do not change the rest of F11 (DPF-6 owns its later steps).

Flows for "ready for device run": `launch`, `flows/v3/F11*.yaml`, `flows/v3/F12*.yaml`.
