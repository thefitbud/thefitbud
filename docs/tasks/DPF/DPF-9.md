---
id: DPF-9
title: "Check-in Photos (optional) tiles: tapping Front / Side / Back opens Take photo / Choose from library and shows the photo"
batch: DPF
depends_on: [DPF-4]
lane: mobile
wave: 8
files_owned:
  - apps/mobile/src/trainee/CheckinScreen.tsx (the `photo_intent` branch of `FieldControl`, `:384-421`, and the review / sent wording "Photo noted", `:150`, `:1156`; DPF-4 holds this file first for the weight field)
  - apps/mobile/src/trainee/CheckinScreen*.test.tsx (the "photo tiles (D-MFX1-12 …)" block, `:342-358`)
  - apps/mobile/src/trainee/checkin/ (a new small photo-tile component and its helper, if the tile is split out)
  - apps/mobile/src/trainee/mealActions.ts (reuse only: `pickMealPhoto`, `prepareMealPhoto`, `uploadMealPhotoFile`; extract a shared picker helper only if needed, no meal behaviour change)
  - apps/mobile/app.config.js (only the camera / photos permission strings, and only if decision D-DPF-13 below is taken)
frames: []
model: sonnet
size: M
---
## Outcome
On the trainee check-in, tapping a Photos (optional) tile (Front, Side, Back) opens the native action sheet with **Take photo / Choose from library / Cancel**. After picking, the tile shows the photo's thumbnail with a small remove or replace option. The photo is saved to this check-in so the coach sees it in the check-in review. A denied permission shows friendly copy with a link to Settings. Photos stay optional. The tile copy is "Add photo" instead of "I'll add a photo".

## Context
Firoz, 10 Dec 2026, iOS staging build: the Photos (optional) tiles Front / Side / Back, which read "I'll add a photo", do nothing when tapped. No camera or gallery choice appears.

## Diagnosis (FitBud UI, 10 Dec 2026, `main` at `ac5e8bef`)
- **The tiles are "will add later" markers by an earlier decision, with no picker.** `CheckinScreen.tsx:384-421` renders `field.type === "photo_intent"`. `onPress` (`:400-403`) only toggles the answer between `""` and `"noted"` (`onChange(noted ? "" : "noted")`). The noted state shows a check and "Noted" (`:405-410`); the empty state shows the slot and "I'll add a photo" (`:414`). There is no camera or gallery call anywhere in the screen. So the tap is not failing silently; it does toggle to "Noted", which on a phone reads as "nothing happened" if the change is small.
- **The picker module is present and wired for meals.** `expo-image-picker` `~16.0.6` is in `apps/mobile/package.json:46`. `mealActions.ts:63-90` (`pickMealPhoto`) asks for the permission and opens the camera or library; `prepareMealPhoto` resizes to 1600 px JPEG; `uploadMealPhotoFile` (`:152-176`) uploads through `createUploadTarget` + `uploadMediaContent`. Nothing in `CheckinScreen.tsx` imports any of it.
- **Permissions are declared.** `app.config.js:126-138` configures the `expo-image-picker` plugin with `cameraPermission` and `photosPermission` (iOS `NSCameraUsageDescription` / `NSPhotoLibraryUsageDescription`) and `microphonePermission: false`. The wording is meal-specific: "FitBud uses the camera so you can add a photo of your meal for your coach." / "…a picture of your meal…". Android keeps CAMERA from the picker's manifest; the gallery uses the system photo picker with no permission.
- **The upload path for check-in photos exists at check-in level, not per slot.** The upload-target contract accepts `mediaType: "checkin_photo"` and `domainEntityType: "checkin"` + `domainEntityId` (`packages/contracts/src/progress.ts:27-32`, `:144-152`; stored at `apps/api/src/routes/files.ts:226-227`). The trainer review reads photos where `domainEntityType === "checkin"` and `domainEntityId === checkinId` (`apps/mobile/src/trainer/checkinReview/Photos.tsx:16-26`; API `checkins.ts:2026-2033`). The check-in has an id while it is being filled (`CheckinScreen.tsx:622`, `:645`). What does not exist is a slot (front / side / back) on the media asset: that is the parked F-MFX1-3 "slot-to-asset link".
- **Why the tiles say "Noted":** D-MFX1-12 (MFX-6c) said: if no check-in photo upload path exists, build the honest "I'll add a photo" / "Noted" control. The test `CheckinScreen.v3.test.tsx:342-358` pins that ("never claims a picture", `queryByText("Add photo")` is null). The upload path above now exists at check-in level, so this task replaces D-MFX1-12 for these tiles (D-DPF-12).

