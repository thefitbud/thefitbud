---
id: AI-MCP-3
title: "Trainer web Settings: MCP opt-in, token list, connect instructions"
batch: AI-MCP
depends_on: [AI-MCP-2]
lane: web
files_owned:
  - apps/trainer-web/src/pages/settings/McpSettingsPage.tsx (new) and its test
  - apps/trainer-web/src/pages/settings/SettingsLayout.tsx (nav item only)
  - apps/trainer-web/src/App.tsx (route under `/settings` only)
  - apps/trainer-web/src/layout/AppShell.tsx (settings title map only, if that map lists settings paths)
  - docs/qa/AI-MCP-3/**
frames: []
model: sonnet
size: M
---
## Outcome
A trainer opens Settings → AI connections, reads what connecting an AI client does, opts in, creates a named token, copies it once, and can revoke it. The page shows the MCP URL for this environment. No raw API error text.

## Context
- Decisions **D-AIMCP-2**, **D-AIMCP-7**, **D-AIMCP-8**. API: AI-MCP-2.
- Settings shell: `apps/trainer-web/src/pages/settings/SettingsLayout.tsx`. Routes: `apps/trainer-web/src/App.tsx` (`/settings/privacy` and siblings). Privacy page today is account deletion only (`PrivacyDataPage.tsx`); do not overload it.
- Trainer web stays light only (`AGENTS.md`). Dates like "Wed 21 Oct". Touch targets at least 44 pt. Errors through `userFacingMessage` from `@fitbud/api-client`.
- Staging API host is `api-staging.thefitbud.com`; production `api.thefitbud.com` (`apps/api/wrangler.toml`). Local API `http://localhost:8787`. MCP path `/mcp`.

## Gap list
Written against `main` at `0ddb7a9e`; re-check after AI-MCP-2.
- No Settings entry for MCP. Trainers have nowhere to mint a token.

## UI
- Nav label: **AI connections**. Path: `/settings/ai`.
- If `trainer_mcp` is off (API 404): one sentence that AI connections are not available yet. No mint form.
- Before opt-in: short copy (final legal wording lands in AI-MCP-9; this task uses the interim copy below and AI-MCP-9 replaces it). Interim copy must say: FitBud will let the AI client you connect read your clients' coaching information, including health information they entered; the AI provider is the one you choose, not FitBud; you can revoke access here; FitBud does not send WhatsApp or publish plans from that connection.
- After opt-in: token name, scope Read or Read and notes, Create token. Secret shown once with Copy. List: name, prefix, scope, created date, last used, Revoke.
- Connect instructions: URL `https://<api-host>/mcp`, header `Authorization: Bearer <token>`. No screenshots of real tokens.

## Acceptance criteria
- [ ] Route and nav exist. Keyboard reachable. No layout break at 1440×900.
- [ ] Opt-in is a separate checkbox, not pre-ticked. Create stays disabled until opt-in succeeds.
- [ ] After create, leaving the page hides the secret; list shows prefix only.
- [ ] Revoke asks for confirmation and then the token disappears from the live list.
- [ ] Failures show `userFacingMessage` copy, never `err.message` or a status code.
- [ ] Flag-off state is the unavailable sentence, not a crash.
- [ ] Captures in `docs/qa/AI-MCP-3/` at 1440×900: unavailable, opt-in, token list, secret-once.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Trainer-web e2e only if this task adds a spec; otherwise unit tests plus the visual captures.

## Tests to add
- Opt-in required before mint. Secret not in the list. Revoke. Flag-off.

## Visual check
Web 1440×900. No locked v3 frame exists for this new Settings page; match existing Settings layout (`SettingsLayout`, `settings.css`). Do not invent a new visual language.

## Out of scope
Legal document publish (AI-MCP-9), `/mcp` tools, mobile.

## Deploy
Staging trainer-web deploy after AI-MCP-2 is on staging. Flag stays off until Firoz enables it.
