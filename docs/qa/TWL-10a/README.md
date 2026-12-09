# TWL-10a: activity items carry meal name and compliance

API only; no UI change. Test: `apps/api/src/routes/workspaces.meal-activity.test.ts` (demo seed, Aarav Shah, 50 meal items).

## Embedded fields (meal items of `GET /workspaces/relationships/:id/activity` and the overview's `recentActivity`)
All optional and additive (D-TWLAT-7).
- Meal name: already `title` (= `mealName`); unchanged.
- `compliance` (null when nothing logged): `id`, `outcome`, `notes`, `deviationKind`, `mediaAssetId`, `loggedItems`, `loggedTotals`, `lastEditedByRole`.
- `plannedEnergyKcal`: planned kcal of the prescription (same rule as the web's `planEnergyKcal`).

## Counts
| | Before | After |
|---|---|---|
| D1 round trips of the list request, N = 1 and N = 50 | 3 (derived: the SQL was already one left-join query, only the mapper changed; the new test's trip assertion also passes on old code) | 3 (measured, `installRoundTripCounter`) |
| Extra requests the web needs for N rows | N x `GET /meals/assignments/:id` (derived from `ClientActivityPage.tsx`; per-request trips not re-measured) | 0 for the row once TWL-10b lands |
| Timings | not measured (in-memory SQLite, not representative of D1 from India) | not measured |

Drawer still fetches one assignment on open (full detail, `previousValue`, prescription); unchanged.
