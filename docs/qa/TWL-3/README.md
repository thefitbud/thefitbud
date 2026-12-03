# TWL-3: subscriptions attention in one D1 statement

`GET /subscriptions/attention` (whole request, local run on the demo seed plus N added relationships, `apps/api/src/routes/twl-batched-reads.test.ts`):

| Added relationships | Before | After |
|---|---|---|
| 1 | 23 | 2 |
| 10 | 32 | 2 |
| 40 | 62 | 2 |

After: one join of the trainer's non-ended relationships, their latest subscription version (highest version number, unique per relationship) and the trainer's timezone. Output equals the old per-relationship loop (latest version wins, ended and subscription-less relationships skipped, same sort). The count is the whole request (including auth), measured by the D1 query counter.
