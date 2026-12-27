---
id: AI-MCP-V2-9
title: "MCP writes: batch acknowledge, resolve exceptions, review check-ins"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-4]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (resolve, bulk resolve, check-in review)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/writes.ts
  - apps/api/src/mcp/tools/attention.ts (only if list copy must change)
  - apps/api/src/mcp/server.ts (instructions)
  - apps/api/src/mcp tool tests
frames: []
model: sonnet
size: M
---
## Goal
`exceptions_reviews` draft can acknowledge up to 20 items in one call. `exceptions_reviews` write can resolve items the trainer asked to close, and can record a check-in review. Nothing auto-resolves.

## Verified live-main context / gaps
- v1 `acknowledge_exception` is one id. Resolve is not on the dispatch allow-list.
- `POST /exceptions/:exceptionId/resolve` requires status `acknowledged` (`canResolveException`).
- `POST /exceptions/bulk/resolve` accepts 1–50 compatible missed types and may resolve from open statuses. MCP cap is 20 (D-AIMCPV2-7). Undo routes stay closed.
- `POST /checkins/:checkinId/review` outcomes: `acknowledged`, `needs_follow_up`, `adjust_coaching`.

## Implementation spec
Decisions **D-AIMCPV2-10**, **D-AIMCPV2-12**, **D-AIMCPV2-18**, **D-AIMCPV2-19**.

- `acknowledge_exceptions`: 1–20 ids. Each id uses existing acknowledge REST. Return per-id status. Keep `acknowledge_exception` as a one-id alias.
- `resolve_exceptions`: `confirm: true` required. For a single non-bulk type, acknowledge if needed, then resolve. For compatible bulk types on one client, `POST /exceptions/bulk/resolve`. Mixed clients in one call → refuse. Return per-id resolved/skipped. No undo tool.
- `review_checkin`: `confirm: true`, outcome, optional notes. Does not share notes with the client.
- Update instructions: noting still leaves the item open; resolve happens only when this connection is granted write **and** the trainer confirmed.
- Product rule: no percentages, no auto-resolve of late logs.

## Acceptance criteria
- [ ] Draft grant can batch-acknowledge and cannot resolve.
- [ ] Write grant without confirm does not resolve.
- [ ] Single resolve of an `active` item acknowledges then resolves when confirmed.
- [ ] Bulk incompatible type is skipped, not changed.
- [ ] Check-in review writes the same row REST writes.
- [ ] Ended client refused. Other trainer's exception → not found.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Batch ack. Confirm gate. Ack-then-resolve. Bulk skip. Review. Undo path not allow-listed.

## Out of scope
Sharing notes. Intervention-note tool (removed, D-AIMCP-36).
