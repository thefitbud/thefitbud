# TWL-16 · route-level code splitting

`vite build` of trainer-web, before (main `8eb7de22`-era) and after:

| Chunk | Before (raw / gzip) | After (raw / gzip) |
|---|---|---|
| Entry `index` | 1,450.28 kB / 408.91 kB | 539.28 kB / 148.31 kB |
| `vendor-react` (react, react-dom, router) | in entry | 263.51 kB / 83.64 kB |
| `vendor-zod` | in entry | 55.70 kB / 12.76 kB |
| Initial JS total (entry + vendors) | 1,450.28 kB | 858.49 kB |
| Lazy: legal (markdown) | in entry | 94.50 kB / 31.78 kB |
| Lazy: templates hub | in entry | 132.35 kB / 33.95 kB |
| Lazy: client settings | in entry | 100.69 kB / 27.66 kB |
| Lazy: progress | in entry | 49.42 kB / 15.98 kB |
| Lazy: plan builder | in entry | 49.07 kB / 13.92 kB |

The entry is above the 450 kB target: Home, Clients and the client workspace (which D-TWLAT-10 keeps in the entry) are about 500 kB of the entry on their own.

Per-screen request counts from the browser network log were not captured in this session. Layout is unchanged; only a "Loading…" line shows while a route chunk loads.
