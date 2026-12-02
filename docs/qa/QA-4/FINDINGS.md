# QA-4 findings: flows that failed on main

Evidence: run logs of 46368001937 (Android) give only the failing assertion; the causes below come from reading the app screens. The PR device smoke is the proof.

| Flow | Cause | Fix (flow file only) |
|---|---|---|
| F17 `flows/v3/F17-role-switch.yaml` | Stale selector. Trainer More has no "Switch role"; the dual-role row is "Switch to client view". | Scroll to and tap "Switch to client view"; the role-select, Back and coach-view assertions are unchanged. |
| z12-29/1 `device/z12-29/1-delete-and-reactivate.yaml` | Stale / ambiguous selector. `tapOn: "Privacy"` also matches the More footer link ("Terms · Privacy"), so the Privacy page was not the one reached. | Tap the Account row by its unique hint "What your coach can see", wait for `id: privacy`, then keep the "How FitBud handles your data." assertion. |
| z12-36/2 `device/z12-36/2-trainee-today-diet.yaml` | Day-dependent seed state. "Something different" only shows under a meal that can still be logged, which depends on the time of day. | Wait for `day-eyebrow`, the Diet header that always renders. Screenshot and no-crash checks kept. |
| F30 `flows/v3/F30-trainer-back.yaml` | Test-hook defect, probably an app issue: `client-status` is a bare wrapper `View` (no layout props) in `ClientStatusScreen`, so Android can flatten it and not expose it. Not confirmed from a hierarchy dump. | Detect the client page by `client-add-note`, a pressable that is always on the page. All back-target assertions are kept. App follow-up: add `collapsable={false}` to the `client-status` View. |

No app code changed. z12-36/3 `workout-day-cta` and the older z12-36/2 findings in `docs/qa/QA-nightly-device-handoff.md` are out of scope.

## Run on head 93e268e (device job logs; Android 143305354070, iOS 143305354027)

Proven by the run: F17, z12-36/2, F02, F16 and both launch flows pass on both platforms; F30 passes on Android. The two failures below were reported by Maestro with the failing assertion only (no hierarchy dump), so the causes are reasoned from the app source and not yet confirmed by a run.

| Flow | Failure in the run | Reasoned cause | Fix (flow file only) |
|---|---|---|---|
| z12-29/1 Android | `"Delete account" is visible` false after Privacy was reached (so the Privacy tap itself worked there). | The Legal document list sits above "Your account" on `PrivacyScreen`, so the Delete row is below the fold on a phone. Not an app bug. | `scrollUntilVisible` and tap by `id: privacy-delete-account`. |
| z12-29/1 iOS | `No visible element found: "What your coach can see"`. | `M2Row` sets `accessibilityLabel={label}` on its Pressable, so iOS exposes the row as "Privacy" and the hint text is not a separate element (Android does expose it). Row a11y labelling, not a blocker. | Platform guard: Android keeps the hint selector; iOS taps the "Privacy" row (the Account page has one). |
| F30 iOS | `"Remind.*" is visible` false after tapping `needs-you-action` index 0. | Unconfirmed. Either the Remind button is exposed on iOS by its testID rather than its "Remind {name}" text, or the first card opens the exception screen or a non-remindable item. | Wait for `review-sheet-resolve` or `exception-resolve` (optional waits), keep the Android "Remind.*" and back-step assertions, and on iOS assert `review-sheet-remind` or `exception-remind` by id for whichever screen opened. Weakness: if neither screen opens, the iOS branch no-ops. The BK-review screenshot shows what opened. |

If z12-29/1 iOS or F30 iOS still fails on the next run, read its screenshot before changing more: F30 iOS then points at an app issue (a card whose review has no Remind) to be recorded here, not worked around.
