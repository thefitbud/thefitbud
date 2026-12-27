# docs/tasks

**Start here: [PRIORITY.md](PRIORITY.md)** is the single ordered work queue until the MVP launch (first week of January 2027). It runs one Claude session per wave; the rules are in [AGENTS.md](../../AGENTS.md) "Usage on Claude Pro".

| Folder | What | State on 1 Dec 2026 |
|---|---|---|
| [QA-FIX/](QA-FIX/README.md) | Device-run harness fixes (Wave 0) | Queued first; finishes PR #641 |
| [MFX-1/](MFX-1/README.md) | Mobile fixes from build 7 | Not started; queued in PRIORITY.md (MFX-6, MFX-9 split) |
| [MFX-2/](MFX-2/README.md) | Meal times, rest timer, legend | Not started; queued (MFX-2-1 split into 1a / 1b) |
| [TWF-2/](TWF-2/README.md) | Trainer web UI fixes, part 2 | Waits for PR #640 (TWF-1); queued (TWF2-4 split) |
| [TW-LAT/](TW-LAT/README.md) | Trainer web latency | TWL-0 (placement), cheap server and Templates tasks queued; the rest post-MVP |
| [MVP-FIX/](MVP-FIX/README.md) | Two small W14 leftovers | Queued |
| [DPF/](DPF/README.md) | Device-pass and phone fixes (Wave 8) | Queued (10 Dec 2026) |
| [LIB-MICRO/](LIB-MICRO/LIB-MICRO-1.md) | Micronutrients on food detail | Parked (pending Firoz) |
| [AI-MCP/](AI-MCP/README.md) | Trainer Remote MCP server on Workers (read + bounded writes; no plan generation) | Built 26 Dec 2026 with the flag off ([report](AI-MCP/REPORT.md)); OAuth (AI-MCP-10) not started. Not in PRIORITY.md |
| [AGREE/](AGREE/README.md) | Read the terms and agree, on web and phone, with a record of the version | Built 27 Dec 2026. Not in PRIORITY.md |
| [AI-SUM/](AI-SUM/README.md) | On-demand cached Needs You and client activity summaries (Workers AI) | Post-MVP. Ready for pickup (24 Dec 2026). Not in PRIORITY.md |
| [AI-MCP-V2/](AI-MCP-V2/README.md) | Granular MCP permissions and full coaching actions (low tool-call / token use) | Post-MVP. Decisions confirmed 27 Dec 2026. Ready for pickup. Not in PRIORITY.md |
| W14-build6/ | Build 6 fix batch | Done (record only) |

The per-batch `RUN-*-prompt.md` files describe the old parallel coordinator runs. On Claude Pro, don't use them to start parallel waves; use PRIORITY.md. Their product and safety rules still apply.

`beta-tasklist-v14.md` and `manual-steps.md` are historical records for W1–W4 and the owner's manual steps.
