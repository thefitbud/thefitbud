# F-MFX1-15 · White page, thin outline and one spacing rule on mobile

Decisions: D-MFX1-60 (white page), D-MFX1-61 (spacing), D-MFX1-62 (thin outline) in [`docs/tasks/MFX-1/DECISIONS.md`](../../tasks/MFX-1/DECISIONS.md). Firoz chose the thin outline over a soft shadow on 1 Jan 2027, from side-by-side pictures.

Captured on Expo web with the demo seed, 1 Jan 2027. **No device run.**

| Picture | What it shows |
|---|---|
| `trainer-1-before-after.png` | Home before and after, Clients before and after (393 wide) |
| `trainer-2-before-after.png` | One client before and after, Check-ins before and after |
| `client-1-before-after.png` | Today before and after, Diet before and after |
| `client-2-before-after.png` | Progress before and after, More before and after |
| `dark-393.png` | Dark mode after: Home, Clients, one client, Today, Diet, Progress |
| `light-320.png` | Narrowest phone after: Home, one client, Today, Diet |

What was checked:

- The left and right edge, tile padding and gaps of about 85 pages, both roles, measured in the browser against D-MFX1-61. The exceptions are meant: sheets keep 20 at the sides, and count tiles and filter chips have a tighter inner padding.
- Same content, order and colours as before, apart from the page, the tile outline, the header buttons that were white on grey, and the row arrows.

To look at on a phone: the white launch screen (needs a new build) and, on a narrow phone, "Onboarding" on the Clients tiles, which shrinks a little instead of breaking (the browser cannot show that).
