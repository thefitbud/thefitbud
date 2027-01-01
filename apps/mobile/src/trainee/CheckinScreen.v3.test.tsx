/**
 * Check-in measurements (Z9-8, frames 14 and 14c): only the measurements the
 * trainer picked, each with its last stored value and a number input, and the
 * four 1-5 ratings. DOM-shaped harness (react-native-web + happy-dom): proves
 * copy, labels and values, not layout; the visual check is the authority there.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkinFormVersionSchema,
  checkinSchema,
  coachingRelationshipSchema,
} from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";
import {
  cleanMeasureInput,
  lastValuesByType,
  measureProblem,
} from "./checkin/MeasureRow";
import { enqueueAndPush } from "../sync/actions";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

const RELATIONSHIP_ID = "1b65e3ad-84cf-4fe1-a546-0d62656c2c79";
const relationship = coachingRelationshipSchema.parse({
  id: RELATIONSHIP_ID,
  trainerUserId: "a00ed048-8bac-4010-b641-dd888c8a8730",
  traineeUserId: "a0a69e20-297d-4101-a5e2-ecce9b8491cb",
  status: "active",
  onboardingStatus: "coaching_ready",
  invitationId: null,
  startedAt: "2026-09-01T06:30:00.000Z",
  endedAt: null,
  createdAt: "2026-09-01T06:30:00.000Z",
  updatedAt: "2026-11-01T06:30:00.000Z",
  trainerDisplayName: "Rahul Verma",
});

const FORM_ID = "6d0f2a64-3c1b-4f6e-9a10-7b6f4e0c1d11";
const form = checkinFormVersionSchema.parse({
  id: FORM_ID,
  templateId: "2a9d5f10-7c3e-4b18-8d44-0e5b1c7a9f22",
  key: "rahul-weekly",
  version: 2,
  scope: "trainer",
  createdAt: "2026-10-20T06:30:00.000Z",
  fields: [
    { id: "weight", key: "weight", type: "measurement", measurementType: "body_weight_kg", label: "Weight", required: false },
    { id: "waist", key: "waist", type: "measurement", measurementType: "waist_cm", label: "Waist", required: false, helpText: "At the navel" },
    { id: "hips", key: "hips", type: "measurement", measurementType: "hip_cm", label: "Hip", required: false },
    { id: "arm", key: "arm", type: "measurement", measurementType: "other", unit: "cm", label: "Arm", required: false },
    { id: "energy", key: "energy", type: "scale_1_5", label: "Energy", required: false },
    { id: "sleep", key: "sleep_quality", type: "scale_1_5", label: "Sleep quality", required: false },
    { id: "stress", key: "stress", type: "scale_1_5", label: "Stress", required: false },
    { id: "hunger", key: "hunger", type: "scale_1_5", label: "Hunger", required: false },
  ],
});

const checkin = checkinSchema.parse({
  id: "9c1e7b30-5d2a-4a8f-b6c4-3e0f8d7a2b55",
  coachingRelationshipId: RELATIONSHIP_ID,
  checkinScheduleId: null,
  localDate: "2026-10-23",
  windowStartsAt: "2026-10-23T00:00:00.000Z",
  windowEndsAt: "2026-10-23T18:29:00.000Z",
  recordStatus: "draft",
  recordVersion: 0,
  definitionVersion: 1,
  checkinFormVersionId: FORM_ID,
  answers: null,
  submittedAt: null,
  status: "due",
  review: null,
  createdAt: "2026-10-16T06:30:00.000Z",
  updatedAt: "2026-10-16T06:30:00.000Z",
});

const api = {
  getCheckin: vi.fn(async () => checkin),
  getProgressMetrics: vi.fn(async () => ({
    series: [
      {
        key: "arm",
        unit: "cm",
        points: [
          { localDate: "2026-10-02", value: 33.5, checkinId: null },
          { localDate: "2026-10-09", value: 34, checkinId: null },
        ],
      },
    ],
  })),
  getCheckinForm: vi.fn(async () => form),
  getProgressSummary: vi.fn(async () => ({
    measurements: [
      { type: "waist_cm", value: 96, unit: "cm", observedAt: "2026-10-02T06:30:00.000Z" },
      { type: "waist_cm", value: 94, unit: "cm", observedAt: "2026-10-09T06:30:00.000Z" },
      { type: "hip_cm", value: 102, unit: "cm", observedAt: "2026-10-09T06:30:00.000Z" },
      { type: "other", value: 34, unit: "cm", observedAt: "2026-10-09T06:30:00.000Z" },
    ],
  })),
};
const auth = mockAuth({ api, me: { timezone: "Asia/Kolkata" } });
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));
const outboxRows: Array<{ operation: string; recordId: string; status: string }> = [];
const syncEngine = {
  pushNow: vi.fn(),
  enqueue: vi.fn(),
  store: { listOutbox: vi.fn(async () => outboxRows) },
};
vi.mock("../sync/SyncProvider", () => ({ useSyncEngine: () => syncEngine }));
vi.mock("../sync/actions", () => ({ enqueueAndPush: vi.fn(async () => ({})) }));

const photo = vi.hoisted(() => ({ pick: vi.fn(), prepare: vi.fn(), upload: vi.fn() }));
vi.mock("./mealActions", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("./mealActions");
  return {
    ...actual,
    pickMealPhoto: photo.pick,
    prepareMealPhoto: photo.prepare,
    uploadCheckinPhotoFile: photo.upload,
  };
});

const { CheckinScreen } = await import("./CheckinScreen");
const { MealPhotoError } = await import("./mealActions");

describe("measurement helpers", () => {
  it("keeps digits and one decimal point", () => {
    expect(cleanMeasureInput("93,5cm")).toBe("93.5");
    expect(cleanMeasureInput("1.2.3")).toBe("1.23");
  });

  it("uses the core range by key and the field's unit (Z6-6)", () => {
    const waist = form.fields[1];
    if (waist?.type !== "measurement") throw new Error("fixture");
    expect(measureProblem(waist, "")).toBeNull();
    expect(measureProblem(waist, "93.5")).toBeNull();
    expect(measureProblem(waist, "9")).toBe("Enter a valid value in cm");
    expect(measureProblem(waist, "251")).toBe("Enter a valid value in cm");
  });

  it("uses the newest value per body part and none for other", () => {
    const last = lastValuesByType([
      { type: "waist_cm", value: 96, observedAt: "2026-10-02T06:30:00.000Z" },
      { type: "waist_cm", value: 94, observedAt: "2026-10-09T06:30:00.000Z" },
      { type: "other", value: 34, observedAt: "2026-10-09T06:30:00.000Z" },
    ]);
    expect(last.waist_cm?.value).toBe(94);
    expect(last.other).toBeUndefined();
  });
});

describe("CheckinScreen measurements", () => {
  it("shows only the picked measurements, last value, and four ratings", async () => {
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByLabelText("Waist, cm");
    expect(screen.getByLabelText("Hip, cm")).toBeTruthy();
    expect(screen.getByLabelText("Arm, cm")).toBeTruthy();
    expect(screen.queryByLabelText("Chest, cm")).toBeNull();
    expect(screen.getByText(/Rahul asks for these 3\. Measure in the morning, before breakfast\./)).toBeTruthy();
    expect(screen.getByText("Last: 94 cm • Fri 9 Oct")).toBeTruthy();
    expect(screen.getByText("Last: 102 cm • Fri 9 Oct")).toBeTruthy();
    // Arm is a keyed `other` field: its last value comes from the arm series.
    expect(screen.getByText("Last: 34 cm • Fri 9 Oct")).toBeTruthy();
    expect(screen.getByText("Body measurements")).toBeTruthy();
    expect(screen.getByText("Body and photos")).toBeTruthy();
  });

  it("types a value on the keypad and flags an out-of-range one", async () => {
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    const waist = (await screen.findByLabelText("Waist, cm")) as HTMLInputElement;
    expect(waist.getAttribute("inputmode")).toBe("decimal");
    fireEvent.change(waist, { target: { value: "93.5" } });
    await waitFor(() => expect(waist.value).toBe("93.5"));
    expect(screen.queryByText("Enter a valid value in cm")).toBeNull();
    fireEvent.change(waist, { target: { value: "9" } });
    await screen.findByText("Enter a valid value in cm");
  });

  it("blocks Continue on step 1 while a measurement is invalid", async () => {
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    const waist = await screen.findByLabelText("Waist, cm");
    const next = () => screen.getByRole("button", { name: "Continue" });
    expect(next().getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.change(waist, { target: { value: "9" } });
    await waitFor(() => expect(next().getAttribute("aria-disabled")).toBe("true"));
    fireEvent.change(waist, { target: { value: "93.5" } });
    await waitFor(() => expect(next().getAttribute("aria-disabled")).not.toBe("true"));
  });

  it("shows four 1-5 ratings and submits only the answered keys", async () => {
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    const waist = await screen.findByLabelText("Waist, cm");
    fireEvent.change(waist, { target: { value: "93.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    for (const name of ["Energy", "Sleep quality", "Stress", "Hunger"]) {
      for (const n of [1, 2, 3, 4, 5]) {
        expect(await screen.findByRole("button", { name: `${name} ${n}` })).toBeTruthy();
      }
    }
    fireEvent.click(screen.getByRole("button", { name: "Energy 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send to Rahul" }));
    await waitFor(() =>
      expect(
        vi.mocked(enqueueAndPush).mock.calls.some(
          ([, op]) => (op as { operation: string }).operation === "checkin.submit",
        ),
      ).toBe(true),
    );
    const submit = vi
      .mocked(enqueueAndPush)
      .mock.calls.map(([, op]) => op as unknown as { operation: string; payload: { body: { answers: unknown } } })
      .find((op) => op.operation === "checkin.submit");
    expect(submit?.payload.body.answers).toEqual({ fieldAnswers: { waist: 93.5, energy: 4 } });
  });
});

describe("a send the server refuses (TR-14e)", () => {
  afterEach(() => {
    vi.mocked(enqueueAndPush).mockImplementation(async () => ({}) as Awaited<ReturnType<typeof enqueueAndPush>>);
    api.getCheckin.mockImplementation(async () => checkin);
  });

  /**
   * The real shape: enqueueAndPush never throws for a refusal; the push's
   * verdict for this row comes back in `results` (sync route → per-item status).
   */
  function refuseSubmit(code: string, message: string) {
    vi.mocked(enqueueAndPush).mockImplementation(async (_sync, op) => {
      const operation = (op as { operation: string }).operation;
      if (operation !== "checkin.submit") return {} as Awaited<ReturnType<typeof enqueueAndPush>>;
      return {
        results: [{ mutationId: "m-1", recordId: checkin.id, status: "rejected", error: { code, message } }],
      } as unknown as Awaited<ReturnType<typeof enqueueAndPush>>;
    });
  }

  async function fillAndSend() {
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    const waist = await screen.findByLabelText("Waist, cm");
    fireEvent.change(waist, { target: { value: "93.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Energy 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send to Rahul" }));
  }

  it("keeps the form open when the server refuses the answers, and never says Sent", async () => {
    refuseSubmit("CHECKIN_ANSWERS_INCOMPLETE", "Answer the required questions before sending.");
    await fillAndSend();
    expect(await screen.findByText(/Answer the required questions|Couldn.t|check-in/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send to Rahul" })).toBeTruthy();
    expect(screen.queryByText(/Sent to/)).toBeNull();
  });

  it("shows the done step when the server says it already holds this check-in", async () => {
    refuseSubmit("CHECKIN_NOT_SUBMITTABLE", "This check-in is not open for submission yet, or was already submitted.");
    vi.mocked(enqueueAndPush).mockClear();
    // The pre-send read still says draft; after the refusal the server says submitted
    // (an earlier offline send of this check-in went out in the same drain).
    api.getCheckin.mockImplementation(async () => {
      const sent = vi
        .mocked(enqueueAndPush)
        .mock.calls.some(([, op]) => (op as { operation: string }).operation === "checkin.submit");
      return sent
        ? checkinSchema.parse({ ...checkin, recordStatus: "submitted", submittedAt: "2026-10-23T06:00:00.000Z", status: "submitted", recordVersion: 1 })
        : checkin;
    });
    await fillAndSend();
    expect(await screen.findByText(/Sent to/)).toBeTruthy();
    expect(screen.queryByText(/not open for submission/)).toBeNull();
  });

  it("keeps the refusal on screen when the server says the check-in is still not submitted", async () => {
    refuseSubmit("CHECKIN_NOT_SUBMITTABLE", "This check-in is not open for submission yet, or was already submitted.");
    await fillAndSend();
    expect(await screen.findByRole("button", { name: "Send to Rahul" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/Sent to/)).toBeNull());
  });
});

