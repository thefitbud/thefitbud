---
id: MFX-12
title: "Notifications: investigate and fix iOS inconsistency and Android silence"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/notifications/register.ts and register.test.ts
  - apps/mobile/src/notifications/foregroundHandler.ts and foregroundHandler.test.ts
  - apps/mobile/src/notifications/androidChannels.ts and androidChannels.test.ts
  - apps/mobile/src/notifications/openListener.ts and tests
  - apps/mobile/src/notifications/copy.ts (only if channel / group mapping is wrong)
  - apps/mobile/app.config.js and app.config.test.ts (Expo notifications / EAS project / FCM plugin references only; do not print secret values)
  - apps/api/src/lib/expo-push.ts and its tests (send path, channel id, sound, priority — no secret values)
  - docs/qa/MFX-12/** (findings and, if a code fix lands, what changed)
frames: []
model: sonnet
size: S-M
---
## Re-scoped 1 Dec 2026 (FitBud Tech's read-only checks): code fixes only, Sonnet, S–M
FitBud Tech found the root causes, so **skip the "Investigation" section below**. This section overrides the Outcome, the acceptance criteria and the Opus reasoning further down.

**Already found (config and usage, not code; nothing for the agent to do):**
- **Android never received pushes:** the EAS file env var `GOOGLE_SERVICES_JSON` is missing in the `preview` environment (the `staging-store` profile), so builds 3–7 shipped without Firebase config. Firoz adds it before build 8 (PRIORITY.md owner row), and build 8 carries it.
- **iOS APNs key and Expo project id:** PASS.
- **The iOS "sometimes" pattern** is one iPhone switching between trainer and trainee accounts. The token reassignment rule gives pushes only to the last signed-in account. That's by design, not a bug. The device pass needs **one phone per account**.

**Code fixes in this PR (only these):**
1. `apps/mobile/src/notifications/foregroundHandler.ts:15-18` reads `data.type`, but the API payload key is `notificationType` (`apps/api/src/lib/expo-push.ts:150, 217`). Read `notificationType` (fall back to `type` for old payloads), so the daily summary stays silent and every other type shows a banner.
2. `apps/api/src/lib/expo-push.ts:58-71`: `categoryFor` maps everything except `DeviceNotRegistered`, `MessageTooBig` and `InvalidCredentials` to `provider_error`. Add `MismatchSenderId` as its own category and handle it like `InvalidCredentials` (a credentials problem: keep the token, don't retry forever). For any other unknown `details.error`, keep `provider_error` but record the error code string (code only, no payload, token or email) where failures are logged.
3. `apps/mobile/src/notifications/register.ts:269`: the `catch` swallows registration failures. Report them through the existing `apps/mobile/src/lib/sentry.ts` helper with a short tag (stage: permission / token / send), with no token or email, and still return `{ status: "failed" }`.

**Files:** `foregroundHandler.ts` + test, `register.ts` + test, `apps/api/src/lib/expo-push.ts` + its tests, `docs/qa/MFX-12/FINDINGS.md` (short: FitBud Tech's findings above plus the three fixes; no secrets). No `app.config.js`, channel or plugin changes unless a test proves one is wrong.

**Acceptance:** the three fixes, each with a test that fails before the fix. `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Device run on build 8 (with `GOOGLE_SERVICES_JSON` set): one phone per account, with a trainer event and a trainee event each showing a banner and a lock-screen notification on iOS and Android, and the daily summary silent in the foreground.

## Outcome
Trainee and trainer pushes show a banner and a lock-screen notification on iOS and Android when permission is granted, including when the app is in the foreground (except the daily summary, which stays silent). In-app inbox still works. The PR records the root cause and any staging-config checks FitBud Tech must do.

## Context
- Firoz, 30 Nov 2026: notifications are inconsistent. Trainer on iOS sometimes gets a banner and a lock-screen notification, sometimes not. Trainee on iOS: none of the expected pushes arrived as banners; items appear inside the app, and a banner only sometimes appears when the app is opened. Android: no banner and no lock-screen notification; even with the app open, banners are inconsistent.
- This is an **Opus** task because the cause may span token registration, Expo / FCM / APNs config, Android channels, the foreground handler, and the API send path, and a wrong guess can ship a "fix" that does nothing on device.
- Overlap: TW-LAT TWL-M1 (mobile one-socket follow-up) is **not** this task. Do not change `AttentionTab` socket wiring. Inbox loading vs push delivery are separate; if realtime only refreshes the in-app list, say so, and still fix actual push delivery.
- Open PRs #640 (trainer web) and #641 (Maestro sign-in helper) do not own these files.

## Investigation (do this first, then fix what you can in this PR)
Work through the path in order. Write findings in `docs/qa/MFX-12/FINDINGS.md` (no tokens, no secrets, no tester emails).

1. **Permission and registration** (`register.ts`): when is `getExpoPushTokenAsync` called (sign-in, permission grant, foreground)? Are trainer and trainee both registered? Is a token sent to the API (`device_tokens` or equivalent) for both roles? Does a later session overwrite or drop the trainee token?
2. **Expo / EAS config** (`app.config.js`, `app.json`, EAS profiles): `projectId` present for `getExpoPushTokenAsync`; `expo-notifications` plugin; iOS `UIBackgroundModes` remote-notification if required; Android Google / FCM service references. **Do not read or print secret values** (FCM JSON, APNs .p8, Expo access tokens). Only name which config key or file is missing or mismatched.
3. **Android channels** (`androidChannels.ts`, API `expo-push.ts`): channel ids the API sends must match the ids the app creates (`ANDROID_CHANNEL_ID_BY_GROUP`). Importance HIGH for heads-up banners, except the daily summary (DEFAULT). A missing or renamed channel, or a send without `channelId`, would explain "nothing on Android."
4. **Foreground handler** (`foregroundHandler.ts`): it already returns `shouldShowBanner` / `shouldShowAlert` / `shouldShowList` true. Confirm it is installed once in `App.tsx` on both roles, and that iOS / Android still honour those flags on the Expo SDK this app uses (field names have changed across SDKs). A trainee-only missed install would match "only a banner when I open the app" if that is actually the in-app inbox, not a system banner.
5. **API send path** (`apps/api/src/lib/expo-push.ts` and the callers): are trainee events actually sent (or only written to the inbox)? Ticket / type mapping, sound, `channelId`, collapse keys, quiet hours, and receipt handling (`DeviceNotRegistered` should drop the token). First names only in generated copy (already a product rule).
6. **Role differences**: why trainer iOS sometimes works and trainee iOS never banners. Compare notification types, permission prompts, token platform (`ios` / `android`), and whether trainee builds omit a plugin.

## What FitBud Tech should check on staging (list in the PR, do not run remote commands)
Ask FitBud Tech, after this PR's findings, to confirm without pasting secret values:
- The staging Expo project id in the built app matches the EAS project that holds the staging credentials.
- Staging Android has an FCM / Google service account attached in EAS or the Firebase project used by the staging app (`com.thefitbud.mobile.staging`).
- Staging iOS has an APNs key attached for the staging bundle id, and the key id is the one EAS expects (do not print the .p8).
- The API worker has an Expo push access token configured for staging (name the env key only).
- A recent sample of Expo push receipts for a trainee token and a trainer token: delivered vs `DeviceNotRegistered` vs other errors (counts and error codes only, no payloads, no emails).

## Acceptance criteria
- [ ] `FINDINGS.md` names the root cause(s) with file paths, and lists any remaining config work for FitBud Tech.
- [ ] Code fixes that are justified by the findings are in this PR (registration timing, channel ids, handler flags, API send / channel / sound). No speculative rewrites.
- [ ] With permission granted, a trainer event and a trainee event each produce a lock-screen / banner notification on iOS and Android in the device run (or the findings explain a remaining config block and the PR does not claim it is fixed).
- [ ] Foreground: a non-summary push still presents a banner. Daily summary stays silent.
- [ ] In-app inbox still lists the same events. No raw errors, no secrets in logs or files.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Registration: both roles, permission granted, token posted to the API; a second call does not drop the token.
- Android: every push group the API can send has a channel id the app creates; importance matches D-W14-13.
- Foreground handler: banner/list true for a coach / reminder type; summary silent.
- API send: a trainee-facing type and a trainer-facing type both include `channelId` (Android) and are actually queued to Expo in unit tests (existing expo-push tests extended).

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainer | Trigger a known event (for example a trainee log) with the app backgrounded, then foregrounded | Banner and lock-screen notification; inbox row |
| iOS | Trainee Rahul | Trigger a known event (for example a coach review or reminder) | Banner and lock-screen notification, not only an in-app row |
| Android | Trainer and Trainee | Same, app backgrounded and opened | Banner / heads-up and a shade notification; inbox row |

If the device run still fails and findings point at staging credentials, report that and do not keep changing client code.


## Out of scope (all MFX-1 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX1-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build (build 8) is queued after the batch, not from this task.

