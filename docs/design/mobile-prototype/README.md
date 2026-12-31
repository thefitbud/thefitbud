# Mobile prototype (MPX-1)

`index.html` is the phone prototype from Firoz's handoff, updated 24 Dec 2026 with an official dark theme. Open it in a browser. **For the mobile app it is the design source: it wins over `docs/design/v3/` and older frames wherever they differ** (D-MPX1-1). Trainer web is not affected.

**Its colours are replaced** (Firoz, 31 Dec 2026, D-MFX1-52): the purple and lavender in `index.html` are now navy-black, white and grey, with coral for what is live today. Colour and movement follow [`../MOBILE-STYLE.md`](../MOBILE-STYLE.md); layout, type and shapes still come from here.

It is a style and layout reference, not an exact copy to build and not a list of features (Firoz, 24 Dec 2026): its theme button and schedule are not in the app. It has no Needs you page; that one follows the same style. It is also not a data source. Product rules in `AGENTS.md` still apply, and every value on a real screen comes from the API.

Dark theme in the console: `document.documentElement.dataset.theme = 'dark'`.

To reach a screen from the browser console: `switchFitBudView(false)` (trainee) or `switchFitBudView(true)` (trainer), then `go(0…4)` for the tabs, `clientView(0…6)` for the client page, or the screen's own function (`workout()`, `mealDetail()`, `checkIn()`, `templatePage()` …).

Where the style lives in code: colours in `packages/ui-mobile/src/palette.ts` (from `MOBILE-STYLE.md`), type and radii in `theme.ts` and `typography.ts`, shared pieces in `apps/mobile/src/components/` (`Mast`, `SectionTitle`, `HeroCard`, `IconTile`, `LinkButton`, `Ticks`, `Track`, `Glyph`).
