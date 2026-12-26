# AI-MCP report

Built 26 Dec 2026 on `claude/magical-dijkstra-a09htc`. AI-MCP-1 to AI-MCP-9 are done; AI-MCP-10 (OAuth) is not started (D-AIMCP-25). The `trainer_mcp` flag is **off**, so nothing changes for users until Firoz turns it on. Decisions: [DECISIONS.md](DECISIONS.md).

## What it does

A trainer opens Settings → AI connections, agrees to a plain-language notice, names a connection and copies a token once. They paste the server address and token into their AI app. The app can then use 22 tools for that trainer's own clients:

- **19 that read:** who needs attention, clients, a client's week, activity, history, check-ins, progress, plans, onboarding, notes, client questions.
- **3 that write, all private to the trainer:** save a private note, record what the trainer did, mark an item as noted. They need a "Read and notes" connection.

It cannot resolve an item, change a plan, message a client, share a note or touch payments.

## Cost decisions

The feature adds **no new Cloudflare product, no new secret and no AI bill for FitBud**. The trainer's own AI account pays for the model.

| # | Decision | Effect on cost | What was turned down |
|---|---|---|---|
| 1 | FitBud runs no model (D-AIMCP-12) | $0 for AI | Workers AI or an AI API, billed per use |
| 2 | Runs in the existing API Worker and keeps no session (D-AIMCP-1) | $0 fixed. Each AI call is one ordinary request | A second Worker, or a Durable Object per connection |
| 3 | Tokens instead of OAuth (D-AIMCP-2, 25) | $0 | A KV namespace and more code to run |
| 4 | Uses `@modelcontextprotocol/server`, not `agents` (D-AIMCP-13) | Smaller install, same behaviour | The `agents` package and its build tools |
| 5 | Tools call the REST code inside the Worker (D-AIMCP-14) | Not billed as extra requests. Adds one more access-log line per tool call | HTTP calls back to our own API |
| 6 | The library loads only for an accepted connection (D-AIMCP-29) | Other API requests pay nothing for it | About 80 ms more on every API cold start |
| 7 | Limits and the off switch live in D1 and are read on every call (D-AIMCP-20) | One database read per call, also for a wrong token. No KV | A cache, which could keep serving after switch-off |
| 8 | An audit row per tool call, kept 365 days (D-AIMCP-21) | The largest part of the writes; see below | No audit, or keeping rows for ever |
| 9 | Calls over the limit write nothing after the first refusal (D-AIMCP-23) | A runaway AI app cannot run up database writes | An audit row for every refusal |
| 10 | Batches refused, 64 KB per request (D-AIMCP-23) | One request cannot carry many calls | Counting inside a batch |

**Expected use.** A tool call writes 5 to 6 D1 rows, counting index entries. With 20 trainers making 100 calls a day each, that is about 60,000 calls and 0.33 million rows a month. Workers Paid includes 50 million rows, then $1.00 per million, so this is under 1% of the allowance. Writes would first cost extra at roughly 9 million calls a month. Requests (10 million included, then $0.30 per million) and database reads (25 billion included) are further away. A year of audit rows at that rate is well under the 5 GB included.

Prices are from Cloudflare's pages for [D1](https://developers.cloudflare.com/d1/platform/pricing/) and [Workers](https://developers.cloudflare.com/workers/platform/pricing/), as returned by a web search on 26 Dec 2026.

**Not confirmed: log prices.** Cloudflare changed Workers Logs pricing on 1 Dec 2026 and the new rate could not be read from here. Each tool call writes two or three log lines. Staging keeps all of them and production keeps 20%. Check the rate before opening this beyond the beta.

**Costs outside Cloudflare:** the lawyer's review, and each trainer's own AI plan.

## What the plan was missing

