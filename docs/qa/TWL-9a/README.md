# TWL-9a: template list structure summary

`GET /templates` items now carry optional `structureSummary { workoutDays, exercises, meals }` (D-TWLAT-7), derived on the server from the `content_json` the list query already selects.

## Query counts (test DB, `templates-structure-summary.test.ts`)

| | D1 queries per `GET /templates` |
|---|---|
| Before (list only, no summary) | N (list + usedBy lookup, fixed) |
| After | N (unchanged; asserted equal after adding 4 templates) |

Web before: one `GET /templates/:id` per visible row (up to 24) to build the row text. After: 0 once TWL-9b reads the field. Wall-clock timings were not measured (no local staging run).
