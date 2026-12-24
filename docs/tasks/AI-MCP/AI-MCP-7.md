---
id: AI-MCP-7
title: "MCP read tools: check-ins, progress, active plans, onboarding summary"
batch: AI-MCP
depends_on: [AI-MCP-4]
lane: api
files_owned:
  - apps/api/src/mcp/tools/coaching-context.ts (new) and tests
  - apps/api/src/mcp/pii.ts (new, shared minimiser) 
  - apps/api/src/mcp/server.ts (register the tools only)
  - apps/api/src/mcp/tools/attention.ts and activity.ts (only if they should import the shared minimiser; no behaviour change beyond using it)
frames: []
model: sonnet
size: M
---
## Outcome
A trainer's AI can read check-ins, progress, the active workout and diet plan, and a minimised onboarding summary for an owned client. Health fields appear only on the tools that need them. Photos and contact fields never appear. Plans are read-only.

## Context
- Decisions **D-AIMCP-5**, **D-AIMCP-7**, **D-AIMCP-10**.
- Check-ins: `GET /checkins/inbox`, `GET /checkins/relationships/:relationshipId`, `GET /checkins/:checkinId`, `GET /checkins/:checkinId/review-context` (`apps/api/src/routes/checkins.ts`). Review context already bundles adherence counts, active exceptions, measurements, previous notes, current plan (`checkinReviewContextSchema` in `packages/contracts/src/checkin.ts`).
- Notes list: `GET /checkins/relationships/:relationshipId/notes`. Private notes are trainer-only on REST; MCP is trainer-only, so private notes may be returned. Do not add a share tool.
- Progress: `GET /progress/relationships/:relationshipId`, `GET /progress/relationships/:relationshipId/metrics` (`apps/api/src/routes/progress.ts`). Metrics keys include weight and measurements.
- Plans: `GET /plans/relationships/:relationshipId/effective` and list `GET /plans/relationships/:relationshipId` (`apps/api/src/routes/plans.ts`). Read only. No create, publish (`POST /plans/:planId/versions/:versionId/publish`) or delete.
- Onboarding: `GET /onboarding/relationships/:relationshipId` (`apps/api/src/routes/onboarding.ts`). Answers live in `onboarding_form_responses.answers_json`. Forms are trainer-customisable, so return labelled Q&A, not invented canonical fields.
- Photos: check-in and progress media stay out of MCP (no signed URLs, no R2 keys).
- Age: if date of birth is present on `trainee_profiles`, return an age band (for example `30-39`), never the date.

## Tools
| Tool | REST source | Health data |
|---|---|---|
| `list_checkin_inbox` | `GET /checkins/inbox` | no |
| `list_client_checkins` | `GET /checkins/relationships/:id` | no |
| `get_checkin_review_context` | `GET /checkins/:checkinId/review-context` | yes, owned client only |
| `get_client_progress` | progress summary + metrics | yes (measurements) |
| `get_active_plans` | effective plan (workout + diet content already on the plan) | no, unless the plan notes contain trainer text |
| `get_onboarding_summary` | onboarding relationship read | yes (injuries, conditions, medications, as labelled answers) |
| `list_client_notes` | notes list | notes may mention health; still trainer-owned |

`get_onboarding_summary` drops answers whose labels are email, phone, WhatsApp, or address. It keeps goal, injuries, conditions, medications, equipment, days, diet, as the form labelled them.

## Acceptance criteria
- [ ] Active plan tool never writes. A publish/create/delete tool is not registered.
- [ ] Review-context and onboarding for another trainer's client → "Client not found."
- [ ] Photos, signed URLs, email, phone, WhatsApp, date of birth absent from every tool in this task.
- [ ] Onboarding returns the pinned form version's labels and answers, not a later form version.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Plan tools are read-only (registry snapshot). PII/photo strip. Ownership. Pinned onboarding version.

## Out of scope
Plan generation (struck off). Writes (AI-MCP-8). Legal copy (AI-MCP-9).

## Deploy
Staging API deploy.
