// The device journeys (owner's milestone 3): three user journeys that must prove the
// state they leave on the server, not only what the screen shows. Each journey is one
// ordered group of Maestro flows under apps/mobile/.maestro/device/journeys/, with a
// fixture made before its first flow and an API check after its last (journey.mjs).
//
// Dispatch all of them with the tag `journeys` (device.yml `flows=launch,journeys`), or
// one with its own tag (`journey-f10`). Whenever a journey is selected, the run summary
// lists it as EXPECTED for each platform and theme, and the gate fails unless it was
// EXECUTED and passed (gate-summary.mjs).
export const JOURNEY_TAG = "journeys";

export const JOURNEYS = [
  {
    id: "F01",
    tag: "journey-f01",
    title: "F01 intake: fresh invite → intake saved in progress → submitted → waiting for review",
    flows: ["device/journeys/F01-1-intake-progress.yaml", "device/journeys/F01-2-intake-submit.yaml"],
    // After this flow passes, journey.mjs checkpoint reads the intake from the API before
    // the next flow runs (verify.mjs verifyIntakeDraft).
    checkpoints: { "device/journeys/F01-1-intake-progress.yaml": "intake-draft" },
  },
  {
    id: "F10",
    tag: "journey-f10",
    title: "F10 offline logging: exact weight and waist logged offline, app killed, reconnect → saved once",
    flows: [
      "device/journeys/F10-1-online.yaml",
      "device/journeys/F10-2-offline.yaml",
      "device/journeys/F10-3-reconnect.yaml",
    ],
  },
  {
    id: "F11",
    tag: "journey-f11",
    title: "F11 weekly check-in: trainee sends → trainer reviews that one → trainee sees it reviewed",
    flows: [
      "device/journeys/F11-1-trainee-sends.yaml",
      "device/journeys/F11-2-trainer-reviews.yaml",
      "device/journeys/F11-3-trainee-sees-review.yaml",
    ],
  },
];

export function journeyById(id) {
  return JOURNEYS.find((j) => j.id === id) ?? null;
}
