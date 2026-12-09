# TWL-5 QA: Check-ins Reviewed tab request count

No layout or copy change. Counts below come from the page code and the page test (mocked client calls), not from a browser network log; no demo-seed capture was taken.

| Screen | Before | After |
|---|---|---|
| Check-ins > Reviewed | 2 + up to 20 (`listClients`, unsegmented inbox, then `listCheckins` per active client, first 20) | 2 (`listClients`, one `listTrainerCheckinInbox({ segment: "reviewed", limit: 50 })`); more only if a full page is still inside the 14-day window |
| Other Check-ins tabs | 2 | 2 (unchanged) |

Same rows: reviewed check-ins from the last 14 days, ended clients hidden, newest review first (the API's reviewed order). The Reviewed tab no longer makes the unsegmented inbox read, since it only ever showed reviewed rows.
