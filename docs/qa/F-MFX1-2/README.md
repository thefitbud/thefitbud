# F-MFX1-2 · Resolve several on mobile

The trainer's review sheet and exception screen can resolve several of one client's items at once, as trainer web does (`BulkPanel`, D11). Same endpoints (`POST /exceptions/bulk/resolve`, `/undo`), contracts and api-client methods; no API change.

## Decisions (26 Dec 2026)

There is no mobile frame for this flow. It follows the web's behaviour and copy (`DS2-bulk-*-web.png`) and the mobile resolve sheet (TM-04d). Each can be changed later.

| # | Decision | Why |
|---|---|---|
| 1 | Entry is "Resolve several (n)…" under Resolve… (a text action without the count until decision 8); shown only with two or more open items that go together, never for ended clients. | Web's rule; single Resolve stays the main action. |
| 2 | One sheet with three steps: pick, outcome and note, result. Closing the middle step goes back to the selection. | Web's panel plus dialog does not fit a phone. |
| 3 | The "can't log these days late" line shows for any number of items, not only above three. | Mobile's single Resolve always shows its lock line. |
| 4 | "Talked to {first}" is preselected, as on the web. The bulk API needs an outcome. | Parity. |
| 5 | Web's "Noted, keep open still applies to {first} as a whole" is left out. | On the mobile sheet, Noted is per item. |
| 6 | The items are fixed when the outcome step opens; a retry sends the same items on the same key. | A lost answer replays instead of resolving something else. |
| 7 | Resolving and Undo need a connection, as single Resolve does. | Undo lasts 5 seconds on the server, so it can't be queued. |

### For a long list (26 Dec 2026, second pass)

With ten or more open items the days were out of order, the entry was easy to miss, and the confirm list was cut off. No API change.

| # | Decision | Why |
|---|---|---|
| 8 | The entry is an outline button with the count: "Resolve several (10)…". | It says how much can go at once; Resolve… stays the primary action. |
| 9 | Items are grouped by day, oldest first, in the order the day was planned; a skipped meal or workout has no planned time on its item, so it goes last in its day. "Select day" shows when there is more than one day and the day has more than one item. | "All of Friday" is one tap. |
| 10 | Meal changes sit in their own group, "Resolve one at a time". | It replaces the line above the button and "resolve on its own" in each row. |
| 11 | The confirm step, and a result where everything was resolved, show one line per day. | Ten identical rows say nothing more. |
| 12 | A meal the client skipped reads "Breakfast skipped", not "Breakfast not logged". | They did log it, as a skip. |
| 13 | A partial result keeps a row per item, with the ones that were left first. | They are the part to read. |

## Captures

Expo web on the local demo seed, by `capture.mjs` (retaken after the second pass): copy, structure, states and values, not native layout. No device run.

| Step | Files |
|---|---|
| Entry | `1-entry-*` |
| Pick | `2-select-one-*`, `3-select-all-*` |
| Outcome and note | `4-confirm-*` |
| Result with Undo, after Undo | `5-result-undo-*`, `6-after-undo-*` |
| One item resolved elsewhere, then after 5 seconds | `7-result-partial-*`, `8-result-after-5s-*` |
| The next open item | `9-next-open-item-*` |
| Exception screen | `10-exception-screen-*`, `11-exception-select-*` |
