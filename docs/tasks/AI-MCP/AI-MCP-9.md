---
id: AI-MCP-9
title: "Consent wording: privacy notice, trainer terms, health disclaimer, Settings opt-in"
batch: AI-MCP
depends_on: [AI-MCP-3]
lane: web
files_owned:
  - docs/legal/published/privacy.md
  - docs/legal/published/trainer-terms.md
  - docs/legal/published/health.md
  - docs/legal/published/trainee-terms.md (only if trainee-facing notice must mention trainer-connected AI)
  - packages/core legal publish helpers only if a version bump is required for `assertLegalPublishable`
  - apps/trainer-web/src/pages/settings/McpSettingsPage.tsx (replace interim opt-in copy)
  - docs/qa/AI-MCP-9/**
frames: []
model: sonnet
size: S
---
## Outcome
The published legal documents and the Settings opt-in tell trainers and clients that a trainer may connect their own AI client to FitBud, that coaching and health information can then be processed by that AI provider, and that the trainer can revoke access. Production `trainer_mcp` stays off until Firoz publishes this copy.

## Context
- Decision **D-AIMCP-8**. Not legal advice; Firoz gets a lawyer review before production enable.
- Privacy: `docs/legal/published/privacy.md`. §4.2 health information. §6.1 consent. §7.2 processors today: Cloudflare, Google Firebase, Expo, APNs/FCM, ZeptoMail, Apple/Google stores. A trainer-chosen AI provider is **not** a FitBud processor in the same way: the trainer connects it. Say that clearly so §7.2 is not silently wrong.
- Trainer terms: `docs/legal/published/trainer-terms.md`. Health disclaimer: `docs/legal/published/health.md` (FitBud does not give health advice; the trainer remains responsible).
- Settings page from AI-MCP-3 still has interim copy.
- DPDP: privacy.md already states FitBud is Data Fiduciary; main DPDP duties from 13 May 2027; SPDI Rules 2011 until then.
- `packages/core` `assertLegalPublishable()` gates production deploy (`apps/api` `legal:check`). If document versions are tracked, bump them the way existing legal PRs do.

## Gap list
Written against `main` at `0ddb7a9e`; re-check after AI-MCP-3.
- Legal docs do not mention MCP or trainer-connected AI.
- Opt-in copy on Settings is interim.

## Copy requirements
- Trainer opt-in (checkbox, not pre-ticked): connecting an AI client lets that client read coaching information for the trainer's clients, including health information clients entered; the AI provider is chosen by the trainer; FitBud does not operate that model; the trainer can revoke tokens in Settings; the connection cannot publish plans or send WhatsApp.
- Privacy notice: new short subsection under sharing / processors. Clients: your trainer may use an AI assistant they connect; FitBud sends that assistant only what the trainer can already see; you can ask the trainer to disconnect it.
- Trainer terms: trainer is responsible for the AI client they connect and for reviewing anything they save back into FitBud (private notes, acknowledgements).
- Health disclaimer: AI output is not FitBud advice and not a diagnosis.
- Consent text version string stored by AI-MCP-2 must match the published opt-in version.

## Acceptance criteria
- [ ] The four documents (and trainee terms if needed) contain the points above, in the same plain style as the existing files.
- [ ] Settings opt-in uses the published wording and version string.
- [ ] `assertLegalPublishable` / `pnpm --filter @fitbud/api legal:check` still passes if those checks apply to the edited files.
- [ ] Capture of the Settings opt-in at 1440×900 in `docs/qa/AI-MCP-9/`.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Out of scope
Turning the flag on. Lawyer sign-off (Firoz). OAuth consent screen (AI-MCP-10).

## Deploy
Firoz publishes legal docs with the usual legal path, then staging trainer-web. Production flag stays off until he decides.

## Manual
Lawyer review before production. Not an agent task.
