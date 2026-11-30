# TW-LAT open questions (need Firoz)

## Q1 · Gap 10: per-D1-trip cost from India (placement / read replicas)

**What the audit found** (gap 10, `AUDIT.md` §1 and §3; impact H, not web-specific, affects mobile too): in recent Indian sessions every D1 round trip costs about 100 ms. The same API version served the same trainer at 25–45 ms on 25 Nov 16:00–18:00 IST and 27 Nov 08:00–12:00 IST, but 330–900 ms for simple reads in the last 48 h (`/clients` 43 ms → 353 ms, `/templates/:id` 28 ms → 317 ms). The web proxy adds nothing (66 ms vs 67 ms from IAD). Smart Placement reports `SUCCESS` (analysed 29 Nov 21:37 IST). The inferred cause is the API Worker running far from the D1 primary for these sessions. Staging D1 has also grown back to 127.3 MB (92.1 MB after the cleanup).

**Question for Firoz:** Should FitBud Tech (a) first check `cf-placement` on a signed-in staging request from India and report back, and then, depending on the result, (b) try a placement hint near the D1 primary, or (c) turn on D1 read replication (currently disabled), on staging only? Or leave placement as it is for now and rely on the trip-count reductions in TW-LAT?

**Recommendation:** (a) now, since it is read-only and cheap; decide (b) or (c) on its result. Every TW-LAT task cuts trip counts and helps either way, so nothing in this batch waits on the answer.

**Why it is not a task:** it is infrastructure configuration with cost and data-consistency trade-offs (read replicas serve possibly-stale reads, which matters for "D1 is authoritative" flows), and coding agents never run remote or deploy commands. D-TWLAT-12.
