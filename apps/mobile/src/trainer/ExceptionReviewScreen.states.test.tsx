import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";
import {
  endedBannerText,
  exceptionHeaderSubtitle,
  isNetworkFailure,
  isNotFound,
  offlineBannerText,
  resolvedBannerText,
  resolvedOutcomePhrase,
  notedStateLine,
} from "./sheets/exceptionStateContent";
import { exceptionWeekModel } from "./sheets/exceptionWeek";

const api = {
  getException: vi.fn(),
  getAttentionGroups: vi.fn(),
  getClientWorkspace: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  getMealAssignment: vi.fn(),
  listWorkoutAssignments: vi.fn(),
  listMealAssignments: vi.fn(),
  acknowledgeException: vi.fn(),
  undoExceptionAcknowledge: vi.fn(),
  resolveException: vi.fn(),
  createTrainerNote: vi.fn(),
  getResponsiveness: vi.fn(),
  nudgeActivity: vi.fn(),
};
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => mockAuth({ api, me: null }),
}));
vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));
const openContextualWhatsApp = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./whatsapp", () => ({ openContextualWhatsApp }));

import { ExceptionReviewScreen } from "./ExceptionReviewScreen";

const ID = "11111111-1111-4111-8111-111111111111";
const REL = "22222222-2222-4222-8222-222222222222";

function exception(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    coachingRelationshipId: REL,
    type: "missed_workout",
    severity: "critical",
    status: "active",
    ruleVersion: "mvp.v2",
    sourceEntityType: "workout_assignment",
    sourceEntityId: "33333333-3333-4333-8333-333333333333",
    summary: "Lower body A was not logged.",
    details: { localDate: "2026-10-13", workoutDayName: "Lower body A" },
    detectedAt: "2026-10-14T00:05:00.000Z",
    activatedAt: null,
    acknowledgedAt: null,
    resolvedAt: null,
    closedReason: null,
    createdAt: "2026-10-14T00:05:00.000Z",
    updatedAt: "2026-10-14T00:05:00.000Z",
    actions: [],
    ...over,
  };
}

function workspace(endedAt: string | null) {
  return {
    header: {
      traineeDisplayName: "Kavya Nair",
      clientWhatsappE164: "919800000001",
      traineeTimezone: "Asia/Kolkata",
      goalShort: "Fat loss",
      startedAt: "2026-09-01T00:00:00.000Z",
      endedAt,
    },
  };
}

function renderScreen(
  onOpenClient = vi.fn(),
  onBack = vi.fn(),
  displayName?: string,
) {
  render(
    <ExceptionReviewScreen
      exceptionId={ID}
      {...(displayName ? { displayName } : {})}
      onBack={onBack}
      onOpenClient={onOpenClient}
    />,
  );
  return { onOpenClient, onBack };
}

function button(name: string) {
  return screen.getByRole("button", { name });
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  openContextualWhatsApp.mockClear();
  api.getWorkoutAssignment.mockRejectedValue(new TypeError("Failed to fetch"));
  api.listWorkoutAssignments.mockResolvedValue({ items: [], nextCursor: null });
  api.listMealAssignments.mockResolvedValue({ items: [], nextCursor: null });
});

