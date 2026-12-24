---
id: AI-MCP-6
title: "MCP read tools: clients, activity feed, week, history, responsiveness"
batch: AI-MCP
depends_on: [AI-MCP-4]
lane: api
files_owned:
  - apps/api/src/mcp/tools/activity.ts (new) and tests
  - apps/api/src/mcp/server.ts (register the tools only)
frames: []
model: sonnet
size: M
---
## Outcome
A trainer's AI can list their clients and read one client's week, activity, history and responsiveness, plus the trainer-wide activity feed. Contact fields stay out of the payload.

## Context
- Decisions **D-AIMCP-7**, **D-AIMCP-10**, **D-AIMCP-12**.
- `GET /clients` (`apps/api/src/routes/clients.ts`): trainer directory. Strip email, mobile, WhatsApp.
- `GET /activity/feed` (`apps/api/src/routes/activity-feed.ts`): optional `rid`, `changes=1`, cursor, limit max 50.
- `GET /workspaces/relationships/:relationshipId` (`apps/api/src/routes/workspaces.ts`): trainer workspace composition.
- `GET /workspaces/relationships/:relationshipId/week` and `.../activity`.
- `GET /history/relationships/:relationshipId` (`apps/api/src/routes/history.ts`).
- `GET /notifications/relationships/:relationshipId/responsiveness` (`apps/api/src/routes/notifications.ts`).
- Client display name: relationship `client_display_name` or trainee profile name (`resolveClientDisplayName` in `apps/api/src/domain/client-identity.ts`). First name in prose.

## Tools
| Tool | REST source |
|---|---|
| `list_clients` | `GET /clients` |
| `get_client_workspace` | `GET /workspaces/relationships/:id` |
| `get_client_week` | `GET /workspaces/relationships/:id/week` |
| `list_client_activity` | `GET /workspaces/relationships/:id/activity` |
| `list_activity_feed` | `GET /activity/feed` |
| `list_client_history` | `GET /history/relationships/:id` |
| `get_client_responsiveness` | `GET /notifications/relationships/:id/responsiveness` |

These payloads are the client-activity summary input. The trainer's AI writes the summary. FitBud does not.

## Acceptance criteria
- [ ] Directory and feeds match REST for the demo trainer, with contact fields removed.
- [ ] `relationshipId` / `rid` for another trainer → "Client not found."
- [ ] Pagination uses the same opaque cursors as REST where the REST route pages.
- [ ] No N+1 beyond what the REST handler already does. Prefer calling the same domain/query helpers.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Ownership. PII strip on `list_clients`. Feed `rid` filter. One history page.

## Out of scope
Needs You (AI-MCP-5), check-ins and plans (AI-MCP-7), writes (AI-MCP-8).

## Deploy
Staging API deploy.