describe("drafts saved while filling in (D-MFX1-44)", () => {
  afterEach(() => {
    vi.mocked(enqueueAndPush).mockImplementation(
      async () => ({}) as Awaited<ReturnType<typeof enqueueAndPush>>,
    );
  });

  it("each save carries the version the one before left behind", async () => {
    let serverVersion = checkin.recordVersion;
    const sent: number[] = [];
    vi.mocked(enqueueAndPush).mockImplementation(async (_sync, op) => {
      const input = op as { operation: string; expectedServerVersion: number; wait?: boolean };
      sent.push(input.expectedServerVersion);
      serverVersion += 1;
      const results = [
        {
          mutationId: "m",
          status: "applied",
          recordId: checkin.id,
          entityType: "checkin",
          serverVersion,
        },
      ];
      // As the real helper: only a caller that waits is told the verdict.
      return {
        results: input.wait ? results : [],
        pushed: Promise.resolve(results),
      } as unknown as Awaited<ReturnType<typeof enqueueAndPush>>;
    });
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    const waist = await screen.findByLabelText("Waist, cm");
    for (const [value, saves] of [["93.5", 1], ["93.4", 2], ["93.3", 3]] as const) {
      fireEvent.change(waist, { target: { value } });
      await waitFor(() => expect(sent).toHaveLength(saves), { timeout: 2_000 });
    }
    expect(sent).toEqual([0, 1, 2]);
  });
});

