/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import type { CheckinReviewContext } from "@fitbud/contracts";

const REL_ID = "77777777-7777-4777-8777-777777777777";
const CHECKIN_ID = "88888888-8888-4888-8888-888888888888";
const TRAINER_ID = "99999999-9999-4999-8999-999999999999";

const api = vi.hoisted(() => ({
  getCheckinReviewContext: vi.fn(),
  listTrainerCheckinInbox: vi.fn(),
  recordCheckinReview: vi.fn(),
  createTrainerNote: vi.fn(),
  scheduleNextCheckin: vi.fn(),
}));
const stage1 = vi.hoisted(() => ({
  getWorkspaceWeek: vi.fn(),
  getActivityFeed: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../lib/stage1-api", () => ({ stage1Api: stage1 }));
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }),
}));

import { CheckinReviewPage } from "./CheckinReviewPage";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

function reviewContext(reviewed: boolean): CheckinReviewContext {
  const at = "2026-10-27T05:30:00.000Z";
  return {
    checkin: {
      id: CHECKIN_ID,
      coachingRelationshipId: REL_ID,
      checkinScheduleId: null,
      localDate: "2026-10-27",
      windowStartsAt: "2026-10-26T18:30:00.000Z",
      windowEndsAt: "2026-10-28T18:30:00.000Z",
      recordStatus: "submitted",
      recordVersion: 2,
      definitionVersion: 1,
      checkinFormVersionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      answers: null,
      submittedAt: at,
      status: reviewed ? "reviewed" : "submitted",
      review: reviewed
        ? {
            id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            checkinId: CHECKIN_ID,
            coachingRelationshipId: REL_ID,
            trainerUserId: TRAINER_ID,
            outcome: "acknowledged",
            notes: "Saved note",
            createdAt: at,
            updatedAt: at,
          }
        : null,
      createdAt: at,
      updatedAt: at,
    },
    pinnedForm: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      templateId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      key: "weekly",
      version: 1,
      scope: "global",
      fields: [],
      createdAt: at,
    },
    recentWorkoutAdherence: { completed: 3, missed: 1, modified: 0, skipped: 0, pending: 1 },
    recentMealCompliance: { confirmed: 10, modified: 2, skipped: 1, overdue: 0, pending: 2 },
    activeExceptions: [],
    photos: [],
    measurements: [],
    previousNotes: [],
    currentPlan: null,
    currentConfiguration: null,
  } as CheckinReviewContext;
}

/** The 7 days from `start`, all rest days unless the test says otherwise. */
function week(start: string, days: Record<string, Record<string, unknown>> = {}) {
  return {
    days: Array.from({ length: 7 }, (_, i) => {
      const date = new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000)
        .toISOString()
        .slice(0, 10);
      return { date, state: "rest", ...days[date] };
    }),
  };
}

const PLAN = {
  plan: { id: "p1", title: "Strength block" },
  version: {
    versionNumber: 3,
    content: {
      mealPrescriptions: [],
      workoutDays: [
        {
          id: "day-thu",
          name: "Upper body B",
          weekday: 4,
          order: 0,
          exercises: [
            {
              id: "ex1",
              name: "Seated row",
              order: 0,
              setTargets: [{ order: 0, reps: 12, loadLabel: "20 kg", restSeconds: 75 }],
            },
          ],
        },
      ],
    },
  },
};