| Gap | What was done |
|---|---|
| Clients can type text that tries to steer the AI ("ignore your rules…") | The server tells the AI that client text is information only, read-only is the default, and nothing it writes reaches a client (D-AIMCP-18). This lowers the risk; it does not remove it |
| Two clients with the same first name | Up to three letters of the last name, then a number, tell them apart (D-AIMCP-16, 30) |
| Clients' half-finished answers | Left out until the client submits (D-AIMCP-17) |
| Phone numbers and emails typed into free text | Masked, as a second line of defence |
| One REST route answers 403 for another trainer's client and 404 for an unknown one, which confirms that a client exists | Ownership is checked first, and both read "Client not found." (D-AIMCP-15) |
| AI apps repeat calls and send no idempotency key | The key is worked out from the content and the day (D-AIMCP-19) |
| The flag cache could keep serving after switch-off | The flag is read on every call (D-AIMCP-20) |
| No end date for audit rows; tokens surviving a closed account | 365 days; revoked with the account (D-AIMCP-21, 22) |
| Published legal text would have become untrue | Corrected in four documents (D-AIMCP-31) |
| The library slowed every API start | Loaded on demand (D-AIMCP-29) |
| The plan expected Claude to need OAuth | It takes a pasted key today (D-AIMCP-25) |

## Before turning it on (Firoz)

The steps are in [manual-steps.md](../manual-steps.md). In short: apply migration `0046_trainer_mcp`, deploy the API and trainer web to staging, turn the flag on there and connect a real AI app. For production, first get the lawyer's review and tell users, which privacy §15 promises before a feature in §5 is switched on.

**Question for Firoz:** the plan's `record_intervention_note` tool saves a record that no FitBud screen shows today; only the AI app can read it back. Show these records in History, or drop the tool? (D-AIMCP-34)

**Decided by the owner:** telling clients through the privacy policy is enough; no separate agreement per client (D-AIMCP-35).

**For the lawyer, with the review of the text:** the wording that carries that decision, 365 days for the audit rows, and no per-client opt-out (D-AIMCP-32).

**Gap found on `main`, not part of this feature:** privacy §6.1 says people agree by ticking a box when they register or accept an invitation, and that FitBud records which version they agreed to. Neither exists. The invite screen only links to the documents ("Before you join, you can read"), and the database has no such record. Build it or change §6.1 before the policy is in force, because D-AIMCP-35 relies on clients having been told.

## Known limits

- **ChatGPT was not tested**, so Settings gives steps for Claude and a general instruction for other apps. No hosted AI app was connected from here, because that needs the staging deploy.
- Two identical writes that arrive at exactly the same moment could both be saved. This is how the REST idempotency check works today for every route.
- Searching clients also matches an invited person's email address, as the Clients page does. The address itself is never sent.
- Masking finds emails and phone numbers. It cannot find every personal detail someone types, such as a relative's name.
- `pnpm --filter @fitbud/api legal:check` fails, as it does on `main`: 13 legal values are still empty in `legal-config.ts`.

## Checks

| Check | Result |
|---|---|
| `pnpm build:packages`, `pnpm lint`, `pnpm typecheck` | Pass |
| Tests in all packages | API 2,090, trainer web 1,285, core 269, contracts, api-client, tokens and ui-mobile pass. Mobile: 2,831 pass and 2 fail, see below |
| Banned-wording scan (Playwright, trainer web) | Pass. Its route list does not include Settings → AI connections, so that page's text was checked against the same list separately: no hits |
| Safeguards removed one at a time | The tests caught all 17, for example the ownership check, an expired token, the notes permission and a name in a page marker |
| Official MCP client against the local API | Connects on protocol versions 2025-11-25 and 2026-07-28, finds 22 tools, 17 calls in about half a second |
| Settings page in Chromium | Whole flow by keyboard, no console errors, no sideways scroll at 1024 or 390 px. Captures in `docs/qa/AI-MCP-3/` and `docs/qa/AI-MCP-9/` |

**The two mobile failures are not from this branch**, which changes nothing in `apps/mobile`. `DietTab.edit.render.test.tsx` expects "now + 23 hours" to be tomorrow, which is false between midnight and 1 am in India (18:30 to 19:30 UTC). Both runs fell in that hour; the same file passed 21 of 21 just after it. CI will fail the same way at that time of day until the test is fixed.

**Fresh review:** it found no way past sign-in, between trainers or out of the allowed routes, and four bugs. All four are fixed, each with a test that fails without the fix: a page marker that carried a client's full name (D-AIMCP-33), names that could spell out a whole last name, a tool that claimed its record shows in History (D-AIMCP-34), and a new token that vanished from the page when another connection was revoked. The fixes have not had a second review.

**Not run:** the full Playwright e2e suite, a deploy, and any hosted AI app.
