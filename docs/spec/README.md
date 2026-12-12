# docs/spec: shared product rules and foundations

**Cleanup (12 Dec 2026):** the per-screen files (`trainer-web/TW-*`, `mobile/TM-*` and `TR-*`), `BATCHES.md`, the verbatim guide extracts (`06`, `07`, `08`, `10`) and `evidence/` were removed. They came from the retired UI/UX Implementation Guide v1.2 and were superseded by the locked frames in [`docs/design/`](../design/README.md) and the task specs in [`docs/specs/`](../specs/README.md). Git history has them. Screen IDs such as `TW-04` or `TR-11` that still appear in specs and decisions refer to those files.

What stays, and who reads it:

| File | What |
|---|---|
| `01-product-rules.md` | Product rules, banned strings and patterns, formatting rules (AGENTS.md "Content rules"). |
| `banned-strings.json` | Machine-readable banned patterns. Read by the trainer-web `banned-strings` e2e, mobile copy tests and the QA diff. Never edit it without a task. |
| `credits-and-licences.md` | Credits for CC BY-SA exercise drawings and wger text, shown in the apps. |
| `00-foundations.md` | Principles, tokens, type, components, formatting and copy rules. Where it disagrees with the v3 design docs, `docs/design/v3/` wins. |
| `02-navigation.md`, `03-api-changes.md`, `04-flows.md`, `05-notifications.md` | Information architecture, API change history, end-to-end flows and notification copy from the guide. Reference only; the code and `docs/specs/` win. |
| `09-demo-data.md` | Demo accounts and seed IDs (the demo seed in `apps/api/src/seed/demo` cites it). |

Screenshots for a task go in `docs/qa/<ID>/` while its PR is open (see [`docs/qa/README.md`](../qa/README.md)).