function pageTree(refreshEpoch: number, { ended = false, plan = PLAN as unknown, path = "" } = {}) {
  const context = {
    workspace: {
      plan,
      header: {
        traineeDisplayName: "Rohan Sharma",
        traineeTimezone: "Asia/Kolkata",
        clientWhatsappE164: null,
      },
    },
    relationshipId: REL_ID,
    refreshEpoch,
    online: true,
    ended,
    reloadWorkspace: () => undefined,
  };
  return (
    <MemoryRouter initialEntries={[path || `/clients/${REL_ID}/check-ins/${CHECKIN_ID}`]}>
      <Routes>
        <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
          <Route path="check-ins/:checkinId" element={<CheckinReviewPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  api.listTrainerCheckinInbox.mockResolvedValue({ items: [], nextCursor: null });
  stage1.getWorkspaceWeek.mockImplementation(async (_rid: string, start: string) => week(start));
  stage1.getActivityFeed.mockResolvedValue({ events: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CheckinReviewPage on a workspace refresh", () => {
  it("shows the newest response when refreshes resolve out of order", async () => {
    api.getCheckinReviewContext.mockResolvedValueOnce(reviewContext(true));
    const view = render(pageTree(0));
    await screen.findByText(/^Reviewed by you/);

    // Refresh 1 is slow and returns old data; refresh 2 is fast and newer.
    let resolveSlow: (value: CheckinReviewContext) => void = () => undefined;
    api.getCheckinReviewContext.mockImplementationOnce(
      () => new Promise<CheckinReviewContext>((resolve) => (resolveSlow = resolve)),
    );
    const newer = reviewContext(true);
    newer.checkin.review = { ...newer.checkin.review!, outcome: "needs_follow_up" };
    api.getCheckinReviewContext.mockResolvedValueOnce(newer);

    view.rerender(pageTree(1));
    await waitFor(() => expect(api.getCheckinReviewContext).toHaveBeenCalledTimes(2));
    view.rerender(pageTree(2));
    await waitFor(() => expect(api.getCheckinReviewContext).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(/Needs follow-up/, { selector: ".ckr-outcome" })).toBeTruthy();

    // The stale response lands last; it must not replace the newer one.
    await act(async () => {
      resolveSlow(reviewContext(true));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByText(/Needs follow-up/, { selector: ".ckr-outcome" })).toBeTruthy();
    expect(screen.queryByText(/Loading review/i)).toBeNull();
  });

  it("keeps a first review the trainer is typing", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    const view = render(pageTree(0));
    const note = (await screen.findByPlaceholderText("Optional note")) as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "First review draft" } });

    view.rerender(pageTree(1));
    await waitFor(() => expect(api.getCheckinReviewContext).toHaveBeenCalledTimes(2));

    expect((screen.getByPlaceholderText("Optional note") as HTMLTextAreaElement).value).toBe(
      "First review draft",
    );
  });

  it("refetches quietly when not editing, without the loading state", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(true));
    const view = render(pageTree(0));
    await screen.findByText(/^Reviewed by you/);

    view.rerender(pageTree(1));
    expect(screen.queryByText(/Loading review/i)).toBeNull();
    await waitFor(() => expect(api.getCheckinReviewContext).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/^Reviewed by you/)).toBeTruthy();
  });
});

