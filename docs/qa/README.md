# QA reports

Every QA report lives here, so cloud agents can read it. The old `/workspace/qa/` folder existed only on one machine.

- **Name:** `QA-<ID or PR>.md`, e.g. `QA-PR37-round2.md`, `QA-AU1.md`.
- **Screenshots** for a task go in `docs/qa/<ID>/`, e.g. `docs/qa/BT3/privacy-1440x900.png`.
- **Specs** that cite a report must link the file here, never `/workspace/...`.

## Index

| Report | Task / PR | Verdict | Date |
|---|---|---|---|
| [QA-I2b.md](QA-I2b.md) | I2b foods library 2026.10.9 | PASS (numbers) | 31 Oct 2026 |
| [QA-I2c.md](QA-I2c.md) | I2c exercise base 2026.10.21-v3 | PASS (numbers) | 31 Oct 2026 |
| [AB2/QA-AB2.md](AB2/QA-AB2.md) | AB2 Android crash on invalid `accessibilityRole` | PASS (automated) | 2 Nov 2026 |
| [QA-BT5.md](QA-BT5.md) | BT5 beta dress-rehearsal checklist (runs in W13) | Checklist (not yet run) | 4 Nov 2026 |
| [QA-Z6-2c.md](QA-Z6-2c.md) | Z6-2c check-in screens send and show only real answers; web Configure pins the default global form | PARTIAL by design (answers match; layout gaps are out of scope) | 7 Nov 2026 |
| [Z12-41/README.md](Z12-41/README.md) | Z12-41 offline sync: root cause of finding 2, checks, Expo-web grades | PASS on behaviour (device run 43718038556 green on iOS and Android, light and dark); TR-19a and TR-19b graded CLOSE, with two approved departures; TR-19b not run on a device | 15 Nov 2026 |
| [QA-nightly-device-handoff.md](QA-nightly-device-handoff.md) | QA nightly fix, device smoke on mobile PRs, F10/F01/check-in journeys, bug and release procedure: status and next steps | Handoff (M1 code merged, staging not yet re-verified; #636 merged; #632 and #637 closed with branches kept) | 30 Nov 2026 |
| [F-MFX1-2/README.md](F-MFX1-2/README.md) | F-MFX1-2 Resolve several on mobile: decisions and Expo-web captures | PASS on Expo web; no mobile frame exists; no device run | 26 Dec 2026 |
| [F-MFX1-5/README.md](F-MFX1-5/README.md) | F-MFX1-5 Intake review and first coaching setup on mobile: decisions and Expo-web captures | PASS on Expo web; no mobile frame exists; no device run | 26 Dec 2026 |
| [F-MFX1-6/README.md](F-MFX1-6/README.md) | F-MFX1-6 Add client on mobile: decisions and Expo-web captures | PASS on Expo web; no mobile frame exists beyond the prototype's button; no device run | 26 Dec 2026 |
| [AGREE-2/](AGREE-2/), [AGREE-3/](AGREE-3/) | AGREE read the terms and agree: web and Expo-web captures ([task](../tasks/AGREE/README.md)) | PASS on web and Expo web; no locked frame exists; no device run | 27 Dec 2026 |
| [F-MFX1-7/README.md](F-MFX1-7/README.md) | F-MFX1-7 A steps on past days: choices and Expo-web captures | PASS on Expo web; no mobile frame exists; no device run | 27 Dec 2026 |
| [F-MFX1-7/README.md](F-MFX1-7/README.md#part-c--charts-in-progress) | F-MFX1-7 C workout and steps charts in the client's Progress: choices and Expo-web captures | PASS on Expo web; coach's page identical before and after; no device run | 27 Dec 2026 |
| [F-MFX1-8/README.md](F-MFX1-8/README.md) | F-MFX1-8 Delete account for both roles and End coaching on mobile: decisions and Expo-web captures | PASS on Expo web; no mobile frame exists for the coach; no device run | 29 Dec 2026 |
| [F-MFX1-9/README.md](F-MFX1-9/README.md) | F-MFX1-9 AI connections on trainer mobile: decisions and Expo-web captures | PASS on Expo web; no mobile frame exists; no device run | 29 Dec 2026 |
| [F-MFX1-10/README.md](F-MFX1-10/README.md) | F-MFX1-10 Motion: the eight animations, frame by frame | PASS on Expo web; no device run | 29 Dec 2026 |
| [F-MFX1-11/README.md](F-MFX1-11/README.md) | F-MFX1-11 Joining from an invite: decisions and Expo-web captures | PASS on Expo web; no device run | 29 Dec 2026 |
| [F-MFX1-12/README.md](F-MFX1-12/README.md) | F-MFX1-12 Fixes from the device test: decisions and Expo-web captures | PASS on Expo web; no device run | 30 Dec 2026 |
| [F-MFX1-13/README.md](F-MFX1-13/README.md) | F-MFX1-13 One active coach at a time, and the nightly Android flows after the restyle | PASS on Expo web; Android run on the pull request | 30 Dec 2026 |
| [F-MFX1-14/README.md](F-MFX1-14/README.md) | F-MFX1-14 The phone app in navy-black, white and coral: Expo-web captures of every main screen, light and dark | PASS on Expo web; no device run | 1 Jan 2027 |
| (add rows as reports land) | | | |
