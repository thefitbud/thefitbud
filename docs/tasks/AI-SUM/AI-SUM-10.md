---
id: AI-SUM-10
title: "Draft privacy and consent wording for Workers AI summaries (do not publish)"
batch: AI-SUM
depends_on: []
lane: docs
files_owned:
  - docs/tasks/AI-SUM/PRIVACY-DRAFT.md (new)
frames: []
model: sonnet
size: S
---
## Outcome
Firoz has a draft he can review (and send to a lawyer) that names Workers AI processing, what is sent, what is stripped, and what must change in the published privacy notice before the production flag turns on. Published legal files stay untouched.

## Context
- Decision **D-AISUM-11**.
- Published notice: `docs/legal/published/privacy.md`.
  - §4.4: "Nothing you enter is used to train artificial-intelligence or machine-learning models." Keep that; Workers AI glm-4.7-flash is documented as zero data retention, and FitBud still must not train on coaching data.
  - §5 lists features built but switched off. Summaries belong here until the flag is on.
  - §6.3 purposes today do not mention AI summaries.
  - §7.2 lists Cloudflare as application/database/media infrastructure, not Workers AI.
  - §8: some providers are outside India.
- DPDP: main Data Fiduciary obligations from **13 May 2027** (notice, safeguards, cross-border). This draft is not legal advice.
- Trainee consent is a tick box tied to the policy version (`privacy.md` §6.1).

## Gap list
Written against `main` at `0ddb7a9e`.
- No AI processing described in the published notice.
- No draft in this folder.

## Acceptance criteria
- [ ] `PRIVACY-DRAFT.md` quotes the current §4.4, §5, §6.3, §7.2 and §8 lines and proposes replacement paragraphs.
- [ ] The draft states: on-demand trainer summaries only; names/phones/emails stripped; no photos; no training; Cloudflare Workers AI; possible processing outside India; flag off until published.
- [ ] The draft lists the consent impact: existing users need notice before production enable; whether a fresh tick is required is a question for Firoz/lawyer, not a silent assumption.
- [ ] `docs/legal/published/**` is unchanged.
- [ ] No application code.

## Out of scope
- Publishing the notice, changing consent records, enabling the flag.

## Stop conditions
- The published privacy file has moved and the quoted lines no longer match: re-read and quote the new text.
- Everything else: decide and record.

## Merge
- Docs-only PR. banned-strings still runs.