describe("CheckinReviewPage answers (Z6-2c / Z12-8)", () => {
  const v2Fields = [
    { id: "q-weight", key: "weight", label: "Weight", type: "measurement", measurementType: "body_weight_kg", required: false },
    { id: "q-waist", key: "waist", label: "Waist", type: "measurement", measurementType: "waist_cm", required: false },
    { id: "q-arm", key: "arm", label: "Arm", type: "measurement", measurementType: "other", unit: "cm", required: false },
    { id: "q-front", key: "photo_front", label: "Front", type: "photo_intent", photoSlot: "front", required: false },
    { id: "q-energy", key: "energy", label: "Energy", type: "scale_1_5", required: false },
    { id: "q-sleep", key: "sleep_quality", label: "Sleep quality", type: "scale_1_5", required: false },
    { id: "q-notes", key: "notes", label: "Notes", type: "long_text", required: false },
    { id: "q-custom", label: "Any aches or pains?", type: "short_text", required: false },
  ] as const;

  function v2Context(answers: CheckinReviewContext["checkin"]["answers"]) {
    const context = reviewContext(false);
    context.checkin.answers = answers;
    context.pinnedForm = {
      ...context.pinnedForm,
      version: 2,
      fields: v2Fields as unknown as CheckinReviewContext["pinnedForm"]["fields"],
    };
    return context;
  }

  /** Question, answer and the change line, in the order shown. */
  function answerList() {
    return screen.queryAllByTestId("ckr-answer").map((row) =>
      Array.from(row.children).map((cell) => cell.textContent?.replace(/\s+/g, " ").trim()),
    );
  }

  async function loaded() {
    await screen.findByRole("heading", { name: "Your review" });
  }

  it("shows every answered question exactly once, in form order, measurements included", async () => {
    const context = v2Context({
      fieldAnswers: {
        "q-custom": "Left knee, mild",
        "q-sleep": 3,
        "q-arm": 31.5,
        "q-waist": 82,
        "q-front": "noted",
        "q-energy": 4,
      },
    });
    context.measurements = [
      { type: "waist_cm", value: "83.5", unit: "cm", observedAt: "2026-10-13T05:00:00.000Z" },
    ] as CheckinReviewContext["measurements"];
    api.getCheckinReviewContext.mockResolvedValue(context);
    render(pageTree(0));
    await loaded();
    expect(answerList()).toEqual([
      ["Waist", "82 cm", "−1.5 cm since Tue 13 Oct"],
      ["Arm", "31.5 cm"],
      ["Front", "Photo noted"],
      ["Energy", "4 of 5"],
      ["Sleep quality", "3 of 5"],
      ["Any aches or pains?", "Left knee, mildReview"],
    ]);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("compares a measurement only with a reading stored before this check-in", async () => {
    const context = v2Context({ bodyWeightKg: 86.4 });
    context.measurements = [
      // This check-in's own reading, then the one before it.
      { type: "body_weight_kg", value: "86.4", unit: "kg", observedAt: "2026-10-27T05:30:00.000Z" },
      { type: "body_weight_kg", value: "86", unit: "kg", observedAt: "2026-10-18T05:00:00.000Z" },
    ] as CheckinReviewContext["measurements"];
    api.getCheckinReviewContext.mockResolvedValue(context);
    render(pageTree(0));
    await loaded();
    expect(answerList()).toEqual([["Weight", "86.4 kg", "+0.4 kg since Sun 18 Oct"]]);
  });

  it("says First reading only when no earlier reading can exist", async () => {
    api.getCheckinReviewContext.mockResolvedValue(v2Context({ bodyWeightKg: 86.4 }));
    render(pageTree(0));
    await loaded();
    expect(answerList()).toEqual([["Weight", "86.4 kg", "First reading"]]);
    cleanup();

    // Ten newer readings of another kind: older weights may exist unseen.
    const full = v2Context({ bodyWeightKg: 86.4 });
    full.measurements = Array.from({ length: 10 }, () => ({
      type: "waist_cm",
      value: "80",
      unit: "cm",
      observedAt: "2026-10-18T05:00:00.000Z",
    })) as CheckinReviewContext["measurements"];
    api.getCheckinReviewContext.mockResolvedValue(full);
    render(pageTree(0));
    await loaded();
    expect(answerList()).toEqual([["Weight", "86.4 kg"]]);
  });

  it("a v1 form still shows the typed wellbeing under its own label", async () => {
    const context = reviewContext(false);
    context.pinnedForm = {
      ...context.pinnedForm,
      fields: [
        { id: "wellbeing", label: "Wellbeing", type: "short_text", required: true },
        { id: "notes", label: "Notes", type: "long_text", required: false },
      ],
    };
    context.checkin.answers = { wellbeing: "Slept badly", notes: null };
    api.getCheckinReviewContext.mockResolvedValue(context);
    render(pageTree(0));
    await loaded();
    expect(answerList()).toEqual([["Wellbeing", "Slept badly"]]);
  });

  it("never shows a choice's option id", async () => {
    const context = reviewContext(false);
    context.pinnedForm = {
      ...context.pinnedForm,
      fields: [
        {
          id: "q-c",
          label: "Food",
          type: "single_choice",
          required: false,
          options: [{ id: "opt-home", label: "Mostly home food" }],
        },
        {
          id: "q-m",
          label: "Where",
          type: "multiple_choice",
          required: false,
          options: [{ id: "opt-gym", label: "Gym" }],
        },
      ] as CheckinReviewContext["pinnedForm"]["fields"],
    };
    context.checkin.answers = {
      fieldAnswers: { "q-c": "opt-home", "q-m": ["opt-gym", "opt-gone"] },
    };
    api.getCheckinReviewContext.mockResolvedValue(context);
    const { container } = render(pageTree(0));
    await loaded();
    expect(answerList()).toEqual([
      ["Food", "Mostly home food"],
      ["Where", "Gym, Another option"],
    ]);
    expect(container.textContent).not.toMatch(/opt-/);
  });
});

describe("CheckinReviewPage week (D-WEB-22)", () => {
  async function loaded() {
    await screen.findByRole("heading", { name: "How the week went", level: 2 });
    await screen.findByTestId("ckr-day");
  }

  it("shows the 7 days that end on the check-in date, never the 15-day counts", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    const { container } = render(pageTree(0));
    await loaded();
    expect(stage1.getWorkspaceWeek).toHaveBeenCalledWith(REL_ID, "2026-10-21");
    expect(screen.getByText("Wed 21 – Tue 27 Oct")).toBeTruthy();
    // recentWorkoutAdherence says 3 completed of 5; nothing of it reaches the screen.
    expect(container.textContent).not.toMatch(/Context|3 of 5|12 of 1[35]|last 7 days/);
    expect(container.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|%/);
  });

  it("opens on the latest day that did not go to plan, else the check-in day", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    stage1.getWorkspaceWeek.mockResolvedValue(
      week("2026-10-21", {
        "2026-10-22": { state: "missed", workoutLabel: "Lower body A" },
        "2026-10-24": { state: "done", workoutSkipped: true, workoutLabel: "Upper body A" },
      }),
    );
    render(pageTree(0));
    await loaded();
    const link = () => within(screen.getByTestId("ckr-day")).getByRole("link");
    expect(link().getAttribute("href")).toBe(`/clients/${REL_ID}/activity?date=2026-10-24`);
    cleanup();

    stage1.getWorkspaceWeek.mockImplementation(async (_rid: string, start: string) => week(start));
    render(pageTree(0));
    await loaded();
    expect(link().getAttribute("href")).toBe(`/clients/${REL_ID}/activity?date=2026-10-27`);
  });

  it("lists only that week's changes, five at most, and hides the section without any", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    const missed = (id: string, localDate: string, workoutName: string) => ({
      id,
      type: "workout_missed",
      occurredAt: `${localDate}T12:00:00.000Z`,
      summary: "Missed",
      workout: { assignmentId: id, workoutName, localDate },
    });
    stage1.getActivityFeed.mockResolvedValue({
      events: [
        missed("after", "2026-10-28", "Too late"),
        ...[27, 26, 25, 24, 23, 22].map((d) => missed(`d${d}`, `2026-10-${d}`, `Session ${d}`)),
        missed("before", "2026-10-20", "Too early"),
      ],
    });
    render(pageTree(0));
    const section = (await screen.findByRole("heading", { name: "Changes that week" })).closest(
      "section",
    )!;
    expect(section.querySelectorAll("li")).toHaveLength(5);
    expect(section.textContent).toContain("Session 27");
    expect(section.textContent).not.toMatch(/Too late|Too early|Session 22/);
    expect(stage1.getActivityFeed).toHaveBeenCalledWith(
      expect.objectContaining({ rid: REL_ID, changes: true }),
    );
    cleanup();

    stage1.getActivityFeed.mockResolvedValue({ events: [] });
    render(pageTree(0));
    await loaded();
    expect(screen.queryByRole("heading", { name: "Changes that week" })).toBeNull();
  });
});

