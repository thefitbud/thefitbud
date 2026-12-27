---
id: AI-MCP-V2-3
title: "Settings: presets and per-area MCP access"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-2]
lane: web
files_owned:
  - apps/trainer-web/src/pages/settings/McpSettingsPage.tsx
  - apps/trainer-web/src/pages/settings/McpSettingsPage.test.tsx
  - apps/trainer-web/src/pages/settings/McpSettingsPage.css
  - packages/api-client (only if V2-2 left a client gap)
  - docs/qa/AI-MCP-V2-3/**
frames: []
model: sonnet
size: M
---
## Goal
Settings → AI connections lets the trainer pick a preset or set each area's access when creating a connection, and edit grants on a live connection. There is no single Read / Read-and-notes radio as the only control.

## Verified live-main context / gaps
- Page: `apps/trainer-web/src/pages/settings/McpSettingsPage.tsx`. Two radios: Read, Read and notes.
- Route `/settings/ai`. Trainer web stays light only. Touch targets ≥ 44 pt. Errors through `userFacingMessage`. Dates like "Wed 21 Oct".
- Gap: one access choice for every situation. No per-area controls. No edit of grants.

## Implementation spec
Decisions **D-AIMCPV2-2**, **D-AIMCPV2-5**, **D-AIMCPV2-8**, **D-AIMCPV2-22**, **D-AIMCPV2-25**, **D-AIMCPV2-26**, **D-AIMCPV2-28**.

- Create form: name, preset chips (Look only, Look and notes, Coaching drafts, Full coaching, Custom), then seven area rows. Each row shows only the levels that area uses.
- Default preset: Look only. Full coaching leaves Client messages **off**.
- Client messages `write` shows a callout: client questions can try to steer the AI; allowing send lets a steered model reach the client. The trainer must tick that they understand before Create enables.
- Plan publish, onboarding write (invite email + activate coaching), and messaging send each show a one-line risk note when set to write. Look only, Look and notes, and Coaching drafts leave onboarding write off.
- Connection list: name, prefix, short grant summary (for example "Look and notes"), created, last used, Edit access, Revoke.
- Edit access opens the same area controls and PATCHes. Raising a client-facing write asks for confirm.
- Keyboard reachable. No layout break at 1440×900 or 390 px. Capture `docs/qa/AI-MCP-V2-3/`.
- Interim copy is fine; V2-12 replaces consent text.

## Acceptance criteria
- [ ] Trainer can create Look only, Custom with libraries write and plans draft, and Full coaching with messaging still off.
- [ ] Messaging write cannot be saved until the callout is acknowledged.
- [ ] Edit access updates the list without showing the secret again.
- [ ] Legacy connections still render from the mapped capabilities.
- [ ] Banned-strings: no raw error text. Keyboard path works.
- [ ] Page tests pass. `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Preset fills the map. Custom save payload. Messaging confirm. PATCH edit. Legacy token label.

## Out of scope
Legal consent rewrite (V2-12). MCP tools.