## Design (FitBud UI, 10 Dec 2026)
- **D-DPF-12:** a Photos tile takes a real photo. Tap → native action sheet **Take photo / Choose from library / Cancel** (iOS `ActionSheetIOS`; Android a native-style dialog or bottom sheet with the same three options; reuse `MealPhotoSheet` only if it can carry the "Choose from library" wording). After picking: the tile shows the thumbnail (cover-cropped, rounded like the tile) with the slot name, and a small ✕ to remove; tapping the thumbnail offers Replace / Remove. The answer stored for the field stays the existing `"noted"` string when a photo is on the tile (cleared when removed), so no contract change. Upload the photo with the existing files flow as `mediaType: "checkin_photo"`, `domainEntityType: "checkin"`, `domainEntityId: <this check-in id>`, reusing the meal photo resize and upload helpers. Photos stay optional: no photo never blocks Next or Send.
- **D-DPF-12a (slot):** the coach sees the check-in's photos without a Front / Side / Back label, because there is no slot on the media asset. Do not invent one. Per-slot labels on the coach side stay parked as F-MFX1-3.
- **D-DPF-13 (permission copy, needs a new build):** broaden the two iOS usage strings to "…add a photo for your coach." (drop "of your meal"). This changes the native Info.plist, so it needs a new build. If it is skipped, say so in the PR.
- **Denied permission:** friendly copy inline under the tiles, e.g. "FitBud can't use the camera. Allow it in your phone's settings, or choose from your library." with **Open Settings** (`Linking.openSettings`, as `ReminderSetupScreen.tsx:230`). Never a raw error or code; unexpected failures go to Sentry with "Couldn't add that photo. Try again." on screen.
- **Copy:** empty tile "Add photo" (was "I'll add a photo"); accessibility label "<Slot> photo: Add photo" / "<Slot> photo: Added". Review and sent states: "Photo added" instead of "Photo noted" (`:150`, `:1156`) when a photo is on the tile.

## Acceptance criteria
- [ ] Tapping Front, Side or Back opens Take photo / Choose from library / Cancel on iOS and Android.
- [ ] After picking, that tile shows the thumbnail with remove; replace works; removing clears the tile and the answer.
- [ ] The photo is uploaded and linked to this check-in, and the coach's check-in review shows it in Photos (check on staging after the build).
- [ ] Denied camera or library permission: friendly copy + Open Settings, no raw error.
- [ ] Offline: the photo is kept on the phone and sent when back online, or, if that needs a new queue, the tile says it will send later; record which.
- [ ] Photos optional: Send works with none, one or three photos.
- [ ] Copy "Add photo"; no "I'll add a photo" left on the screen.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; the D-MFX1-12 photo-tile test is rewritten for the new behaviour.
- [ ] No API or `packages/contracts` change.

## Device run
Native change only if D-DPF-13 is taken (permission strings); `expo-image-picker` is already in the build, so the picker itself needs no new native module. Either way it needs a **manual check by FitBud UI / Firoz** on iOS and Android, because Maestro cannot drive the system camera or photo picker: tap each tile, take a photo, choose from library, cancel, deny a permission, remove, replace, then send the check-in and check the coach's review.
Flows for "ready for device run": `launch`, `flows/v3/F11*.yaml` (the check-in flow; it leaves photos alone).
