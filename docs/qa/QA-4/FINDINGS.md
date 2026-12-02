# QA-4 findings: flows that failed on main

Evidence: run logs of 46368001937 (Android) give only the failing assertion; the causes below come from reading the app screens. The PR device smoke is the proof.

| Flow | Cause | Fix (flow file only) |
|---|---|---|
| F17 `flows/v3/F17-role-switch.yaml` | Stale selector. Trainer More has no "Switch role"; the dual-role row is "Switch to client view". | Scroll to and tap "Switch to client view"; the role-select, Back and coach-view assertions are unchanged. |
| z12-29/1 `device/z12-29/1-delete-and-reactivate.yaml` | Stale / ambiguous selector. `tapOn: "Privacy"` also matches the More footer link ("Terms · Privacy"), so the Privacy page was not the one reached. | Tap the Account row by its unique hint "What your coach can see", wait for `id: privacy`, then keep the "How FitBud handles your data." assertion. |
| z12-36/2 `device/z12-36/2-trainee-today-diet.yaml` | Day-dependent seed state. "Something different" only shows under a meal that can still be logged, which depends on the time of day. | Wait for `day-eyebrow`, the Diet header that always renders. Screenshot and no-crash checks kept. |
| F30 `flows/v3/F30-trainer-back.yaml` | Test-hook defect, probably an app issue: `client-status` is a bare wrapper `View` (no layout props) in `ClientStatusScreen`, so Android can flatten it and not expose it. Not confirmed from a hierarchy dump. | Detect the client page by `client-add-note`, a pressable that is always on the page. All back-target assertions are kept. App follow-up: add `collapsable={false}` to the `client-status` View. |

No app code changed. z12-36/3 `workout-day-cta` and the older z12-36/2 findings in `docs/qa/QA-nightly-device-handoff.md` are out of scope.
