# Trainer web latency audit (staging, main 2268c774)

> Copied 30 Nov 2026 from FitBud Tech's read-only audit (29 Nov 2026, `main` at `2268c774`). Local file paths and raw log dumps removed; nothing else changed. Line numbers refer to `2268c774`; implementers re-check them on the latest `main`.

Date: Sun 29 Nov 2026, ~22:15–23:00 IST. Read-only: no code, PR, deploy, D1 write or production access.
Code: `main` at `2268c774` (same build as staging: the local `vite build` produced `index-BEGf8hPB.js`, the file staging serves).
Data: Workers Observability `request.completed` logs for `fitbud-api-staging`, `surface=trainer_web`, last 7 days (3,835 requests, all `authMethod=session`). Raw pulls and scripts stayed with FitBud Tech (not committed).

**Measured vs inferred.**
- *Measured*: per-route server time (`latencyMs` is time inside the API Worker, without browser↔edge network). Request counts per page load come from grouping one trainer's requests into bursts with gaps under 3 s. Asset sizes and headers come from curl, run from the box in **IAD (US)**, not India. Bundle composition comes from source maps.
- *Inferred*: browser-side paint times (no signed-in browser run; the QA login is in Firoz's vault) and the cause of the high per-D1-trip cost. Request counts from code reading are marked "code"; counts from logs are marked "log".

## 1. Headline

The web app has none of the mobile Z14-3 client fixes. It has no cache at all, every route remounts and refetches, and the shell refetches badges on every navigation. Home waits for its slowest section before it paints anything. Several screens do N+1 fetches from the browser. On top of that, three endpoints that only the web calls (or that the web calls far more often) are still N+1 **on the server**: re-engagement candidates (6.1–6.7 s), subscriptions attention (3.3 s) and check-in review-context (2.8–3.2 s).

In Firoz's sessions today (log, 16:54 and 22:09–22:11 IST), Home fired **13 HTTP requests plus 21–34 WebSocket handshakes**. Its paint was gated by `GET /notifications/reengagement-candidates` at **6.3–6.7 s**. Opening Templates fired **105 requests**, 96 of them `GET /templates/:id`.

Cross-cutting (applies to mobile too): in recent Indian sessions, simple reads cost **330–900 ms server time** (`/clients` p50 353 ms, `/checkins/inbox` 625 ms, `/exceptions/attention` 900 ms). The same API version (`1f697643`) served the same trainer at **25–45 ms** on 25 Nov 16–18 IST and 27 Nov 08–12 IST. N+1 endpoints work out to about 100 ms per sequential D1 trip, which points to the Worker running far from the D1 primary for these sessions (inferred). Smart Placement status is `SUCCESS`, last analysed 29 Nov 21:37 IST.

## 2. Per-screen trip table

"Calls" means HTTP API requests on load, including the shell's 2 badge calls on every navigation. "Rounds" means sequential network rounds before the main content can show.

| Screen | Current calls (source) | Current rounds | Notable | Achievable |
|---|---|---|---|---|
| Boot (signed-in reload) | HTML → JS 412 KB br → `/me` (+`/config`) | 3 serial before any page fetch | `RequireAuth` shows "Loading session…" until `/me` returns | 1 round: paint the shell from a cached `/me`, start page fetches in parallel |
| Home | 13 HTTP + 21–34 WS (log); 11 HTTP in code | 1 round, but paint waits for **all 8 sections** (slowest 6.3–6.7 s) | attention ×2, inbox ×2, clients ×2 are duplicated; 45 s poll = 8 calls (log: 50 bursts of exactly 8) | 4–5 calls, or 1 aggregated; paint per section or from a snapshot; 1 socket |
| Every route change | +2 (`/exceptions/attention` ~0.9 s, `/checkins/inbox` ~0.6 s) (log: present on every navigation) | — | `AppShell.tsx:278-280` depends on `location.pathname` | 0 (shared store, TTL ~30 s) |
| Clients list | 4 (log: `/clients` ×2 + 2 badges) | 1 | Goal-options scan pages the whole directory, up to 40 serial pages | 1 (facets/goals in the list response) + 0 badges |
| Client page (Overview) | 9 HTTP + 1 WS (log 22:09:15) | **3**: workspace → (inbox ∥ exceptions, notes, week, responsiveness) | inbox ×2 (shell + layout); children mount only after the workspace returns | 4–5 in **1 round** (mobile Z14-3), or 1 aggregated |
| Review panel (ExceptionDrawer) | ~6 per open; 2 per step (code) | 2 per item (exception → assignment); 2 for the header (workspace → responsiveness) | full workspace read just for the header; `loadItemSources` N+1; no item cache or prefetch | 2 in 1 round; next item prefetched; header from cache (mobile Z14-3) |
| Check-in review | 11 (log: inbox **×5**, attention ×2, `/me` ×2, clients, workspace, review-context) | 2 | `review-context` 2.8–3.2 s server side | 2 (review-context + cached inbox) and a faster review-context |
| Check-ins inbox | 4; "Reviewed" tab **+20** `listCheckins` (code) | 2 on Reviewed | N+1 over clients, though `segment=reviewed` already exists | 1 |
| Client Activity (meals filter) | 4 + **24–29** `GET /meals/assignments/:id` per load (log) | 2 | Load more refetches every meal again (merged list) | 2–3 (meal detail in the activity rows) |
| Client Plan | 7–8 (log: `/plans/relationships/:id` ×4, consistency, version, 2 badges) | 2–3 | draft and scheduled lists, history and total count are separate calls | 2–3 |
| Plan builder | 3 parallel (good) + 1 per exercise lacking a thumbnail (`/libraries/exercises/:id` ~800 ms each) + 2 badges | 2 | `LibraryThumb.tsx:63-94` per-id lookup | 3 (thumbnails embedded) |
| Templates hub | **72–105** (log; `GET /templates/:id` 37–97 per load, p50 300 ms in India) | 2 | `TemplatesHub.tsx:369-395` fetches full template content for a row summary, 24 at a time, re-running as each list arrives; plus a full client-directory scan | 5–6 (summary in the list) or 1 |
| Library / exercises | 1 + 1 per visible drawing (`/library/exercise-media/:id` ~600 ms each) + 2 badges | 1–2 | drawings are D1 lookup + R2 get, browser-cached 1 day (`private`) | 1 + edge-cached drawings |
| Exercise detail | 1 (~800 ms) + drawings + 2 badges | 2 | | 1 |
| Settings | 1 + 2 badges | 1 | | 1 |
| Bell (open) | 4 (asks, inbox, clients ×100, notifications) (code) | 1 | refetched on each open | 0–1 from the shared store |
| Messages/chat | no chat screen in trainer web (asks open in `CoachAskDrawer`) | — | — | — |

## 3. Ranked gaps

Impact rating: H means seconds on the main screens, M means hundreds of ms or many requests, L means minor.

1. **Home paint gated by the slowest section, with two slow N+1 endpoints. Impact H.**
   - Evidence: `useHomeSections.ts:436-447` waits on `Promise.all` of 8 loaders and only then clears `loading`. `HomePage.tsx:997` shows the skeleton while loading, and `:1079` gates the content.
   - The slowest loaders are `GET /notifications/reengagement-candidates`, with a 6.1–6.7 s server p50 in the last 48 h (n=10, every recent Home load). The cause is `responsiveness.ts:490-513`, which runs 2 sequential queries per active client. The other is `GET /subscriptions/attention` at ~3.3 s, caused by `subscriptions.ts:286-288`, which calls `latestSubscription` per relationship.
   - Fix (web, S): let each section render as it lands, and drop re-engagement and activity from the `loading` gate.
   - Fix (API, S/M): batch both endpoints (`inArray` + window/`GROUP BY`, or `db.batch`), as Z14-1/Z14-28 did for the other reads. Target is 1–2 trips each.
   - Needs API: yes for the second part. Mobile benefits too: subscriptions attention is 902 ms on mobile.

2. **No client-side cache or snapshot, and every mount refetches (the mobile Z14-3 gap). Impact H.**
   - Evidence: there is no query library and no cache module; `apiClient` caches only `/config` (`api-client/src/index.ts:370`). All routes are plain `useEffect` fetches. `ClientWorkspaceLayout.tsx:160-163` shows "Loading client workspace…" on every client switch, and Home shows a full skeleton on every return.
   - Fix (web, M): a small owner-scoped store, or TanStack Query, with stale-while-revalidate (~30 s), in-flight dedupe and a sessionStorage or IndexedDB snapshot. Pattern after mobile `trainer/cache.ts`, including the `trainer:client-meta:{rid}` header cache.
   - Needs API: no.

3. **Shell badges refetched on every route change, and duplicate inbox/attention/clients calls. Impact H** (this is attention at ~0.9 s and inbox at ~0.6 s on every navigation).
   - Evidence: `AppShell.tsx:256-280` (`loadBadges` with `[location.pathname]`). Home separately fetches attention (`useHomeSections.ts:184`), inbox (`:295`) and clients (`:346`), and `HomePage.tsx:787-790` fetches clients again. `ClientWorkspaceLayout.tsx:100` fetches the whole inbox to count one client's items, and `CheckinReviewPage.tsx:229` fetches it again.
   - Log: `/checkins/inbox` is the #3 route (424 calls) and `/exceptions/attention` #4 (344). One check-in review load had inbox ×5.
   - Fix (web, S): one shared badge store refreshed on an interval or realtime event, not per pathname. Pass the submitted count through the workspace (it already has the counts) or read it from the store.
   - Needs API: no. A tiny `GET /trainer/badges` with counts would make it optional (S).

4. **Realtime: one WebSocket per client, opened serially. Impact H on Home** (20 s of handshakes and N Durable Object connections).
   - Evidence: `realtime/useRealtimeHints.ts:42-51` opens a socket for every relationship. Home passes every directory client (`useHomeSections.ts:530-537`).
   - Log: 21–34 `ws` handshakes per Home load, each 300–850 ms server time (auth + D1). They run one after another over ~20 s, because browsers allow one connecting WebSocket per host.
   - Every hint triggers a section refetch, and in the workspace a refetch of the whole workspace (`ClientWorkspaceLayout.tsx:52`).
   - Fix (API + web, M): a trainer-scoped socket (`/realtime/trainer/ws`) fanning out the trainer's relationship events, and coalesce hints (debounce ~1 s).
   - Needs API: yes. Mobile `AttentionTab.tsx:338` has the same pattern.

5. **Templates hub N+1: 37–97 `GET /templates/:id` per visit. Impact H** (706 calls in 7 days, the #1 web route).
   - Evidence: `TemplatesHub.tsx:369-395` fetches full template content to build a one-line structure summary, 24 at a time. It re-runs as each of the 3 plan lists arrives (`:166-192`), and `:218-230` pages the whole client directory.
   - Fix: return `structureSummary` (or counts) in `GET /templates` list items (API S), and load clients only when "Use template" opens (web S).
   - Needs API: yes for the summary.

6. **Client page: 3 serial rounds and a duplicate inbox. Impact M/H.**
   - Evidence: `ClientWorkspaceLayout.tsx:97-100` awaits the workspace, then awaits the inbox. The children (`ClientOverviewPage.tsx:240-255` exceptions, `:379-392` notes and week, `ResponsivenessPanel.tsx:215-220`) mount only after the workspace returns, because of the gate at `ClientWorkspaceLayout.tsx:160`.
   - Log (22:09:15): workspace 986 ms → inbox / exceptions / responsiveness / notes / week ~340–960 ms. That is about 2 s of server time end to end.
   - Fix (web, S/M): fire all the Overview reads in parallel with the workspace (they only need `relationshipId`), as mobile Z14-3 does ("client page in one parallel round"). Drop the layout inbox call.
   - Needs API: no. An optional `?include=` aggregate would get it to 1 call.

7. **Review panel (ExceptionDrawer) serial loads with no cache or prefetch. Impact M/H** (the mobile ReviewSheet gap that Z14-3 fixed).
   - Evidence: `ExceptionDrawer.tsx:576-616` awaits the exception, then its assignment or check-in. `:707-735` awaits the full workspace for the header, then the responsiveness. `:274-297` (`loadItemSources`) fetches the meal or workout assignment per list item. Every step to the next item repeats the 2 serial rounds.
   - Fix (web, M): fetch the exception and its source in parallel when the list already carries the source id, cache items by id, prefetch the next one, and take the header from the client-meta cache.
   - Needs API: optional. Embedding the source summary in `GET /exceptions/relationships/:id` removes the N+1.

8. **Check-in review-context is slow server-side. Impact M/H** (p50 2.8 s overall, 3.2 s in the last 48 h; the save `POST /checkins/:id/review` is 1.8 s).
   - Evidence: the `checkins.ts:1826+` handler makes about 12 sequential D1 reads, plus an inline `evaluateDueExceptions` when the last evaluation is over 15 minutes old.
   - Fix (API, M): put the independent reads in `db.batch`, and move evaluation off the read path (cron or `waitUntil`). Mobile uses the same endpoint.
   - Needs API: yes.

9. **`/exceptions/attention` evaluates inline after 15 minutes idle. Impact M** (first Home after a break).
   - Evidence: `domain/exceptions.ts:841+` re-evaluates stale relationships inside the read. Log: 9 single-request bursts at ~5.5 s, and route p99 5.4 s.
   - Fix (API, S/M): have the `*/5` cron pre-evaluate active trainers' relationships so reads never evaluate, or evaluate in `waitUntil` and return the current rows.
   - Needs API: yes.

10. **Per-D1-trip cost in Indian sessions is about 100 ms (cross-cutting). Impact H, but not web-specific.**
    - Evidence: same version, same trainer: `/clients` 43 ms (25 Nov 16–18 IST) vs 353 ms (last 48 h), and `/templates/:id` 28 ms vs 317 ms. The web proxy itself adds nothing: from IAD, `app-staging/api/health` median 66 ms equals direct `api-staging/health` at 67 ms. The web Worker calls the API over a fetch service binding, which Smart Placement does cover.
    - Fix (config, S, Firoz to decide): check `cf-placement` on a signed-in request from India. If it is `local-BOM` (or remote far from D1), try a placement hint near the D1 APAC primary, or D1 read replication (currently `disabled`).
    - Needs API: config only.
    - Also note: staging D1 is back to **127.3 MB** (it was 92.1 MB after the cleanup).

11. **Activity (meals) N+1. Impact M.**
    - Evidence: `ClientActivityPage.tsx:174-197` calls `getMealAssignment` per meal row (log: 24–29 per load, 230 in 7 days, p90 1.2 s). It re-runs for the whole merged list on every Load more (`:221-224`).
    - Fix: add meal name and compliance to `listWorkspaceActivity` items (API S), or at least fetch only the new page's ids (web S).
    - Needs API: yes, ideally.

12. **Check-ins "Reviewed" tab N+1. Impact M.**
    - Evidence: `CheckinsPage.tsx:122-143` calls `listCheckins` for each of up to 20 clients.
    - Fix (web, S): use `listTrainerCheckinInbox({ segment: "reviewed" })`. The segment exists (`contracts/checkin.ts:474-477`) and mobile `CheckinsTab.tsx:104` uses it.
    - Needs API: no.

13. **Client directory full scans. Impact M.**
    - Evidence: `pageClientDirectory` (`lib/clients.ts:308-329`) runs up to 40 serial pages of 50. It is used for goal options (`ClientsPage.tsx:137-150`), the Templates hub (`TemplatesHub.tsx:220`), the Template editor (`PlanTemplateEditorPage.tsx:154`), Renewals (`RenewalsViewPage.tsx:164`) and Ended clients.
    - Fix: goal facets in the `/clients` response (API S), and load lazily when a picker opens (web S).

14. **Plan page and builder extras. Impact M.**
    - Evidence: `ClientPlanPage.tsx:723-760` and `:490-505` make 4 `listPlans` calls (draft, scheduled, history, total) plus a version and a consistency call. `LibraryThumb.tsx:63-94` calls `/libraries/exercises/:id` (~800 ms) per plan exercise without a thumbnail.
    - Fix: one `listPlans` with `versionStatus` in `[draft, scheduled]` (web/API S). Embed `thumbnailUrl` in plan-version exercises (API S).

15. **Bundle: one 1.45 MB JS chunk, no route splitting. Impact M** on a cold load from India; L on repeat visits, because assets are now `immutable`.
    - Evidence: `App.tsx:1-56` imports every page eagerly. The build gives one JS file, `index-BEGf8hPB.js`: 1,451 KB raw, 409 KB gzip, 412 KB br (served; gzip transfer 407 KB). CSS is 418 KB raw, 70 KB gzip, 74 KB br.
    - Source map breakdown: app code ~815 KB, vendor ~382 KB (react-dom 207 KB, zod 55 KB, lucide 45 KB, react-router 39 KB, qrcode 24 KB), workspace packages ~131 KB (contracts 60 KB, api-client 41 KB, core 31 KB), and **legal docs markdown 83 KB** (`docs/legal/published`). The biggest app areas are templates (98 KB), builder (45 KB), client-settings (43 KB) and progress (38 KB).
    - Fix (web, S/M): `React.lazy` per route group (templates/builder, client-settings, progress, log-entry, legal, settings, specimens), and lazy-load `qrcode` and the legal text. Expected entry ~350–450 KB raw (~110–140 KB br). Parse and compile on mid-range laptops drops by about 2–3×.
    - Needs API: no.

16. **Exercise drawings: about 600 ms each server-side. Impact L/M.**
    - Evidence: `library-media.ts:100-121` does a D1 lookup by id, then an R2 get, for every image. Responses are `private, max-age=86400, immutable`, so there is no edge cache.
    - Fix (API S): put the storage key (or a hash) in the signed URL so the D1 read can be skipped, and serve signed URLs through the Workers cache (the signature is in the key).
    - Needs API: yes.

17. **Polling. Impact L/M.**
    - Evidence: Home polls all 8 sections every 45 s (`useHomeSections.ts:24, 463-528`) and also refreshes on focus and visibility. With realtime present, this is redundant load: each poll costs about 6.5 s of server time because of gap 1.
    - Fix (web S): poll only cheap sections (attention), or poll every 2–5 min when realtime is connected.

18. **Render.** Nothing clearly significant. Lists are paged (Clients via cursor, Library at 25 per page, Activity at 40). No list renders thousands of rows. Minor: Home re-sorts and rebuilds maps on each section update. StrictMode double effects are dev-only.

## 4. Boot sequence (code)

1. `index.html` (no-cache) → `/assets/index-*.js` (412 KB br, immutable) and CSS (74 KB br).
2. `main.tsx` → `ConfigProvider` fires `GET /config`, which is cached 1 h in the client (`lib/config.tsx:40-48`). On window focus it uses the cache, so it is cheap.
3. `AuthProvider.tsx:135-160` runs `scheduleTokenRefresh`, then awaits `GET /me` (p50 ~375 ms server time in recent India sessions). `RequireAuth.tsx:12-18` renders "Loading session…" until that returns.
4. Then `AppShell` badges (2 calls) and the route's own fetches start, so 3 network rounds pass before any data request. Push is not involved on the web.
5. Home then opens 1 socket per client.

## 5. Live checks (from the box in IAD; India will be higher by RTT)

- `/` HTML: `cache-control: no-cache`, TTFB 80 ms. `fitbud-build` meta is `2268c774`.
- `/assets/index-BEGf8hPB.js`: `public, max-age=31536000, immutable`, br 412,321 B, TTFB ~130 ms. CSS is also immutable, br 73,697 B.
- `/api/health` via the web Worker has median 66 ms; direct `api-staging` has median 67 ms. The proxy hop costs nothing.
- `cf-placement: local-IAD` on unauthenticated 401s and `/health`. These are expected: no D1 is involved, so placement does not apply.
- Smart Placement API status: `SUCCESS`, analysed 2026-11-29 21:37 IST.

## 6. Server route table (trainer_web, 7 days, ms)

| route | n | p50 | p90 | p99 |
|---|---|---|---|---|
| GET /templates/:id | 706 | 300 | 535 | 573 |
| GET /realtime/relationships/:id/ws | 441 | 579 | 869 | 1602 |
| GET /checkins/inbox | 424 | 74 | 829 | 1615 |
| GET /exceptions/attention | 344 | 112 | 1043 | 5417 |
| GET /clients | 275 | 60 | 528 | 2764 |
| GET /meals/assignments/:id | 230 | 154 | 1180 | 1375 |
| GET /coach-asks | 109 | 44 | 430 | 2044 |
| GET /activity/feed | 107 | 63 | 599 | 2989 |
| GET /invitations | 103 | 61 | 484 | 1714 |
| GET /subscriptions/attention | 98 | 366 | 3297 | 3627 |
| GET /notifications/reengagement-candidates | 97 | 617 | 6149 | 6679 |
| GET /workspaces/relationships/:id | 66 | 72 | 963 | 3413 |
| GET /me | 58 | 367 | 1745 | 1802 |
| GET /checkins/:id/review-context | 24 | 2813 | 6021 | 6469 |
| GET /library/exercise-media/:id | 17 | 601 | 658 | 681 |
| GET /libraries/exercises/:id | 8 | 798 | 810 | 824 |
| POST /checkins/:id/review | 10 | 1818 | 3656 | 3768 |

The 7-day p50s are pulled down by a 25 Nov 16:00–19:00 IST run of ~2,100 requests, when reads cost 25–90 ms. For Indian sessions in the last 48 h: attention 900 ms, inbox 625, clients 353, workspace 738, `/templates/:id` 317, subscriptions attention 3,308, re-engagement 6,262, review-context 3,204.

Session shape (log): 332 bursts, median 7 requests, p90 31, max 117.

## 7. Suggested order

1. **Web S (no API change):**
   - Render Home sections independently (gap 1, web part).
   - Use a shared badge store instead of refetching per pathname (gap 3).
   - Make the client page one round and drop the layout inbox call (gap 6).
   - Use `segment=reviewed` on the Reviewed tab (gap 12).
   - Load clients lazily in Templates (gap 5, web part).
   - Fetch meal details for new ids only (gap 11, web part).
2. **API S/M:**
   - Batch re-engagement and subscriptions attention (gap 1).
   - Add a template summary to the list response (gap 5).
   - Move evaluation off the read path for attention and review-context, and batch review-context (gaps 8, 9).
   - Embed meal and thumbnail data (gaps 11, 14).
3. **Web M:**
   - Cache-first store with snapshots (gap 2).
   - Review-panel cache and prefetch (gap 7).
   - Route-level code splitting (gap 15).
4. **API + web M:** one trainer realtime socket (gap 4; mobile benefits).
5. **Config (Firoz):** check placement from India, and consider a placement hint or read replicas (gap 10).
