# TWL-10b: Activity meal rows use the embedded data

No layout or copy change; no new capture needed (the loading state is unchanged: rows render from the list response).

## Request counts, Activity with the Meals filter (N = meal rows loaded, 24 to 29 on the demo seed)

Counts are **derived from the code**, not measured in a browser network log. The unit test "zero per-row meal fetches" measures the after state by asserting `getMealAssignment` is never called while rows render; mutation-checked (restoring the per-row fetch makes it fail).

| Step | Before | After |
|---|---|---|
| Open Activity, Meals (meal rows only) | 1 list + N `GET /meals/assignments/:id` | 1 list |
| Load more (M new rows, N + M loaded) | 1 list + (N + M) assignment fetches (whole merged list refetched) | 1 list |
| Open a meal panel | 1 assignment fetch (drawer) | 1 assignment fetch (drawer, unchanged) |
| Older server without the embedded fields | N fetches | one fetch per id, once; Load more fetches only new ids |

Other requests on the page (notifications, activity feed, workspace) are unchanged.

## Notes
- Rows build their detail from `item.compliance`, `item.plannedEnergyKcal`, `item.state` and `item.title`; the `?entry=` link and unread dot match `item.compliance.id`.
- A row with no compliance shows the state-based text ("Awaiting log" / "Not logged yet") as before, never a false zero.
- e2e `w13-8-activity.spec.ts` run locally once on spare ports: 4 passed.
