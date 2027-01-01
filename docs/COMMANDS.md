# FitBud commands

Every command you need to run, test and release FitBud, in order, with the folder to run it in.

**How to read this file**

- **Folder** says where to run the command. "Repo root" is the `thefitbud` folder you cloned.
- One box is one step. Run the boxes in a section from top to bottom.
- ⚠️ marks a command that changes staging or production.
- Commands work the same on macOS, Linux and Windows unless a Windows version is shown.

**Contents**

1. [The three parts and the three places they run](#1-the-three-parts-and-the-three-places-they-run)
2. [First-time setup on a new computer](#2-first-time-setup-on-a-new-computer)
3. [After you pull code, or when packages changed](#3-after-you-pull-code-or-when-packages-changed)
4. [API](#4-api)
5. [Web app](#5-web-app)
6. [Mobile app](#6-mobile-app)
7. [Full release, start to finish](#7-full-release-start-to-finish)
8. [Checks and tests](#8-checks-and-tests)
9. [When something goes wrong](#9-when-something-goes-wrong)
10. [One-time setup and rare jobs](#10-one-time-setup-and-rare-jobs)

---

## 1. The three parts and the three places they run

| Part | Folder | Local (your computer) | Staging (testing) | Production (real users) |
|---|---|---|---|---|
| **API** | `apps/api` | `http://127.0.0.1:8787` | `https://api-staging.thefitbud.com` | `https://api.thefitbud.com` |
| **Web app** (trainers) | `apps/trainer-web` | `http://127.0.0.1:5173` | `https://app-staging.thefitbud.com` | `https://app.thefitbud.com` |
| **Mobile app** (trainers and clients) | `apps/mobile` | Development build on your phone, loading code from your computer | "FitBud Staging" on TestFlight and Play internal testing | "FitBud" on TestFlight and Play |

- The web and mobile apps both need an API. Start the API first when you work locally.
- Local has its own database with demo people. Sign in with `rahul.coach@demo.fitbud.test` and the password `FitBud-demo-2026`. [All demo accounts](LOCAL_TESTING.md#demo-accounts).
- Staging and production use real accounts. Demo accounts do not work there.

---

## 2. First-time setup on a new computer

You need **Node 22.23 or newer** and **Git**.

**Step 1. Turn on pnpm** (the package manager). Folder: any.

```bash
corepack enable
```

```bash
corepack prepare pnpm@9.15.4 --activate
```

**Step 2. Install all packages** for all three parts. Folder: repo root.

```bash
pnpm install
```

**Step 3. Create the local API settings file** (`apps/api/.dev.vars`). Folder: repo root.

```bash
pnpm setup:local
```

**Step 4. Create the local database** with the food and exercise library and the demo people. Folder: repo root. The API must not be running.

```bash
pnpm db:reset
```

**Step 5. Load the exercise drawings** into local storage. Once per computer. Folder: repo root.

```bash
pnpm --filter @fitbud/api media:upload-exercises --target local
```

**Step 6. Only if you will deploy or make mobile builds:** install the Expo build tool and sign in to Expo and Cloudflare.

Folder: any.

```bash
npm install -g eas-cli
```

```bash
eas login
```

Folder: `apps/api`.

```bash
pnpm exec wrangler login
```

---

## 3. After you pull code, or when packages changed

Do this every time you pull or switch branch. Folder: repo root.

**Step 1. Get the latest code.**

```bash
git pull
```

**Step 2. Install new or changed packages.** Quick when nothing changed.

```bash
pnpm install
```

**Step 3. Rebuild our shared packages** (`packages/*`). The apps read the built copy, and `git pull` does not rebuild it.

```bash
pnpm build:packages
```

**Step 4. Update the local database** if there are new migrations. Safe to run every time.

```bash
pnpm db:migrate:local
```

Then start what you need again (sections 4 to 6).

**What changed decides what else you need:**

| What changed | What to do |
|---|---|
| Only screens or API code | Steps 1 to 4, then start again |
| `package.json` or `pnpm-lock.yaml` | Steps 1 to 4 (step 2 is the important one) |
| The food or exercise library (`apps/api/seed/library`) | Stop the API, then `pnpm db:reset` |
| Demo data looks old or broken | `pnpm db:reseed` (demo people only, a few seconds, the API can stay on) |
| Local database is broken | Stop the API, then `pnpm db:reset` |
| A mobile package with native code, `apps/mobile/app.json`, `app.config.js`, `plugins/` or `targets/` | Steps 1 to 4, then a **new development build** ([section 6.1](#61-mobile-local)) |

**To add a new package yourself** (folder: repo root), use the line for the part that needs it, with the real package name:

```bash
pnpm --filter @fitbud/api add PACKAGE_NAME
```

```bash
pnpm --filter @fitbud/trainer-web add PACKAGE_NAME
```

```bash
pnpm --filter @fitbud/mobile exec expo install PACKAGE_NAME
```

The mobile line uses `expo install` because it picks the version that fits our Expo version. Commit both `package.json` and `pnpm-lock.yaml`.

---

## 4. API

### 4.1 API: local

Folder: repo root. Keep this terminal open. Stop it with `Ctrl + C`.

```bash
pnpm api
```

- Runs at `http://127.0.0.1:8787`, always with your local database.
- If it asks about "local traces", press Enter.
- Check it: open `http://127.0.0.1:8787/health`.
- API reference: `http://127.0.0.1:8787/docs`.
- Sign-in codes and emails are not really sent. Read them at `http://127.0.0.1:8787/dev/mail`.

Want everything in one terminal? This starts the API, web and mobile together:

```bash
pnpm dev
```

### 4.2 API: staging

Folder: repo root, on an up-to-date `main` ([section 3](#3-after-you-pull-code-or-when-packages-changed)). Without `--yes`, these commands only print what they would do and stop.

**Step 1. ⚠️ Update the staging database.**

```bash
pnpm --filter @fitbud/api db:migrate:staging --yes
```

**Step 2. ⚠️ Update the food and exercise library.** Only needed when the library changed; safe to run again.

```bash
pnpm --filter @fitbud/api seed:library:staging --yes
```

**Step 3. Practise the deploy.** Uploads nothing.

```bash
pnpm --filter @fitbud/api deploy:staging --dry-run
```

**Step 4. ⚠️ Deploy the API.**

```bash
pnpm --filter @fitbud/api deploy:staging --yes
```

**Step 5. Check it.** Open `https://api-staging.thefitbud.com/health`. `status` must be `ok`, and `release` must be the commit you deployed. Compare it with:

```bash
git rev-parse HEAD
```

### 4.3 API: production

Same steps, real users. Do this only after staging works. Folder: repo root, on an up-to-date `main`.

**Step 1. ⚠️ Update the production database.**

```bash
pnpm --filter @fitbud/api db:migrate:production --yes
```

**Step 2. ⚠️ Update the food and exercise library**, only when it changed.

```bash
pnpm --filter @fitbud/api seed:library:production --yes
```

**Step 3. Practise the deploy.** Uploads nothing.

```bash
pnpm --filter @fitbud/api deploy:production --dry-run
```

**Step 4. ⚠️ Deploy the API.** It first checks that the legal pages are ready to publish, and stops if they are not.

```bash
pnpm --filter @fitbud/api deploy:production --yes
```

**Step 5. Check it.** Open `https://api.thefitbud.com/health`.

### 4.4 API: watch live logs

Folder: `apps/api`. Stop with `Ctrl + C`.

```bash
pnpm exec wrangler tail --env staging
```

```bash
pnpm exec wrangler tail --env production
```

---

## 5. Web app

### 5.1 Web: local

**With your local API (the normal way).** Folder: repo root. Start the API first (`pnpm api`), then in a second terminal:

```bash
pnpm web
```

Open `http://127.0.0.1:5173` and sign in with a demo account. If that port is busy, use the address it prints.

**With the staging API.** ⚠️ Your local screens, staging data: what you save is saved on staging. `pnpm api` is not needed. Sign in with a real staging account, in Chrome or Edge (Safari may not keep you signed in on a local address).

macOS or Linux:

```bash
FITBUD_API_URL=https://api-staging.thefitbud.com pnpm web
```

Windows PowerShell:

```powershell
$env:FITBUD_API_URL = "https://api-staging.thefitbud.com"; pnpm web
```

**With the production API.** ⚠️ Anything you save changes real people's data. Use it to look at a problem, not to test.

macOS or Linux:

```bash
FITBUD_API_URL=https://api.thefitbud.com pnpm web
```

Windows PowerShell:

```powershell
$env:FITBUD_API_URL = "https://api.thefitbud.com"; pnpm web
```

On Windows the setting stays until you close that terminal. To go back to your local API in the same terminal:

```powershell
Remove-Item Env:FITBUD_API_URL
```

### 5.2 Web: staging

Deploy the API first ([section 4.2](#42-api-staging)). Folder: repo root, on an up-to-date `main`.

**Step 1. ⚠️ Build and deploy the web app.** This one has no `--yes`: it deploys as soon as you run it.

```bash
pnpm --filter @fitbud/trainer-web deploy:staging
```

**Step 2. Check it.** Open `https://app-staging.thefitbud.com`, sign in and open a client.

### 5.3 Web: production

Deploy the production API first ([section 4.3](#43-api-production)). Folder: repo root, on an up-to-date `main`.

**Step 1. ⚠️ Build and deploy the web app.** No `--yes` here either. It stops if the legal pages are not ready to publish.

```bash
pnpm --filter @fitbud/trainer-web deploy:production
```

**Step 2. Check it.** Open `https://app.thefitbud.com`, sign in and open a client.

---

## 6. Mobile app

### Expo Go will not open this app

Expo Go from the App Store or Play Store only runs projects on the newest Expo version ([Expo's explanation](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)). FitBud is on Expo 52, and it has its own native parts (steps, Live Activity) that Expo Go does not contain.

Use a **development build** instead. It works the same way: you install it once, scan the QR code, and your code changes show on the phone straight away.

### The four kinds of mobile build

| Build | What it is for | App name | API | How it gets on the phone |
|---|---|---|---|---|
| `development` | Daily coding | FitBud Staging | The one you choose when you start `pnpm mobile` | Link or QR code from Expo |
| `preview` | Sharing a staging build quickly, without the stores | FitBud Staging | Staging | Link or QR code from Expo |
| `staging-store` | Staging testers | FitBud Staging | Staging | TestFlight, Play internal testing |
| `production` | Real users | FitBud | Production | TestFlight, then the App Store; Play |

The first three share one app identity, so a phone holds only one of them at a time. "FitBud" (production) can sit next to it.

### 6.1 Mobile: local

**Step 1. Get a development build on your phone.** Needed once, and again only when native parts change ([table in section 3](#3-after-you-pull-code-or-when-packages-changed)). Folder: `apps/mobile`.

iPhone only, once per phone: register the phone, then open the link it gives you on the phone.

```bash
eas device:create
```

Build for iPhone:

```bash
eas build --profile development --platform ios
```

Build for Android:

```bash
eas build --profile development --platform android
```

When it finishes, open the link or QR code on the phone and install. On iPhone, also turn on **Settings → Privacy & Security → Developer Mode**.

**Step 2. Start the API.** Folder: repo root. Skip this if you will use the staging API.

```bash
pnpm api
```

**Step 3. Start the mobile app** in a second terminal. Folder: repo root. Pick one:

*With your local API.* The phone and the computer must be on the same Wi-Fi. If you used staging or production last time, add `--clear`.

```bash
pnpm mobile
```

*With the staging API.* ⚠️ What you save is saved on staging. macOS or Linux:

```bash
EXPO_PUBLIC_API_BASE_URL=https://api-staging.thefitbud.com pnpm mobile --clear
```

*With the staging API.* ⚠️ Windows PowerShell:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = "https://api-staging.thefitbud.com"; pnpm mobile --clear
```

*With the production API.* ⚠️ Anything you save changes real people's data. macOS or Linux:

```bash
EXPO_PUBLIC_API_BASE_URL=https://api.thefitbud.com pnpm mobile --clear
```

*With the production API.* ⚠️ Windows PowerShell:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = "https://api.thefitbud.com"; pnpm mobile --clear
```

Use `--clear` every time you switch API, or the app may keep the old address. On Windows, go back to your local API with:

```powershell
Remove-Item Env:EXPO_PUBLIC_API_BASE_URL
```

**Step 4. Open it on the phone.** Open the "FitBud Staging" development build and choose your computer, or scan the QR code in the terminal.

**No phone at hand?**

Quick look in a browser (phone features such as steps and notifications do not work there). Folder: repo root.

```bash
pnpm mobile --web
```

Android emulator, built on your computer. Needs Android Studio. Folder: repo root, after `pnpm build:packages`.

```bash
pnpm --filter @fitbud/mobile android
```

iPhone simulator, built on your computer. Needs a Mac with Xcode. Folder: repo root, after `pnpm build:packages`.

```bash
pnpm --filter @fitbud/mobile ios
```

### 6.2 Mobile: staging (TestFlight and Play internal testing)

Deploy the staging API first ([section 4.2](#42-api-staging)), so the new app does not call something that is not there yet. Be on an up-to-date `main`. Folder: `apps/mobile`.

**Step 1. Build.** Takes a while in Expo's cloud; follow it on expo.dev. Build numbers go up by themselves.

```bash
eas build --profile staging-store --platform ios
```

```bash
eas build --profile staging-store --platform android
```

**Step 2. ⚠️ Send to the stores**, after both builds show as finished. The very first Android build of a new Play app must be uploaded by hand in Play Console; after that, the Android command works.

```bash
eas submit --profile staging-store --platform ios --latest
```

```bash
eas submit --profile staging-store --platform android --latest
```

**Step 3. Give it to testers.**

- iPhone: App Store Connect → FitBud Coach Staging → TestFlight → add the build to your testers.
- Android: Play Console → the staging app → Internal testing. The build arrives as a **draft**; open it and roll it out.

Only want to share a build by link, without the stores?

```bash
eas build --profile preview --platform android
```

```bash
eas build --profile preview --platform ios
```

More detail: [mobile-distribution.md](runbooks/mobile-distribution.md).

### 6.3 Mobile: production (App Store and Play Store)

Deploy the production API and web first ([4.3](#43-api-production), [5.3](#53-web-production)). Be on an up-to-date `main`. Folder: `apps/mobile`.

**Step 1. Build.**

```bash
eas build --profile production --platform ios
```

```bash
eas build --profile production --platform android
```

**Step 2. Tell the submit command two things.** The Apple team ID is on the Apple Developer site under Membership. The Google key is a file you download once and keep **outside** the repo; give its full path.

macOS or Linux:

```bash
export APPLE_TEAM_ID="YOUR_TEAM_ID"
```

```bash
export GOOGLE_SERVICE_ACCOUNT_KEY_PATH="/full/path/outside/the/repo/google-play-key.json"
```

Windows PowerShell:

```powershell
$env:APPLE_TEAM_ID = "YOUR_TEAM_ID"
```

```powershell
$env:GOOGLE_SERVICE_ACCOUNT_KEY_PATH = "C:\full\path\outside\the\repo\google-play-key.json"
```

**Step 3. ⚠️ Send to the stores**, after both builds show as finished.

```bash
eas submit --profile production --platform ios --latest
```

```bash
eas submit --profile production --platform android --latest
```

**Step 4. Release it in the store consoles.** No command makes the app public.

- iPhone: the build lands in TestFlight. Going live means sending it for review in App Store Connect.
- Android: the build lands in internal testing. Promote it in Play Console.
- The current plan is a closed beta: TestFlight and Play **closed testing** only. Store forms and the checks before each step are in [store-release.md](runbooks/store-release.md).

---

## 7. Full release, start to finish

Always in this order, because the apps depend on the API. Do the whole staging column, test it, then the production column.

| Step | Folder | Staging | Production |
|---|---|---|---|
| 1. Latest code | Repo root | `git checkout main`, then `git pull` | same |
| 2. Packages | Repo root | `pnpm install`, then `pnpm build:packages` | same |
| ⚠️ 3. Database | Repo root | `pnpm --filter @fitbud/api db:migrate:staging --yes` | `pnpm --filter @fitbud/api db:migrate:production --yes` |
| ⚠️ 4. Library, if it changed | Repo root | `pnpm --filter @fitbud/api seed:library:staging --yes` | `pnpm --filter @fitbud/api seed:library:production --yes` |
| ⚠️ 5. API | Repo root | `pnpm --filter @fitbud/api deploy:staging --yes` | `pnpm --filter @fitbud/api deploy:production --yes` |
| ⚠️ 6. Web | Repo root | `pnpm --filter @fitbud/trainer-web deploy:staging` | `pnpm --filter @fitbud/trainer-web deploy:production` |
| 7. Check | Browser | `/health` on the API, then sign in on the web app | same |
| 8. Mobile build, if the app changed | `apps/mobile` | `eas build --profile staging-store --platform ios` (and `android`) | `eas build --profile production --platform ios` (and `android`) |
| ⚠️ 9. Mobile submit | `apps/mobile` | `eas submit --profile staging-store --platform ios --latest` (and `android`) | `eas submit --profile production --platform ios --latest` (and `android`) |

- An API or web change is live as soon as it is deployed. A mobile change always needs a new build, because the code is packed inside the app.
- When Apple stops accepting new builds for the current app version, raise `version` in `apps/mobile/app.json` (for example `0.1.0` to `0.1.1`) and build again.

---

## 8. Checks and tests

Folder: repo root. Run `pnpm build:packages` first.

| Command | What it does |
|---|---|
| `pnpm lint` | Code style and our own rules |
| `pnpm typecheck` | Type errors in all parts |
| `pnpm test` | All unit tests |
| `pnpm affected` | The three above, only for what changed in the last commit |
| `pnpm --filter @fitbud/mobile test` | Mobile tests only |
| `pnpm --filter @fitbud/trainer-web test` | Web tests only |
| `pnpm --filter @fitbud/api test` | API tests only |

**Browser tests for the web app.** ⚠️ They reset your **local** database. Install the test browser once. Folder: `apps/trainer-web`.

```bash
pnpm exec playwright install chromium
```

Then, macOS or Linux:

```bash
FITBUD_API_PORT=8788 FITBUD_WEB_PORT=5174 pnpm test:e2e
```

Windows PowerShell:

```powershell
$env:FITBUD_API_PORT = "8788"; $env:FITBUD_WEB_PORT = "5174"; pnpm test:e2e
```

---

## 9. When something goes wrong

| What you see | What to do |
|---|---|
| `No matching export`, or the app and API disagree after a pull | `pnpm build:packages` in the repo root, then start again |
| A package cannot be found | `pnpm install` in the repo root |
| `db:reset` says something is listening on port 8787 | Stop the API (`Ctrl + C`), then run it again |
| Port 8787 or 5173 is already in use | Another copy is running. Stop that terminal |
| An error about FTS5 or SQLite | Your Node is too old. `node -v` must show 22.23 or newer |
| Demo sign-in fails on staging or production | Expected. Demo accounts are local only |
| Expo Go shows an error | Expo Go cannot run this app. Install the development build ([6.1](#61-mobile-local)) |
| The phone cannot find your computer | Same Wi-Fi on both, and allow ports 8787 and 8081 through the firewall. Or use the tunnel (below) |
| The phone app talks to the wrong API | Start again with `pnpm mobile --clear` |
| A deploy broke staging or production | Cloudflare dashboard → Workers & Pages → the Worker → Deployments → previous version → Rollback. This does not undo database migrations |
| A database migration or script damaged data | Stop and follow [d1-restore.md](runbooks/d1-restore.md) |

Tunnel, when the phone cannot reach your computer over Wi-Fi. It carries the app code only, so use it with the staging API. The first time, it asks to install a small helper (`@expo/ngrok`); say yes. Folder: repo root.

macOS or Linux:

```bash
EXPO_PUBLIC_API_BASE_URL=https://api-staging.thefitbud.com pnpm mobile --tunnel --clear
```

Windows PowerShell:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = "https://api-staging.thefitbud.com"; pnpm mobile --tunnel --clear
```

---

## 10. One-time setup and rare jobs

These have their own guides:

| Job | Guide |
|---|---|
| Create the Cloudflare, Firebase and email accounts and secrets for staging or production | [staging-setup.md](runbooks/staging-setup.md) |
| Domains, first deploy and the full check list after a deploy | [trainer-web-deploy.md](runbooks/trainer-web-deploy.md) |
| First development build, Apple and Firebase files | [physical-device.md](runbooks/physical-device.md) |
| Staging app on TestFlight and Play | [mobile-distribution.md](runbooks/mobile-distribution.md) |
| Production app, store forms and review | [store-release.md](runbooks/store-release.md) |
| Put a database back to an earlier time | [d1-restore.md](runbooks/d1-restore.md) |
| Demo accounts and walkthroughs | [LOCAL_TESTING.md](LOCAL_TESTING.md) |

**Which Cloudflare account am I signed in to?** Folder: `apps/api`.

```bash
pnpm exec wrangler whoami
```

**Which Expo account am I signed in to?** Folder: any.

```bash
eas whoami
```

**Set an API secret.** ⚠️ It asks for the value; never type the value in the command, a file or a chat. Folder: `apps/api`. Use the real secret name, and `production` instead of `staging` when you mean production.

```bash
pnpm exec wrangler secret put SECRET_NAME --env staging
```

**Load the exercise drawings** into staging or production storage. ⚠️ Once per place. Folder: repo root.

```bash
pnpm --filter @fitbud/api media:upload-exercises --target staging --yes
```

```bash
pnpm --filter @fitbud/api media:upload-exercises --target production --yes
```
