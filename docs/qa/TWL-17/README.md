# TWL-17: drawing edge cache

Local measurements (in-memory D1 round-trip counter in `library-media.test.ts`, no network timings; production timing comes from the staging re-measure).

| Request | D1 round trips (before) | D1 round trips (after) |
|---|---|---|
| Signed URL with key (`&k=`) | 1 | 0 |
| Old id-only signed URL | 1 | 1 (unchanged, still works until expiry) |
| Repeat of a signed key URL at the edge | 1 + R2 get | 0 + 0 R2 gets (cache hit, after signature check) |

Mutation checks: dropping `k` from the signed subject fails the tamper test; dropping the cache lookup fails the cache-hit test.
Staging smoke (FitBud Tech, after deploy): re-run the W14 drawings check and time one drawing cold and warm.
