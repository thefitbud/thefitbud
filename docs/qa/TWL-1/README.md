# TWL-1 QA

Scope: per-section loading on Home (D-TWLAT-1). The polling backoff (D-TWLAT-6) is not part of this PR.

## What changed

- Home's first paint waits only for the attention request. Check-ins, asks, renewals, getting started, re-engagement and activity each show their own skeleton card until their own request returns.
- A failed section shows its own inline "Couldn't load ..." line with Try again. Attention load failures no longer replace the page.
- All clear is shown only after attention, asks, check-ins, renewals and re-engagement have all settled.

## Request counts

No change: Home still makes the same 8 loader requests per load and per 45 s poll. Only when each result paints changes.

## Evidence

Unit and component tests (mocked 6 s re-engagement: attention renders at once). Mutation check: restoring the all-sections gate fails 2 of the new tests.
No browser capture or network log was taken in this session (no seeded local stack run); a visual check on staging is still open.
