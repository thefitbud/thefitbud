# F-MFX1-9 · AI connections on trainer mobile

A trainer can connect an AI app to FitBud from the phone. Before, only trainer web had this (AI-MCP-V2). Same endpoints, contracts and consent text; no API or database change.

**Trainer:** More → **AI connections** → agree → **Connect an AI app** → name it, choose what it can do → **Create token** → copy the token and the server address into the AI app. Later: open a connection to change its access or revoke it, or turn all of it off.

Decision: D-MFX1-33 in [DECISIONS.md](../../tasks/MFX-1/DECISIONS.md). Smaller choices:

| # | Choice | Why |
|---|---|---|
| 1 | Five presets first, the seven areas below them, one sheet per area. | A phone has no room for the web's grid. An area only offers the levels it has. |
| 2 | The token is on screen once and only in memory. Leaving the page asks first. | The server never shows it again, and the phone has no need to keep it. |
| 3 | Setup steps for Claude, and one card for any other app. | Custom connectors are added in Claude on the web or desktop, then work in the phone app too. |
| 4 | Turning on client messages asks for a separate tick, as on the web. | Those reach the client. |
| 5 | If the server has the feature switched off, the page says "Not available yet". | `trainer_mcp` must be on. Anything that writes also needs `trainer_mcp_writes`, which waits for the lawyer's review (AI-MCP-V2). |

## Checked

Run on Expo web against the local API and demo seed, nothing stubbed, with both flags on. The token in `6-token-*` was replaced by example text before the picture was taken; every token made here was revoked.

| Step | Files |
|---|---|
| More, agree, none yet | `1-more-*`, `2-turn-on-*`, `3-none-yet-*` |
| Connect: name and access, one area | `4-connect-*`, `5-one-area-*` |
| Token and setup steps | `6-token-*` |
| Connected, one connection, revoke, revoked | `7-connected-*`, `8-one-connection-*`, `9-revoke-*`, `10-revoked-*` |

No device run. On a phone, check Copy for both values, and one real connection from Claude.