describe("ExceptionReviewScreen states", () => {
  it("shows a skeleton while loading", () => {
    api.getException.mockReturnValue(new Promise(() => {}));
    renderScreen();
    expect(screen.getByLabelText("Loading exception")).toBeTruthy();
  });

  it("MFX-9a: a passed name shows no '?' avatar while the item loads, and the header keeps it once detail lands", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockReturnValue(new Promise(() => {}));
    renderScreen(vi.fn(), vi.fn(), "Kavya Nair");
    await screen.findByText("Kavya Nair");
    expect(screen.queryByText("?")).toBeNull();
    expect(screen.queryByLabelText("Loading exception")).toBeNull();
  });

  it("MFX-9a: the loaded client name wins over a differing passed name once detail loads", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen(vi.fn(), vi.fn(), "Old Name");
    await screen.findByText("Kavya Nair");
    expect(screen.queryByText("Old Name")).toBeNull();
    expect(screen.queryByText("?")).toBeNull();
  });

  it("MFX-9a: detail with no name from anywhere keeps the skeleton, never a '?' avatar", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockReturnValue(new Promise(() => {}));
    renderScreen();
    await waitFor(() => expect(api.getException).toHaveBeenCalled());
    await screen.findByLabelText("Loading exception");
    expect(screen.queryByText("?")).toBeNull();
  });

  describe("MFX-9b: next / previous between the client's open items", () => {
    const ID2 = "44444444-4444-4444-8444-444444444444";
    const groups = (ids: Array<[string, string, number]>) => ({
      groups: [
        {
          relationshipId: REL,
          items: ids.map(([id, severity, ageMinutes]) => ({
            id,
            status: "active",
            severity,
            ageMinutes,
          })),
        },
      ],
    });
    beforeEach(() => {
      api.getClientWorkspace.mockResolvedValue(workspace(null));
      api.getException.mockImplementation(async (id: string) =>
        id === ID2
          ? exception({ id: ID2, type: "missed_meal", summary: "Lunch missed." })
          : exception(),
      );
    });

    it("steps through the open items in Attention order, then back", async () => {
      // ID2 is critical and ID attention, so ID2 comes first.
      api.getAttentionGroups.mockResolvedValue(
        groups([
          [ID, "attention", 10],
          [ID2, "critical", 5],
        ]),
      );
      renderScreen(vi.fn(), vi.fn(), "Kavya Nair");
      await screen.findByText("2 of 2");
      expect(api.getException).toHaveBeenLastCalledWith(ID);
      fireEvent.click(button("Previous item"));
      await screen.findByText("1 of 2");
      await waitFor(() => expect(api.getException).toHaveBeenLastCalledWith(ID2));
      fireEvent.click(button("Next item"));
      await screen.findByText("2 of 2");
      await waitFor(() => expect(api.getException).toHaveBeenLastCalledWith(ID));
    });

    it("is hidden with a single open item, and without the list", async () => {
      api.getAttentionGroups.mockResolvedValue(groups([[ID, "critical", 5]]));
      renderScreen(vi.fn(), vi.fn(), "Kavya Nair");
      await screen.findByText("Kavya Nair");
      await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: "Next item" })).toBeNull();
    });

    it("Next still works after noting; navigation never acknowledges or resolves", async () => {
      api.getAttentionGroups.mockResolvedValue(
        groups([
          [ID, "critical", 10],
          [ID2, "critical", 5],
        ]),
      );
      renderScreen(vi.fn(), vi.fn(), "Kavya Nair");
      await screen.findByText("1 of 2");
      expect(api.getException).toHaveBeenLastCalledWith(ID);
      api.acknowledgeException.mockResolvedValue({});
      api.getException.mockImplementation(async (id: string) =>
        id === ID2
          ? exception({ id: ID2 })
          : exception({ status: "acknowledged", acknowledgedAt: "2026-10-20T04:22:00.000Z" }),
      );
      fireEvent.click(button("Noted, keep open"));
      await screen.findByText(/^Noted by you at .* · still open$/);
      expect(api.acknowledgeException).toHaveBeenCalledTimes(1);
      fireEvent.click(button("Next item"));
      await screen.findByText("2 of 2");
      expect(api.acknowledgeException).toHaveBeenCalledTimes(1);
      expect(api.resolveException).not.toHaveBeenCalled();
    });
  });

  it("TM-04g: a 404 shows the not-found state with Back to Attention and nothing live", async () => {
    api.getException.mockRejectedValue(
      new ApiClientError({ code: "NOT_FOUND", message: "x", requestId: "r", status: 404 }),
    );
    const { onBack } = renderScreen();
    await screen.findByText("This item is no longer available");
    fireEvent.click(button("Back to Attention"));
    expect(onBack).toHaveBeenCalled();
    expect(screen.queryByText("Noted, keep open")).toBeNull();
    expect(screen.queryByLabelText("More actions")).toBeNull();
  });

  it("RP-06: an open item offers Remind, Noted keep open, Resolve…, Add note and WhatsApp; no ⋯, no caption", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    expect(screen.getByRole("heading", { name: "Missed workout" })).toBeTruthy();
    expect(screen.getByText("Critical")).toBeTruthy();
    expect(button("Remind Kavya")).toBeTruthy();
    expect(button("Noted, keep open")).toBeTruthy();
    expect(button("Resolve…")).toBeTruthy();
    expect(button("Add note")).toBeTruthy();
    expect(button("WhatsApp")).toBeTruthy();
    expect(screen.queryByLabelText("More actions")).toBeNull();
    expect(screen.queryByText(/Mark reviewed|Nudge|keeps .* in Reviewed/)).toBeNull();
    // Empty rows are left out, never a dash.
    expect(screen.queryByText("—")).toBeNull();
    expect(screen.queryByText(/workout_assignment|mvp\.v2/)).toBeNull();
  });

  it("Noted, keep open acknowledges and shows the state line with Undo; Remind and Resolve… stay", async () => {
    api.getException.mockResolvedValueOnce(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    api.acknowledgeException.mockResolvedValue({});
    api.getException.mockResolvedValue(
      exception({ status: "acknowledged", acknowledgedAt: "2026-10-20T04:22:00.000Z" }),
    );
    fireEvent.click(button("Noted, keep open"));
    await screen.findByText(/^Noted by you at .* · still open$/);
    expect(api.acknowledgeException).toHaveBeenCalledWith(ID, {}, expect.any(String));
    expect(button("Resolve…")).toBeTruthy();
    expect(button("Remind Kavya")).toBeTruthy();
    expect(button("Undo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Noted, keep open" })).toBeNull();
  });

  it("Undo puts a noted item back to open", async () => {
    api.getException.mockResolvedValueOnce(
      exception({ status: "acknowledged", acknowledgedAt: "2026-10-20T04:22:00.000Z" }),
    );
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText(/^Noted by you at .* · still open$/);
    api.undoExceptionAcknowledge.mockResolvedValue({});
    api.getException.mockResolvedValue(exception());
    fireEvent.click(button("Undo"));
    await screen.findByRole("button", { name: "Noted, keep open" });
    expect(api.undoExceptionAcknowledge).toHaveBeenCalledWith(ID, expect.any(String));
  });

  it("Resolve… on an open item notes it first, then resolves with the outcome", async () => {
    api.getException.mockResolvedValueOnce(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    fireEvent.click(button("Resolve…"));
    await screen.findByText("Note (only you)");
    fireEvent.click(screen.getByText("No action needed"));
    api.acknowledgeException.mockResolvedValue({});
    api.resolveException.mockResolvedValue({});
    api.getException.mockResolvedValue(
      exception({
        status: "resolved",
        resolvedAt: "2026-10-17T04:35:00.000Z",
        closedReason: "trainer",
      }),
    );
    fireEvent.click(screen.getByTestId("resolve-confirm"));
    await screen.findByText(/^Resolved by you · /);
    expect(api.acknowledgeException).toHaveBeenCalledTimes(1);
    expect(api.resolveException).toHaveBeenCalledWith(
      ID,
      { note: null, interventionKind: "resolve", outcome: "no_action" },
      expect.any(String),
    );
  });

  it("Resolve → TM-04d sends the trainer's outcome and note → TM-04f read only", async () => {
    api.getException.mockResolvedValueOnce(exception({ status: "acknowledged" }));
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    fireEvent.click(button("Resolve…"));
    await screen.findByText("Note (only you)");
    fireEvent.click(screen.getByText("Talked to Kavya"));
    fireEvent.change(screen.getByLabelText("Note (only you)"), {
      target: { value: "Travelling till Fri" },
    });
    api.resolveException.mockResolvedValue({});
    api.getException.mockResolvedValue(
      exception({
        status: "resolved",
        resolvedAt: "2026-10-17T04:35:00.000Z",
        closedReason: "trainer",
      }),
    );
    fireEvent.click(screen.getByTestId("resolve-confirm"));
    await screen.findByText(/^Resolved by you · .* · Talked to Kavya\.$/);
    expect(api.resolveException).toHaveBeenCalledWith(
      ID,
      { note: "Travelling till Fri", interventionKind: "resolve", outcome: "talked" },
      expect.any(String),
    );
    // Read only: no actions (the sheet's slide-out never ends in happy-dom).
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remind Kavya" })).toBeNull();
    expect(screen.queryByLabelText("More actions")).toBeNull();
  });

  it("a resolve error stays in the sheet as the API's curated text", async () => {
    api.getException.mockResolvedValue(exception({ status: "acknowledged" }));
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    fireEvent.click(button("Resolve…"));
    api.resolveException.mockRejectedValue(
      new ApiClientError({
        code: "INVALID_TRANSITION",
        message: "Exception must be acknowledged before it can be resolved.",
        requestId: "r",
        status: 409,
      }),
    );
    fireEvent.click(await screen.findByTestId("resolve-confirm"));
    await screen.findByText("Exception must be acknowledged before it can be resolved.");
  });

  it("a lost success is success: 409 INVALID_TRANSITION and a re-fetch showing resolved", async () => {
    api.getException.mockResolvedValueOnce(exception({ status: "acknowledged" }));
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    fireEvent.click(button("Resolve…"));
    await screen.findByText("Note (only you)");
    fireEvent.click(screen.getByText("Talked to Kavya"));
    api.resolveException.mockRejectedValue(
      new ApiClientError({
        code: "INVALID_TRANSITION",
        message: "Exception must be acknowledged before it can be resolved.",
        requestId: "r",
        status: 409,
      }),
    );
    api.getException.mockResolvedValue(
      exception({
        status: "resolved",
        resolvedAt: "2026-10-17T04:35:00.000Z",
        closedReason: "trainer",
      }),
    );
    fireEvent.click(screen.getByTestId("resolve-confirm"));
    await screen.findByText(/^Resolved by you · .* · Talked to Kavya\.$/);
    expect(
      screen.queryByText("Exception must be acknowledged before it can be resolved."),
    ).toBeNull();
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });

  it("TM-04i: an ended client is read only: banner, Ended chip, no actions or ⋯", async () => {
    api.getException.mockResolvedValue(exception({ status: "acknowledged" }));
    api.getClientWorkspace.mockResolvedValue(workspace("2026-10-03T12:30:00.000Z"));
    renderScreen();
    await screen.findByText(/This is read only\./);
    expect(screen.getByText(/Fat loss · ended /)).toBeTruthy();
    for (const name of ["Noted, keep open", "Remind Kavya", "Resolve…", "Add note", "WhatsApp"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByLabelText("More actions")).toBeNull();
  });

  it("Remind is offered for unlogged items only, not for logged meals or skips", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    const cases: Array<[string, string]> = [
      ["meal_deviation", "meal_assignment"],
      ["meal_logged_later", "meal_assignment"],
      ["skipped_meal", "meal_assignment"],
      ["skipped_workout", "workout_assignment"],
    ];
    for (const [type, sourceEntityType] of cases) {
      api.getMealAssignment.mockRejectedValue(new TypeError("Failed to fetch"));
      api.getException.mockResolvedValue(exception({ type, sourceEntityType }));
      const view = render(
        <ExceptionReviewScreen exceptionId={ID} onBack={() => {}} onOpenClient={() => {}} />,
      );
      await screen.findByText("Kavya Nair");
      expect(screen.queryByRole("button", { name: "Remind Kavya" })).toBeNull();
      expect(button("Noted, keep open")).toBeTruthy();
      view.unmount();
    }
  });

  it("offers no live actions while ended-ness is unknown (workspace fails)", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockRejectedValue(new Error("boom"));
    renderScreen();
    await screen.findByText("Couldn't check the client's status. Try again.");
    expect(screen.queryByRole("button", { name: "Noted, keep open" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remind Kavya" })).toBeNull();
    expect(button("Try again")).toBeTruthy();
  });

  it("a proven network failure on first load shows the offline banner, not a blame message", async () => {
    api.getException.mockRejectedValue(new TypeError("Network request failed"));
    renderScreen();
    await screen.findByText("You're offline. Reconnect and try again.");
    expect(button("Try again")).toBeTruthy();
  });

  it("a non-network failure is not called offline", async () => {
    api.getException.mockRejectedValue(new TypeError("undefined is not a function"));
    renderScreen();
    await screen.findByText(/Something went wrong|try again/i);
    expect(screen.queryByText("undefined is not a function")).toBeNull();
    expect(screen.queryByText(/offline/i)).toBeNull();
  });

  it("TM-04h: going offline keeps the item and disables Noted and Remind", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    api.acknowledgeException.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fireEvent.click(button("Noted, keep open"));
    await screen.findByText("You're offline. Reviewing and reminding need a connection.");
    expect(button("Noted, keep open").getAttribute("aria-disabled")).toBe("true");
    expect(button("Remind Kavya").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Kavya Nair")).toBeTruthy();
  });

  it("Add note saves through the note contract with one key", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    renderScreen();
    await screen.findByText("Kavya Nair");
    fireEvent.click(button("Add note"));
    await screen.findByRole("heading", { name: "Note for Kavya" });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Shorter sessions" } });
    api.createTrainerNote.mockResolvedValue({});
    fireEvent.click(screen.getByLabelText("Save"));
    await waitFor(() =>
      expect(api.createTrainerNote).toHaveBeenCalledWith(
        REL,
        { body: "Shorter sessions", visibility: "private" },
        expect.any(String),
      ),
    );
  });

  it("WhatsApp opens a wa.me chat with no template; the name and avatar open the profile", async () => {
    api.getException.mockResolvedValue(exception());
    api.getClientWorkspace.mockResolvedValue(workspace(null));
    const { onOpenClient } = renderScreen();
    await screen.findByText("Kavya Nair");
    fireEvent.click(button("WhatsApp"));
    expect(openContextualWhatsApp).toHaveBeenCalledWith({ phoneE164: "919800000001" });
    fireEvent.click(screen.getByTestId("client-name-link"));
    expect(onOpenClient).toHaveBeenCalledWith(REL);
  });
});

