---
id: LIB-MICRO-1
title: "Food library: show the stored micronutrients on food detail (Small scope)"
batch: LIB-MICRO
status: "PENDING FIROZ: scope (Small vs Medium) not decided; also conflicts with D-W14-54 (food detail deferred). Do not start. Not in any RUN prompt."
depends_on: []
lane: api+web+mobile
files_owned:
  - packages/contracts/src/template.ts (food library detail response: an optional `nutrients` array)
  - apps/api/src/routes/libraries.ts (a new GET food detail route, or `nutrients` on the existing food read) and libraries.test.ts
  - apps/api/src/domain/mappers.ts (food mapping only)
  - apps/trainer-web/src/pages/templates/LibrariesPanel.tsx (or wherever the food detail is shown) and tests
  - apps/mobile food detail sheet (only if the mobile part is in scope; needs an EAS build)
  - docs/qa/LIB-MICRO-1/**
frames: []
model: sonnet
size: M
---
## Status
**Pending Firoz's scope decision. Do not start.** On 30 Nov 2026 Firoz was offered Small (food detail shows stored micros) or Medium (also roll fibre, sugars, sat fat and sodium into meal and plan totals, new logs only). He has not answered. This spec is the recommended **Small** scope. It also needs **D-W14-54** ("Food detail stays deferred", Firoz, 28 Nov 2026) to be lifted or narrowed, because the trainer web has no food detail view today.

## Outcome
A trainer looking at a food in the library sees, besides kcal and protein / carbs / fat, the micronutrients FitBud already stores for it, with "—" where the source did not report a value.

## Context (from FitBud Tech, 30 Nov 2026, read-only check on `main` at `8eb7de22` and staging D1)
- Micros are **already imported and stored**: long table `food_library_nutrients` (`item_id`, `nutrient_code` PK, `amount_scaled`, `provenance`; `0021_library_v2.sql:76-82`, `schema.ts:2104-2118`), lookup table `nutrients` (`schema.ts:1840`). 29 nutrient codes; staging has 32,946 rows for 1,243 foods, ~97–100% coverage for fibre, sodium, potassium, calcium, iron, magnesium, phosphorus, zinc, fat fractions, cholesterol, folate, B1–B6, A, C, D.
- Not exposed: `mapFoodLibraryItem` (`apps/api/src/domain/mappers.ts:~500`) maps only the 4 macros; `foodLibraryItemSchema` (`packages/contracts/src/template.ts:250-296`) is macros only.
- **No migration and no re-import** for Small.

## Display set (recommended)
Fibre; sugars, labelled **"Sugars (total)"** for USDA / web rows and **"Free sugars"** for INDB rows (never one "Sugars" line mixing both, never summed across foods); saturated fat; sodium; potassium; calcium; iron; cholesterol; vitamin A (µg RAE); vitamin C; vitamin D (µg, not IU). Optional later: folate, magnesium, zinc, B12.

## Acceptance criteria
- [ ] The food detail response carries `nutrients: { code, name, unit, amountScaled }[]` read from `food_library_nutrients` in one query (no N+1), ownership unchanged (global foods and the trainer's own).
- [ ] The UI shows the display set per the row's basis (per 100 g, or per 100 ml for liquids) with units from `nutrients.unit`.
- [ ] **Missing row → "—", never 0.** A stored 0 is a real reported zero and shows 0.
- [ ] Sugars labelled total vs free by source (INDB = free sugars; USDA / web_average = total), never combined.
- [ ] Vitamin A for INDB rows is not verified as RAE (copied 1:1 from INDB `vita_ug`): show it with the same unit, and flag it in the PR as unverified; do not convert.
- [ ] No migration; no change to stored data; meal and plan totals unchanged (that is Medium).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Out of scope
Medium (micros in meal / plan totals and log snapshots), Large (new nutrient codes, more INDB dishes, pipeline changes), editing nutrients, any migration.

## Deploy
Web + API ship with staging deploys. The mobile part needs a new EAS build; it can be split into its own follow-up task if Firoz wants web first.

## Questions for Firoz (to answer before this starts)
1. Small or Medium?
2. Lift D-W14-54 enough to add a minimal food detail view (trainer web library, and mobile food sheet if in scope)?
3. Web only first, or web and mobile together (mobile needs a new build)?
