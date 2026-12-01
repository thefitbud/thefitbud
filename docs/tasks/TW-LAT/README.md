# TW-LAT · trainer web latency (from FitBud Tech's audit, 29 Nov 2026)

> **Order and parallelism (1 Dec 2026, Claude Pro):** [docs/tasks/PRIORITY.md](../PRIORITY.md) wins over the waves and "can run in parallel" notes below. One task per session; split tasks follow the "Split for Claude Pro" table in their file.
>
> **Gap 10 (1 Dec 2026):** now has a staging-only config task, [TWL-0](TWL-0.md) (D-TWLAT-13). FitBud Tech found `remote-MRS` (Worker in Marseille, D1 in Singapore), so TWL-0 pins staging to `aws:ap-southeast-1`. The larger TW-LAT tasks wait for a re-measure after it lands (PRIORITY.md gate).

**Status:** Draft, written 30 Nov 2026 (IST) by the planning agent against `main` at `8eb7de22`, from FitBud Tech's read-only audit of staging at `2268c774` ([AUDIT.md](AUDIT.md), copied without local paths or log dumps).
**Goal:** trainer web screens open in one or two rounds instead of waiting on the slowest call, with no N+1 fetches in the browser or on the server.
**Decisions:** [DECISIONS.md](DECISIONS.md) (`D-TWLAT-n`). **Open question (gap 10):** [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md). **Coordinator prompt:** [RUN-TW-LAT-prompt.md](RUN-TW-LAT-prompt.md).

## Headline (verified against the audit)

- The web app has none of mobile Z14-3's client fixes: **no client-side cache**, every route remounts and refetches, and the shell **refetches badges on every navigation** (`/exceptions/attention` ~0.9 s and `/checkins/inbox` ~0.6 s each time).
- **Home waits for the slowest of 8 sections.** `GET /notifications/reengagement-candidates` takes 6.1–6.7 s (2 sequential queries per active client) and `GET /subscriptions/attention` ~3.3 s (one query per relationship). In Firoz's 29 Nov sessions Home fired 13 HTTP requests plus **21–34 WebSocket handshakes** (one per client, opened serially).
- **Templates hub fired 72–105 requests per visit** (96 of them `GET /templates/:id`); `GET /templates/:id` is the #1 web route (706 calls in 7 days).
- Several browser N+1s (Activity meals, Check-ins Reviewed tab, review panel, plan thumbnails, directory scans) and server N+1s (check-in review-context 2.8–3.2 s, attention evaluating inline after 15 min idle ~5.5 s).
- Cross-cutting (gap 10, Firoz to decide): each D1 trip costs ~100 ms in recent Indian sessions vs 25–45 ms on 25 and 27 Nov.

## Ranked gaps (condensed from AUDIT.md §3) and their tasks

| Gap | Impact | What | Task(s) |
|---|---|---|---|
| 1 | H | Home paint gated by slowest section; re-engagement and subscriptions attention N+1 on the server | TWL-1 (web), TWL-2, TWL-3 (API) |
| 2 | H | No client cache or snapshot; every mount refetches | TWL-11 |
| 3 | H | Shell badges refetched per route change; duplicate inbox / attention / clients | TWL-7 |
| 4 | H (Home) | One WebSocket per client, opened serially | TWL-13a (API), TWL-13b (web), TWL-M1 (mobile, follow-up) |
| 5 | H | Templates hub N+1 (37–97 `GET /templates/:id`) | TWL-9a (API), TWL-9b (web) |
| 6 | M/H | Client page: 3 serial rounds, duplicate inbox | TWL-8 |
| 7 | M/H | Review panel serial loads, no cache or prefetch | TWL-12 |
| 8 | M/H | Check-in review-context ~12 sequential reads + inline evaluation | TWL-6 |
| 9 | M | Attention evaluates inline after 15 min idle | TWL-4 |
| 10 | H, cross-cutting | ~100 ms per D1 trip from India (placement / replicas) | **none: Firoz to decide** (OPEN-QUESTIONS.md) |
| 11 | M | Activity meals N+1 (24–29 per load) | TWL-10a (API), TWL-10b (web) |
| 12 | M | Check-ins Reviewed tab N+1 | TWL-5 |
| 13 | M | Client directory full scans (up to 40 pages) | TWL-14 |
| 14 | M | Plan page 4 `listPlans` calls; per-exercise thumbnail lookups | TWL-15 |
| 15 | M cold / L | One 1.45 MB JS chunk, no route splitting | TWL-16 |
| 16 | L/M | Exercise drawings ~600 ms each, no edge cache | TWL-17 |
| 17 | L/M | Home polls all 8 sections every 45 s | folded into TWL-1 (same file) |
| 18 | — | Render: nothing significant | none |