describe("CheckinReviewPage side column", () => {
  it("shows the plan's sets and adjusts the chosen day", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    const card = await screen.findByTestId("ckr-workout");
    expect(card.textContent).toContain("Strength block · version 3");
    expect(card.textContent).toContain("1 × 12 · 20 kg");
    expect(within(card).getByRole("link", { name: "Adjust Thursday" })).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Friday, rest day" }));
    expect(card.textContent).toContain("Friday · Rest day");
    expect(within(card).queryByRole("link", { name: /^Adjust/ })).toBeNull();
  });

  it("offers no Adjust for an ended client, and says when there is no plan", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0, { ended: true }));
    const card = await screen.findByTestId("ckr-workout");
    expect(card.textContent).toContain("Seated row");
    expect(within(card).queryByRole("button", { name: /^Adjust/ })).toBeNull();
    cleanup();

    render(pageTree(0, { plan: { plan: null, version: null } }));
    expect((await screen.findByTestId("ckr-workout")).textContent).toContain("No plan yet");
  });

  it("lists other open items, at most three, not this check-in's own", async () => {
    const context = reviewContext(false);
    context.activeExceptions = ["One", "Two", "Three", "Four", "Own"].map((summary, i) => ({
      id: `ex${i}`,
      summary,
      severity: "attention",
      sourceEntityId: summary === "Own" ? CHECKIN_ID : `other${i}`,
      detectedAt: "2026-10-26T03:00:00.000Z",
    })) as unknown as CheckinReviewContext["activeExceptions"];
    api.getCheckinReviewContext.mockResolvedValue(context);
    render(pageTree(0));
    const card = await screen.findByTestId("ckr-open");
    const links = within(card).getAllByRole("link");
    expect(links).toHaveLength(3);
    expect(links[0]!.getAttribute("href")).toBe(`/clients/${REL_ID}?exception=ex0`);
    expect(card.textContent).toContain("Attention · since Mon 26 Oct");
    expect(card.textContent).toContain("+1 more open");
    expect(card.textContent).not.toContain("Own");
  });

  it("saves the outcome and note, keeping the note private unless ticked", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    api.recordCheckinReview.mockResolvedValue({});
    api.createTrainerNote.mockResolvedValue({});
    render(pageTree(0));
    fireEvent.click(await screen.findByRole("radio", { name: "Needs follow-up" }));
    fireEvent.change(screen.getByPlaceholderText("Optional note"), {
      target: { value: " Good week " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByText("Review saved.")).toBeTruthy();
    expect(api.recordCheckinReview.mock.calls[0]!.slice(0, 2)).toEqual([
      CHECKIN_ID,
      // The client's app shows a review's own notes, so a private one must not be there.
      { outcome: "needs_follow_up", notes: null },
    ]);
    expect(api.createTrainerNote.mock.calls[0]![1]).toMatchObject({
      body: "Good week",
      visibility: "private",
      checkinId: CHECKIN_ID,
    });
  });

  it("puts the note on the review itself when the client may see it", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    api.recordCheckinReview.mockResolvedValue({});
    api.createTrainerNote.mockResolvedValue({});
    render(pageTree(0));
    fireEvent.change(await screen.findByPlaceholderText("Optional note"), {
      target: { value: "Good week" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Rohan can see this note" }));
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByText("Review saved.")).toBeTruthy();
    expect(api.recordCheckinReview.mock.calls[0]![1]).toEqual({
      outcome: "acknowledged",
      notes: "Good week",
    });
    expect(api.createTrainerNote.mock.calls[0]![1]).toMatchObject({ visibility: "client" });
  });

  it("sends only the note again when the review went through and the note did not", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    api.recordCheckinReview.mockResolvedValue({});
    api.createTrainerNote.mockRejectedValueOnce(new Error("boom")).mockResolvedValue({});
    render(pageTree(0));
    fireEvent.change(await screen.findByPlaceholderText("Optional note"), {
      target: { value: "Good week" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    expect(
      await screen.findByText("The review is saved, but your note isn't. Try again."),
    ).toBeTruthy();
    // The outcome and who sees the note went with the review.
    expect(screen.queryByRole("radiogroup", { name: "Outcome" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Rohan can see this note" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("Review saved.")).toBeTruthy();
    expect(api.recordCheckinReview).toHaveBeenCalledTimes(1);
    expect(api.createTrainerNote).toHaveBeenCalledTimes(2);
    expect(api.createTrainerNote.mock.calls[1]![2]).toBe(api.createTrainerNote.mock.calls[0]![2]);
  });

  it("asks for no review until the client has sent the answers", async () => {
    const waiting = reviewContext(false);
    waiting.checkin = {
      ...waiting.checkin,
      recordStatus: "draft",
      status: "due",
      submittedAt: null,
    } as typeof waiting.checkin;
    api.getCheckinReviewContext.mockResolvedValue(waiting);
    render(pageTree(0));
    expect(
      await screen.findByText("You can review this once Rohan sends the answers."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save review" })).toBeNull();
    expect(screen.queryByPlaceholderText("Optional note")).toBeNull();
  });

  it("shows a private note as the trainer's own once reviewed", async () => {
    const done = reviewContext(true);
    done.checkin.review = { ...done.checkin.review!, notes: null };
    done.previousNotes = [
      { id: "n1", checkinId: CHECKIN_ID, body: "Watch the knee", visibility: "private" },
    ] as typeof done.previousNotes;
    api.getCheckinReviewContext.mockResolvedValue(done);
    render(pageTree(0));
    expect(await screen.findByText("Watch the knee")).toBeTruthy();
    expect(screen.getByText("Only you can see this note.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit review" })).toBeNull();
  });

  it("offers Retry after a failed load, with no raw error text", async () => {
    api.getCheckinReviewContext.mockRejectedValueOnce(new Error("ECONNRESET at 10.0.0.1"));
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    const { container } = render(pageTree(0));
    const retry = await screen.findByRole("button", { name: /Try again|Retry/ });
    expect(container.textContent).not.toMatch(/ECONNRESET/);
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Your review" })).toBeTruthy();
  });

  it("goes back to the inbox when opened from it, else to the client's check-ins", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    await screen.findByRole("heading", { name: "Your review" });
    expect(screen.getByRole("link", { name: "Check-ins" }).getAttribute("href")).toBe(
      `/clients/${REL_ID}/check-ins`,
    );
    cleanup();
    render(pageTree(0, { path: `/clients/${REL_ID}/check-ins/${CHECKIN_ID}?from=inbox` }));
    await screen.findByRole("heading", { name: "Your review" });
    expect(screen.getByRole("link", { name: "Check-ins" }).getAttribute("href")).toBe("/checkins");
  });
});

describe("CheckinReviewPage actions and pager", () => {
  const OTHER_REL = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
  const OTHER_CHECKIN = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";

  it("keeps Save review and WhatsApp in the save bar", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    await screen.findByRole("heading", { name: "Your review" });
    const bar = screen.getByTestId("checkin-review-bar");
    expect(bar.textContent).toContain("Save review");
    expect(bar.textContent).toContain("Message on WhatsApp");
    expect(bar.textContent).toContain("Schedule next");
    expect(screen.getByTestId("review-action-bar").contains(bar)).toBe(true);
    expect(screen.getByTestId("review-action-bar").textContent).toContain(
      "Saving closes this check-in in Needs attention.",
    );
  });

  it("has no bar and no Save review once reviewed, and never says Mark reviewed", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(true));
    const { container } = render(pageTree(0));
    await screen.findByText(/^Reviewed by you/);
    expect(screen.queryByTestId("checkin-review-bar")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save review" })).toBeNull();
    expect(screen.getByText("Saved note")).toBeTruthy();
    expect(screen.getByTestId("review-action-bar").textContent).toMatch(/Reviewed by you/);
    expect(container.textContent).not.toMatch(/mark(ed|ing)? reviewed/i);
  });

  it("writes the sent line with the weekday and the note label with the first name", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    await screen.findByRole("heading", { name: "Your review" });
    expect(screen.getByText("Sent Tue 27 Oct, 11:00 am")).toBeTruthy();
    expect(screen.getByText("Private unless you mark it visible to Rohan.")).toBeTruthy();
    const box = screen.getByRole("checkbox", { name: "Rohan can see this note" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box);
    expect(box.getAttribute("aria-checked")).toBe("true");
  });

  it("shows where this check-in sits in the to-review queue, with both neighbours", async () => {
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [
        { checkin: { id: OTHER_CHECKIN, status: "submitted" }, coachingRelationshipId: OTHER_REL },
        { checkin: { id: CHECKIN_ID, status: "submitted" }, coachingRelationshipId: REL_ID },
        { checkin: { id: "cccccccc-3333-4333-8333-cccccccccccc", status: "reviewed" }, coachingRelationshipId: REL_ID },
        { checkin: { id: "dddddddd-4444-4444-8444-dddddddddddd", status: "submitted" }, coachingRelationshipId: OTHER_REL },
      ],
      nextCursor: null,
    });
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    expect(await screen.findByText("2 of 3 to review")).toBeTruthy();
    const prev = screen.getByRole("link", { name: "Previous check-in to review" });
    expect(prev.getAttribute("href")).toBe(`/clients/${OTHER_REL}/check-ins/${OTHER_CHECKIN}`);
    expect(screen.getByRole("link", { name: "Next check-in to review" })).toBeTruthy();
  });

  it("shows no pager when the check-in is not in the queue", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    await screen.findByRole("heading", { name: "Your review" });
    expect(screen.queryByText(/to review$/)).toBeNull();
  });
});

describe("CheckinReviewPage structure other suites rely on (W13-7)", () => {
  it("keeps the Check-in review heading name and the Outcome choices", async () => {
    api.getCheckinReviewContext.mockResolvedValue(reviewContext(false));
    render(pageTree(0));
    expect(await screen.findByRole("heading", { level: 1, name: /Check-in review/ })).toBeTruthy();
    const group = screen.getByRole("radiogroup", { name: "Outcome" });
    const labels = Array.from(group.querySelectorAll("button")).map((b) => b.textContent);
    expect(labels).toEqual(["Acknowledged", "Needs follow-up", "Adjust coaching"]);
    expect(group.querySelector("button[aria-checked='true']")?.textContent).toBe("Acknowledged");
  });
});
