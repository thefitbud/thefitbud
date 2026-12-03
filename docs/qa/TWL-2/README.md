# TWL-2: re-engagement candidates in a constant number of D1 statements

`GET /notifications/reengagement-candidates` (whole request, local run on the demo seed plus N added clients, `apps/api/src/routes/twl-batched-reads.test.ts`):

| Added clients | Before | After |
|---|---|---|
| 1 | 31 | 3 |
| 10 | 49 | 3 |
| 40 | 109 | 3 |

After: relationships (1) plus one statement joining profile name, sign-in mobile, a 48 h "any log" flag and a 48 h reminder count. Output equals the old per-client loop on the seed plus 30 added clients (ended, 2/3/4 reminders, trainer-set phone). Timings are not meaningful on the in-memory test DB; the saving is D1 round trips (about 6 s p50 from India at ~100 trips).