The audit ranks 18 items, not 9: gaps 11–17 are actionable too, so each has a task in a later wave. Gap 18 needs nothing.

## Tasks, waves and models

Order by impact: Home paint and server N+1 first, then shell and client page, then Templates / Activity, then the cache, realtime and the rest.

| Task | Title | Audit gap | Size | Model | Wave | Depends on |
|---|---|---|---|---|---|---|
| [TWL-1](TWL-1.md) | Home paints each section as it lands; polling backs off when realtime is connected | 1 (web part), 17 | M | sonnet | 1 | — |
| [TWL-2](TWL-2.md) | API: re-engagement candidates in 1–2 D1 trips instead of 2 per active client | 1 (API part) | M | sonnet | 1 | — |
| [TWL-3](TWL-3.md) | API: subscriptions attention in 1–2 D1 trips instead of one per relationship | 1 (API part) | S | sonnet | 1 | — |
| [TWL-4](TWL-4.md) | API: `/exceptions/attention` never evaluates exceptions inside the read | 9 | M | opus | 1 | — |
| [TWL-5](TWL-5.md) | Check-ins › Reviewed tab: one inbox call with `segment=reviewed` instead of one call per client | 12 | S | sonnet | 1 | — |
| [TWL-6](TWL-6.md) | API: check-in review-context in a few batched trips, evaluation off the read path | 8 | M | sonnet | 2 | TWL-4 |
| [TWL-7](TWL-7.md) | Shell badges from one shared store, not refetched on every route change; no duplicate inbox / attention / clients calls | 3 | M | sonnet | 2 | TWL-1, #640 |
| [TWL-8](TWL-8.md) | Client page loads in one parallel round; the layout's duplicate inbox call goes | 6 | M | sonnet | 3 | TWL-7, TWF2-3 |
| [TWL-9a](TWL-9a.md) | API: template list items carry a structure summary | 5 (API part) | S | sonnet | 2 | — |
| [TWL-9b](TWL-9b.md) | Templates hub: rows from the list summary; clients load only when "Use template" opens | 5 (web part) | S | sonnet | 3 | TWL-9a |
| [TWL-10a](TWL-10a.md) | API: activity items carry meal name and compliance | 11 (API part) | S | sonnet | 2 | — |
| [TWL-10b](TWL-10b.md) | Client Activity: meal rows use the embedded data; Load more fetches only new rows | 11 (web part) | S | sonnet | 3 | TWL-10a, #640 |
| [TWL-11](TWL-11.md) | Trainer web cache: stale-while-revalidate store with in-flight dedupe and a session snapshot | 2 | M | sonnet | 4 | TWL-7, TWL-8 |
| [TWL-12](TWL-12.md) | Review panel: parallel loads, item cache, next-item prefetch, header from cache | 7 | M | sonnet | 5 | TWL-11, TWF2-1 |
| [TWL-13a](TWL-13a.md) | API: one trainer-scoped realtime socket fanning out all of the trainer's relationship hints | 4 (API part) | M | opus | 4 | — |
| [TWL-13b](TWL-13b.md) | Trainer web: one realtime socket with coalesced hints | 4 (web part) | S | sonnet | 5 | TWL-13a, TWL-11 |
| [TWL-14](TWL-14.md) | Client directory: goal facets in `/clients`; pickers load the directory lazily | 13 | M | sonnet | 5 | TWL-9b, TWL-11, TWF2-4 |
| [TWL-15](TWL-15.md) | Client Plan: one `listPlans` for draft + scheduled; plan exercises carry thumbnails | 14 | M | sonnet | 4 | TWF2-4 |
| [TWL-16](TWL-16.md) | Route-level code splitting; lazy qrcode and legal text | 15 | S | sonnet | 4 | — |
| [TWL-17](TWL-17.md) | API: exercise drawings skip the D1 lookup and are edge-cached | 16 | S | sonnet | 4 | — || [TWL-M1](TWL-M1.md) | Mobile trainer app: one realtime socket (follow-up; needs an EAS build) | 4 (mobile) | S | sonnet | follow-up | TWL-13a |

