---
id: AI-MCP-V2-8
title: "MCP writes: publish or assign a client plan"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-7]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (preview, publish, assign, consistency, consistency-acknowledgement)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/plans.ts
  - apps/api/src/mcp tool tests
frames: []
model: sonnet
size: M
---
## Goal
With `plans` write, the AI can preview a draft and, after the trainer confirms, publish, schedule, or assign it. Draft-only tokens still cannot.

## Verified live-main context / gaps
- `POST /plans/:planId/versions/:versionId/preview`
- `POST /plans/:planId/versions/:versionId/publish` — Idempotency-Key, `publishPlanRequestSchema`
- `POST /plans/:planId/versions/:versionId/assign` — publishes when needed, window ≤ 35 days
- `GET .../consistency` and `POST .../consistency-acknowledgement`
- DELETE version stays out.

## Implementation spec
Decisions **D-AIMCPV2-6**, **D-AIMCPV2-9**, **D-AIMCPV2-19**.

- `publish_client_plan`: preview first. If consistency issues exist, return them and do not publish. Trainer may pass `acknowledgeConsistency: true` on a later call.
- `confirm` must be true. Missing confirm → static sentence, no write.
- `mode`: `immediate` \| `scheduled` \| `assign`. Scheduled needs `effectiveFrom`. Assign uses REST assign.
- Return status, version number, effective day in civil form, assignment counts if assign. No full plan echo.
- `plans: draft` token does not list this tool. Writes flag required.
- Ended client refused. Idempotency derived as D-AIMCP-19, including version id and `expectedRecordVersion`.

## Acceptance criteria
- [ ] Without `confirm: true`, nothing is published.
- [ ] Draft grant cannot publish.
- [ ] Immediate publish makes the version effective (or scheduled) the same way REST does.
- [ ] Consistency failure does not publish.
- [ ] Retry does not create a second version.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Confirm gate. Grant gate. Happy publish. Consistency block. Idempotent retry. Ended client.

## Out of scope
Legal copy (V2-12). Turning `trainer_mcp_writes` on.