describe("reopening a sent or queued check-in (D-MFX1-11)", () => {
  afterEach(() => {
    outboxRows.length = 0;
    vi.useRealTimers();
  });

  it("shows Saved, not the form, when a submit row is in the outbox", async () => {
    outboxRows.push({ operation: "checkin.submit", recordId: checkin.id, status: "in_flight" });
    vi.mocked(enqueueAndPush).mockClear();
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    expect(await screen.findByText("Saved for Rahul")).toBeTruthy();
    expect(screen.queryByLabelText("Waist, cm")).toBeNull();
    expect(screen.queryByText(/changed after this version/)).toBeNull();
    expect(
      vi.mocked(enqueueAndPush).mock.calls.some(
        ([, op]) => (op as { operation: string }).operation === "checkin.save_draft",
      ),
    ).toBe(false);
  });

  it("shows Sent, not the form, when the record is already submitted", async () => {
    const sent = checkinSchema.parse({
      ...checkin,
      recordStatus: "submitted",
      submittedAt: "2026-10-23T06:00:00.000Z",
      status: "submitted",
      recordVersion: 1,
    });
    vi.mocked(enqueueAndPush).mockClear();
    render(<CheckinScreen relationship={relationship} checkin={sent} onDone={() => {}} />);
    expect(await screen.findByText("Sent to Rahul")).toBeTruthy();
    expect(screen.queryByLabelText("Waist, cm")).toBeNull();
    expect(vi.mocked(enqueueAndPush)).not.toHaveBeenCalled();
  });

  it("leaves Sending… when the push hangs: Saved, never stuck", async () => {
    vi.mocked(enqueueAndPush).mockImplementation(async (_sync, op) => {
      if ((op as { operation: string }).operation !== "checkin.submit") {
        return {} as Awaited<ReturnType<typeof enqueueAndPush>>;
      }
      return new Promise(() => {});
    });
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    const waist = await screen.findByLabelText("Waist, cm");
    fireEvent.change(waist, { target: { value: "93.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Energy 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const send = await screen.findByRole("button", { name: "Send to Rahul" });
    vi.useFakeTimers();
    fireEvent.click(send);
    await vi.advanceTimersByTimeAsync(21_000);
    vi.useRealTimers();
    expect(await screen.findByText("Saved for Rahul")).toBeTruthy();
    vi.mocked(enqueueAndPush).mockImplementation(async () => ({}) as Awaited<ReturnType<typeof enqueueAndPush>>);
  });
});

const reflectionForm = checkinFormVersionSchema.parse({
  ...form,
  fields: [
    { id: "wellbeing", type: "short_text", label: "One line: how was the week?", required: true, maxLength: 1000 },
    { id: "notes", type: "long_text", label: "Anything you need from me?", required: false, maxLength: 2000 },
  ],
});

const photoForm = checkinFormVersionSchema.parse({
  ...form,
  fields: [
    ...form.fields,
    { id: "pf", type: "photo_intent", label: "Front", photoSlot: "front", required: false },
  ],
});

describe("photo tiles (D-DPF-12: a real photo, optional)", () => {
  afterEach(() => {
    api.getCheckinForm.mockImplementation(async () => form);
    photo.pick.mockReset();
    photo.prepare.mockReset();
    photo.upload.mockReset();
  });

  const open = async () => {
    api.getCheckinForm.mockImplementation(async () => photoForm);
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    return screen.findByRole("button", { name: "Front photo: Add photo" });
  };

  it("offers Add photo and a Take photo / Choose from library choice", async () => {
    const tile = await open();
    expect(screen.queryByText("I'll add a photo")).toBeNull();
    fireEvent.click(tile);
    await screen.findByRole("button", { name: "Take photo" });
    screen.getByRole("button", { name: "Choose from library" });
    expect(screen.getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
  });

  it("uploads the picked photo to this check-in, then removes it", async () => {
    photo.pick.mockResolvedValue({ uri: "file:///p.jpg", width: 800, height: 600 });
    photo.prepare.mockResolvedValue({ uri: "file:///p-small.jpg", bytes: new Uint8Array([1]) });
    photo.upload.mockResolvedValue("asset-1");
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole("button", { name: "Choose from library" }));
    await screen.findByRole("button", { name: "Front photo: Added" });
    expect(photo.pick).toHaveBeenCalledWith("gallery");
    expect(photo.upload).toHaveBeenCalledWith(
      api,
      RELATIONSHIP_ID,
      checkin.id,
      expect.any(Uint8Array),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove Front photo" }));
    await screen.findByRole("button", { name: "Front photo: Add photo" });
  });

  it("keeps the tile empty when the picker is cancelled", async () => {
    photo.pick.mockResolvedValue(null);
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole("button", { name: "Take photo" }));
    await waitFor(() => expect(photo.pick).toHaveBeenCalledWith("camera"));
    screen.getByRole("button", { name: "Front photo: Add photo" });
    expect(photo.upload).not.toHaveBeenCalled();
  });

  it("shows friendly copy and Open Settings when permission is refused", async () => {
    photo.pick.mockRejectedValue(new MealPhotoError("permission", "denied"));
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole("button", { name: "Take photo" }));
    await screen.findByText(/FitBud can't use the camera/);
    screen.getByRole("button", { name: "Open Settings" });
    screen.getByRole("button", { name: "Front photo: Add photo" });
  });

  it("shows safe copy, never the raw error, when the upload fails", async () => {
    photo.pick.mockResolvedValue({ uri: "file:///p.jpg", width: 800, height: 600 });
    photo.prepare.mockResolvedValue({ uri: "file:///p-small.jpg", bytes: new Uint8Array([1]) });
    photo.upload.mockRejectedValue(new Error("boom 500 secret"));
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole("button", { name: "Choose from library" }));
    await screen.findByText("Couldn't add that photo. Try again.");
    expect(screen.queryByText(/boom/)).toBeNull();
    screen.getByRole("button", { name: "Front photo: Add photo" });
  });
});

describe("review actions and wizard steps (D-MFX1-10, D-MFX1-13)", () => {
  afterEach(() => {
    api.getCheckinForm.mockImplementation(async () => form);
  });

  it("review has one primary; Back returns to the form; Cancel closes", async () => {
    const onDone = vi.fn();
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={onDone} />);
    fireEvent.change(await screen.findByLabelText("Waist, cm"), { target: { value: "93.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Energy 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const send = await screen.findByRole("button", { name: "Send to Rahul" });
    expect(send).toBeTruthy();
    // One primary: Send. Back and Cancel are quiet text controls, not buttons from PrimaryButton.
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("button", { name: "Energy 4" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("puts wellbeing on How was your week, skips empty steps, and shows Reflection once", async () => {
    api.getCheckinForm.mockImplementation(async () => reflectionForm);
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByLabelText("One line: how was the week?");
    // No measurements or photos: the first step is the week, and there are two steps.
    expect(screen.getByText(/step 1 of 2/)).toBeTruthy();
    expect(screen.getAllByText("How was your week").length).toBe(1);
    expect(screen.queryByLabelText("Anything you need from me?")).toBeNull();
    fireEvent.change(screen.getByLabelText("One line: how was the week?"), { target: { value: "Good" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByLabelText("Anything you need from me?");
    expect(screen.getByText(/step 2 of 2/)).toBeTruthy();
    expect(screen.getAllByText("Reflection").length).toBe(1);
  });
});

describe("CheckinScreen weight starts at the last value (D-DPF-3)", () => {
  const withWeights = [
    { type: "body_weight_kg", value: 63, unit: "kg", observedAt: "2026-11-07T06:30:00.000Z" },
    { type: "body_weight_kg", value: 62.4, unit: "kg", observedAt: "2026-11-14T06:30:00.000Z" },
  ];
  const baseSummary = api.getProgressSummary.getMockImplementation()!;

  afterEach(() => {
    api.getProgressSummary.mockImplementation(baseSummary);
    vi.mocked(enqueueAndPush).mockClear();
  });

  function stubWeights(extra: typeof withWeights) {
    api.getProgressSummary.mockImplementation((async () => ({
      ...(await baseSummary()),
      measurements: [...(await baseSummary()).measurements, ...extra],
    })) as unknown as typeof baseSummary);
  }

  it("fills the field with the last weight, shows the reference line and steps by 0.1", async () => {
    stubWeights(withWeights);
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByText("Last: 62.4 kg • Sat 14 Nov");
    expect(screen.getByText(/^62\.4/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Use last weight/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Increase weight" }));
    await waitFor(() => expect(screen.getByText(/^62\.5/)).toBeTruthy());
  });

  it("sends the prefilled weight", async () => {
    stubWeights(withWeights);
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByText("Last: 62.4 kg • Sat 14 Nov");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Energy 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send to Rahul" }));
    await waitFor(() =>
      expect(
        vi.mocked(enqueueAndPush).mock.calls.some(
          ([, op]) => (op as { operation: string }).operation === "checkin.submit",
        ),
      ).toBe(true),
    );
    const submit = vi
      .mocked(enqueueAndPush)
      .mock.calls.map(([, op]) => op as unknown as { operation: string; payload: { body: { answers: { fieldAnswers: Record<string, number> } } } })
      .find((op) => op.operation === "checkin.submit");
    expect(submit?.payload.body.answers.fieldAnswers.weight).toBe(62.4);
  });

  it("keeps the dash and starts the steppers at 70 with no previous weight", async () => {
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByLabelText("Waist, cm");
    expect(screen.getByText(/^—/)).toBeTruthy();
    expect(screen.queryByText(/^Last: .* kg/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Increase weight" }));
    await waitFor(() => expect(screen.getByText(/^70\.1/)).toBeTruthy());
  });

  it("lets a stored draft weight win over the last weight", async () => {
    stubWeights(withWeights);
    const drafted = checkinSchema.parse({ ...checkin, answers: { fieldAnswers: { weight: 61.8 } } });
    render(<CheckinScreen relationship={relationship} checkin={drafted} onDone={() => {}} />);
    await screen.findByLabelText("Waist, cm");
    expect(screen.getByText(/^61\.8/)).toBeTruthy();
    expect(screen.queryByText(/^62\.4/)).toBeNull();
  });

  it("does not move the value when the check-in is closed and reopened", async () => {
    stubWeights(withWeights);
    const first = render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByText("Last: 62.4 kg • Sat 14 Nov");
    first.unmount();
    render(<CheckinScreen relationship={relationship} checkin={checkin} onDone={() => {}} />);
    await screen.findByText("Last: 62.4 kg • Sat 14 Nov");
    expect(screen.getByText(/^62\.4/)).toBeTruthy();
  });
});