**Opus** only for TWL-4 (moves when exceptions are evaluated; correctness of derived missed/overdue states and idempotency) and TWL-13a (Durable Object fan-out and socket authorization). Reasons are in each spec. Everything else is Sonnet.

## File overlaps (why the waves are what they are)

| File | Tasks, in order |
|---|---|
| `apps/trainer-web/src/pages/home/useHomeSections.ts` | TWL-1 → TWL-7 → TWL-11 → TWL-13b |
| `apps/trainer-web/src/pages/HomePage.tsx` | TWL-1 → TWL-7 |
| `apps/trainer-web/src/layout/AppShell.tsx` | #640 (TWF-1) → TWL-7 |
| `apps/trainer-web/src/pages/ClientWorkspaceLayout.tsx` | TWL-8 → TWL-11 → TWL-13b |
| `apps/trainer-web/src/pages/ClientOverviewPage.tsx`, `components/workspace/ResponsivenessPanel.tsx` | TWF2-2 → TWF2-3 → TWL-8 |
| `apps/trainer-web/src/pages/ClientsPage.tsx` | #640 → TWF2-4 → TWL-11 → TWL-14 |
| `apps/trainer-web/src/pages/ClientActivityPage.tsx` | #640 → TWL-10b |
| `apps/trainer-web/src/pages/ClientPlanPage.tsx` | #640 → TWF2-4 → TWL-15 |
| `apps/trainer-web/src/components/ExceptionDrawer.tsx` / side panel | TWF2-1 (BulkPanel) → TWL-12 |
| `apps/trainer-web/src/pages/TemplatesHub.tsx` | TWL-9b → TWL-14 (no change to the hub expected there) |
| `apps/api/src/domain/exceptions.ts` | TWL-4 (TWL-6 reuses its helper from `routes/checkins.ts`) |
| `packages/contracts/src/*` | TWL-9a `template.ts`, TWL-10a `workspace.ts`, TWL-14 `directory.ts`, TWL-15 `plan.ts`, TWL-13a `realtime.ts`: different files, all additive (D-TWLAT-7) |

Cross-batch: TW-LAT and TWF-2 both depend on PR #640 for the files above. Where a TW-LAT task depends on a TWF2 task, run TWF-2 first or hold that one task.

## Mobile

Gaps 1, 4, 8, 9 and 10 also affect mobile. Gaps 1, 8 and 9 are fixed on the server (TWL-2, TWL-3, TWL-4, TWL-6), so the current mobile build benefits after a staging API deploy with **no new build**. Gap 4 on mobile (`apps/mobile/src/trainer/AttentionTab.tsx:338` still opens one socket per client) is TWL-M1, isolated as a follow-up because it needs a new EAS build pair. Gap 10 is the open question. Contract changes in this batch are additive and optional (D-TWLAT-7), so no TW-LAT web/API task forces a mobile build.

## Deploys

Every API task: staging API deploy (no D1 migration; TWL-13a may add a Durable Object migration tag in `wrangler.toml`). Every web task: staging trainer-web deploy, after the API task it depends on. No production deploys.
