# MFX-12 findings (FitBud Tech read-only checks, 1 Dec 2026)

No secrets, tokens or emails here.

## Root causes (config and usage, not code)
- **Android never received pushes:** the EAS file env var `GOOGLE_SERVICES_JSON` is missing in the `preview` environment (the `staging-store` profile), so builds 3-7 shipped without Firebase config. Firoz adds it before build 8.
- **iOS APNs key and Expo project id:** PASS.
- **iOS "sometimes":** one iPhone switching between trainer and trainee accounts. The token reassignment rule gives pushes only to the last signed-in account. By design. The device pass needs one phone per account.

## Code fixes in this PR
1. `apps/mobile/src/notifications/foregroundHandler.ts` read `data.type`, but the API sends `notificationType`. It now reads `notificationType` and falls back to `type`, so the daily summary stays silent.
2. `apps/api/src/lib/expo-push.ts`: `MismatchSenderId` is its own category and, like `InvalidCredentials`, keeps the token (only `DeviceNotRegistered` revokes). Any other unknown `details.error` stays `provider_error`, and only its code string is logged (`expo_push.unrecognised_error`).
3. `apps/mobile/src/notifications/register.ts`: registration failures are reported through `reportError` (the Sentry seam) with a stage in the name (`push-registration-permission`, `-token`, `-send`), and still return `{ status: "failed" }`.

## Left for the device run (build 8, `GOOGLE_SERVICES_JSON` set, API deployed)
One phone per account: a trainer event and a trainee event each show a banner and a lock-screen notification on iOS and Android; the daily summary is silent in the foreground.