describe("state copy and predicates", () => {
  it("formats the banners like the mocks", () => {
    const now = new Date("2026-10-20T00:00:00Z");
    expect(endedBannerText("Kavya", "2026-10-03T12:30:00.000Z", "Asia/Kolkata", now)).toBe(
      "Coaching with Kavya ended on Sat 3 Oct. This is read only.",
    );
    expect(
      resolvedBannerText(
        { resolvedAt: "2026-10-17T04:35:00.000Z", closedReason: "trainer" },
        "Asia/Kolkata",
        now,
      ),
    ).toBe("Resolved by you · Sat 17 Oct, 10:05 am");
    expect(
      resolvedBannerText(
        { resolvedAt: "2026-10-17T04:35:00.000Z", closedReason: "trainer" },
        "Asia/Kolkata",
        now,
        resolvedOutcomePhrase("talked", "Rohan"),
      ),
    ).toBe("Resolved by you · Sat 17 Oct, 10:05 am · Talked to Rohan.");
    expect(notedStateLine("2026-10-20T04:22:00.000Z", "Asia/Kolkata")).toBe(
      "Noted by you at 9:52 am · still open",
    );
    expect(notedStateLine(null, "Asia/Kolkata")).toBe("Noted · still open");
    expect(offlineBannerText(true)).toBe(
      "You're offline. Reviewing and reminding need a connection.",
    );
    expect(
      exceptionHeaderSubtitle({
        goalShort: "Fat loss",
        weekNumber: 6,
        ageLabel: "since 5 d",
        endedDay: null,
      }),
    ).toBe("Fat loss · week 6 · since 5 d");
  });

  it("builds This week from persisted assignments, as counts", () => {
    const dates = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
    const week = exceptionWeekModel({
      dates,
      today: "2026-11-14",
      workouts: [
        { localDate: "2026-11-10", status: "missed" },
        { localDate: "2026-11-12", status: "missed" },
        { localDate: "2026-11-15", status: "pending" },
      ],
      meals: [
        { localDate: "2026-11-09", status: "confirmed" },
        { localDate: "2026-11-09", status: "pending" },
      ],
    });
    expect(week.days.map((day) => day.mark)).toEqual([
      "rest",
      "missed",
      "rest",
      "missed",
      "rest",
      "today",
      "upcoming",
    ]);
    expect(week.days.map((day) => day.letter).join("")).toBe("MTWTFSS");
    expect([week.workoutsDone, week.workoutsPlanned, week.mealsLogged, week.mealsPlanned]).toEqual([0, 3, 1, 2]);
  });

  it("isNetworkFailure is true only for proven network failures", () => {
    expect(isNetworkFailure(new TypeError("Network request failed"))).toBe(true);
    expect(isNetworkFailure(new TypeError("x is not a function"))).toBe(false);
    expect(isNetworkFailure(new Error("fetch"))).toBe(false);
    expect(
      isNetworkFailure(
        new ApiClientError({ code: "NETWORK_ERROR", message: "m", requestId: "", status: 0 }),
      ),
    ).toBe(true);
    expect(
      isNetworkFailure(
        new ApiClientError({ code: "X", message: "m", requestId: "r", status: 500 }),
      ),
    ).toBe(false);
    expect(isNotFound(new ApiClientError({ code: "N", message: "m", requestId: "r", status: 404 }))).toBe(true);
  });
});
