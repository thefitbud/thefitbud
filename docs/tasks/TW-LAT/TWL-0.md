---
id: TWL-0
title: "Staging API runs next to its D1 primary: placement region aws:ap-southeast-1"
batch: TW-LAT
audit_gaps: "10"
depends_on: []
lane: config
files_owned:
  - apps/api/wrangler.toml (`[env.staging.placement]` only)
  - docs/tasks/TW-LAT/DECISIONS.md (record the region chosen, under D-TWLAT-13)
frames: []
model: haiku (sonnet reviewer)
size: S
---
## Status
**Ready.** FitBud Tech's read-only check came back on 1 Dec 2026 (see "Result"). Firoz may instead ask FitBud Tech to make this one-line change directly. If so, mark the row `done (FitBud Tech)`.

## Outcome
On staging, every D1 round trip costs single-digit to low tens of ms again, instead of ~100 ms. Every screen on web and mobile speeds up with no app change.

## Why this may be the biggest cheap win
- AUDIT.md gap 10: the same API served the same trainer at 25–45 ms (25 and 27 Nov), and at 330–900 ms for simple reads in the last 48 h. Screens make several D1 trips, so ~100 ms each adds up on every screen.
- `apps/api/wrangler.toml` uses `mode = "smart"`. Cloudflare's changelog (13 Feb 2025) says Smart Placement **no longer runs Workers next to the D1 databases they're bound to**. An explicit placement hint (`[placement] region = "<provider>:<region>"`, Jan 2026) does pin the Worker near a known single back end.

## Result (filled in by FitBud UI from FitBud Tech's report)
- cf-placement from India: **`remote-MRS`**. Smart Placement runs the staging Worker in Marseille.
- Staging D1 primary location: **Singapore (APAC)**.
- Chosen region: **`aws:ap-southeast-1`** (Singapore).

## Acceptance criteria
- [ ] `[env.staging.placement]` becomes `region = "aws:ap-southeast-1"` (replacing `mode = "smart"`; the two are mutually exclusive). Production and top-level `[placement]` are unchanged.
- [ ] The comment above the block says why, with a date.
- [ ] D-TWLAT-13 records the region and the measured before numbers.
- [ ] `pnpm --filter @fitbud/api typecheck` passes. Run `wrangler deploy --dry-run --env staging` locally only if it needs no credentials.
- [ ] After merge, FitBud Tech deploys staging and re-measures. Production follows only if staging improves, as a separate decision.

## Do not
- Turn on D1 read replication (stale reads; Firoz's decision). Touch production. Run any remote command.
