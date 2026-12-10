---
id: DPF-6
title: "Maestro flow drift: F10, F10b, F10c, F11, F15, F22, F24 match the current screens"
batch: DPF
depends_on: [DPF-3, DPF-4]
lane: mobile (Maestro only)
wave: 8
files_owned:
  - apps/mobile/.maestro/flows/v3/F10-offline-sync.yaml
  - apps/mobile/.maestro/flows/v3/F10b-offline-sync-offline.yaml
  - apps/mobile/.maestro/flows/v3/F10c-offline-sync-reconnect.yaml (only if it still fails after F10b is fixed)
  - apps/mobile/.maestro/flows/v3/F11-weekly-checkin.yaml (the reviewed-check-in part, step 78-88; DPF-4 owns step 1)
  - apps/mobile/.maestro/flows/v3/F15-settings-account.yaml
  - apps/mobile/.maestro/trainee/settings.yaml (the same pattern, only if a flow still uses it)
  - apps/mobile/.maestro/flows/v3/F22-reply-question.yaml
  - apps/mobile/.maestro/flows/v3/F24-session-diet-review.yaml
frames: []
model: sonnet
size: S
---
## Outcome
These flows pass on Android and iOS, light and dark, with no app change. In the device pass on `b75a5323` the app behaved correctly in each case; the flows were looking for old copy or matching text from a screen underneath.

## Context
Maestro matches whole-text regexes, and on Android it also sees text of hidden screens underneath (nodes with `important-for-accessibility=false`). Rule for every fix here: never use text that also exists on the screen underneath as a "where am I" check; assert something unique to the target screen.

## Fix list (current state of each flow, written against `main` at `b5ef3b3c`; re-check)
1. **F10 part 1**, `F10-offline-sync.yaml:56-58`: `visible: "Today's meals"`. The Diet heading is "Meals" with "n of m logged". Replace with `visible: "Meals|.* of .* logged"`. (DPF-3 keeps that heading.)
2. **F10b**, `F10b-offline-sync-offline.yaml:28-38`: it taps "Increase", "Save" and waits for "Adjust with the stepper, then save." The Log weight sheet is now a typed keypad (`ProgressTab.tsx:1060-1100`: input with label `<title>, <unit>`, button "Save weight"; other measurements use "Save"). Copy the working pattern from `F12-progress-weight.yaml:46-65`: tap "Log weight", `eraseText: 6`, `inputText`, tap "Save weight"; Waist the same with "Save". Replace the old not-visible waits with `notVisible: "Save weight"` / `"Save"`. Keep the later `Weight .* kg` and `Waist .* cm` Sync-status asserts and make the typed values match. **F10c** failed only because F10b left the sheet open; fix it only if it still fails afterwards.
3. **F11 reviewed check-in**, `F11-weekly-checkin.yaml:78-88`: `tapOn: "Sun [0-9]+ [A-Za-z]+(?!.*will review).*"`. The lookahead only works where Android merges the row label. The Progress check-in rows are a title and a subtitle (`ProgressTab.tsx:995-1035`), so Maestro sees the title alone and taps the newest row, the one just sent, which correctly opens "Sent to <coach>". Tap by the reviewed subtitle instead: `scrollUntilVisible` then `tapOn: "Acknowledged|Reviewed.*|.* · reviewed"` (subtitle comes from `outcomeCopy` or `"<outcome> · reviewed"`, `ProgressTab.tsx:1000-1008`). Keep the `scroll` that lifts the row above the iOS tab bar. iOS F11 light passes today (iOS merges the label); it must keep passing.
4. **F15**, `F15-settings-account.yaml:44-62`: after Back from Quiet hours or Meal times the flow waits for "Coached by Rahul.*" (More), but Back lands on Reminders. The wait still passes on Android because hidden More text matches, then `tapOn: "Account"` taps the wrong place. Tap Back twice (sub-screen, then Reminders), or wait for `notVisible: "REMIND ME ABOUT"` first, and assert something only More has (for example "Sign out") before tapping Account. Apply the same to `.maestro/trainee/settings.yaml` lines 68 and 97 if still used. iOS (native back stack) must keep passing; on iOS the failure showed at the first wait.
5. **F22**, `F22-reply-question.yaml:~25-38`: the flow looks for "Reply .*", which is below the fold (Z14-22 caps sections), and the fallback is skipped because "Asked you" (a section header) is visible. Use `scrollUntilVisible` for `Reply .*` (timeout 30000), `tapOn: "Reply .*"` with `index: 0`, and wait on something only the detail has ("Reply on WhatsApp"), never the section title.
6. **F24**, `F24-session-diet-review.yaml:62-75`: the guard `notVisible: "Plan|Logged|WhatsApp"` is false because the client screen underneath the Food screen still exposes a "WhatsApp" button (hidden node), so the meal tap is skipped and the sheet never opens. Tap a meal row unconditionally (`tapOn: "Breakfast.*"`), wait for the sheet's own control, then `tapOn: "Dismiss"` (`DietMealSheet.tsx:85`). Drop the "WhatsApp" guard.

## Acceptance criteria
- [ ] No app source changed (`git diff --stat` shows only `.maestro/**`).
- [ ] The flows above pass on Android in light and dark in one dispatch, and on iOS in one run. No extra device runs for a flow-only change beyond that.
- [ ] `pnpm test` (harness tests that read flow files) passes.

Flows for "ready for device run": `flows/v3/F10*.yaml`, `flows/v3/F11*.yaml`, `flows/v3/F15*.yaml`, `flows/v3/F22*.yaml`, `flows/v3/F24*.yaml`. Dispatch per platform, light first, in two chunks (F10 to F15, then F22 and F24), so no job passes the time limit.
