/**
 * Client status (Z12-53 TM-03*, frames TM-03a–i): kcal from the week read
 * model, Reminders card, ended overview with Reactivate. DOM-shaped harness:
 * proves copy and behaviour, not layout; the visual check is the authority there.
 */
import { describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import { clientWorkspaceSchema, responsivenessResponseSchema } from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";
import { reminderLine, weekDayCells } from "./model";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const RID = "1b65e3ad-84cf-4fe1-a546-0d62656c2c79";
const UID = "a0a69e20-297d-4101-a5e2-ecce9b8491cb";
const PV = "6d0f2a64-3c1b-4f6e-9a10-7b6f4e0c1d11";

function workspace(over: { ended: boolean; traineeTz?: string; endedAt?: string; wa?: string }) {
  return clientWorkspaceSchema.parse({
    header: {
      relationshipId: RID,
      traineeDisplayName: "Kavya Nair",
      onboardingStatus: over.ended ? "ended" : "coaching_ready",
      effectivePlan: null,
      goalShort: "Lose 4 kg",
      renewalState: null,
      startedAt: "2026-07-06T04:00:00.000Z",
      adherenceState: "on_track",
      traineeProfile: { displayName: "Kavya Nair", age: null, gender: null },
      traineeTimezone: over.traineeTz ?? "Asia/Kolkata",
      hasCustomMealTimes: false,
      trainerWhatsappE164: null,
      clientWhatsappE164: over.wa ?? null,
      endedAt: over.ended ? (over.endedAt ?? "2026-10-03T10:00:00.000Z") : null,
    },
    overview: {
      openException: null,
      nextCheckin: null,
      recentActivity: [
        {
          type: "workout",
          id: UID,
          occurredAt: "2026-11-10T04:00:00.000Z",
          localDate: "2026-11-10",
          title: "Lower body A",
          state: "completed",
          planVersionId: PV,
        },
      ],
      progress: { measurements: [], entries: [], media: [] },
    },
    plan: { plan: null, version: null },
    configuration: { configuration: null, subscription: null },
    history: { relationshipId: RID },
  });
}

const responsiveness = responsivenessResponseSchema.parse({
  label: "responds",
  counts: { sent: 7, opened: 6, loggedAfter: 5, loggedBefore: 1 },
});

const api = {
  getActivityFeed: vi.fn<
    (query: Record<string, unknown>) => Promise<{ events: unknown[]; nextCursor: null }>
  >(async () => ({ events: [], nextCursor: null })),
  getClientWorkspace: vi.fn(),
  listExceptions: vi.fn(),
  nudgeActivity: vi.fn(),
  listWorkoutAssignments: vi.fn(async () => ({ items: [], nextCursor: null })),
  listMealAssignments: vi.fn(async () => ({ items: [], nextCursor: null })),
  listTrainerNotes: vi.fn<
    (
      rid: string,
      query?: { limit?: number; cursor?: string },
    ) => Promise<{ items: ReturnType<typeof note>[]; nextCursor: string | null }>
  >(async () => ({ items: [], nextCursor: null })),
  getWorkspaceWeek: vi.fn(async () => ({
    start: "2026-11-09",
    workouts: { assigned: 4, completed: 2 },
    meals: { assigned: 25, logged: 18 },
    days: [],
    todayNutrition: {
      date: "2026-11-11",
      logged: { kcal: 410, proteinG: 20, carbsG: 40, fatG: 10 },
      assigned: { kcal: 1950, proteinG: 120, carbsG: 200, fatG: 60 },
    },
  })),
  getResponsiveness: vi.fn(async () => responsiveness),
  listCheckins: vi.fn(async () => ({ items: [], nextCursor: null })),
  getOnboardingResponse: vi.fn(async () => {
    throw new ApiClientError({ status: 404, code: "NOT_FOUND", message: "Not found.", requestId: "r" });
  }),
  createTrainerNote: vi.fn(async () => ({})),
  endRelationship: vi.fn<
    (id: string, body: { reason?: string }, key: string) => Promise<unknown>
  >(async () => ({})),
  requestReactivation: vi.fn(async () => ({
    requestId: "b2c3d4e5-f6a7-4890-b123-456789abcdef",
    status: "pending" as const,
  })),
};
const auth = mockAuth({ api, me: { timezone: "Asia/Kolkata" } });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));

// The real Screen's RefreshControl is a native gesture; expose its handler as a button.
vi.mock("../../components/Screen", () => ({
  PAGE_PADDING: 17,
  Screen: ({ children, onRefresh }: { children: React.ReactNode; onRefresh?: () => void }) => (
    <div>
      <button type="button" onClick={onRefresh}>
        Pull to refresh
      </button>
      {children}
    </div>
  ),
}));

const { ClientStatusScreen } = await import("../ClientStatusScreen");
const { clearTrainerCache, readTrainerCache, setTrainerCacheOwner } = await import("../cache");

const TRAINER_A = "6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f";
const TRAINER_B = "0b9e8d7c-6a5f-4e3d-9c2b-1a0f9e8d7c6b";

function renderScreen() {
  render(
    <ClientStatusScreen
      relationshipId={RID}
      displayName="Kavya Nair"
      onBack={() => {}}
      onOpenException={() => {}}
      onOpenCheckin={() => {}}
    />,
  );
}

describe("model", () => {
  it("words the reminder line without percentages", () => {
    expect(reminderLine(responsiveness)).toBe(
      "Responds to reminders · Logged 5 of 7 after a reminder · 6 opened",
    );
  });

  it("marks each day by its workout and counts its meals", () => {
    const cells = weekDayCells(
      "Asia/Kolkata",
      ["2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"],
      [
        { localDate: "2026-09-28", status: "completed" },
        { localDate: "2026-09-30", status: "missed" },
        { localDate: "2026-10-01", status: "skipped" },
        { localDate: "2026-10-02", status: "assigned" },
      ],
      [
        { localDate: "2026-09-28", status: "confirmed" },
        { localDate: "2026-09-28", status: "pending" },
        { localDate: "2026-09-29", status: "overdue" },
      ],
    );
    expect(cells.map((c) => c.mark)).toEqual(["done", "none", "missed", "skipped", "planned"]);
    expect(cells.map((c) => c.letter).join("")).toBe("MTWTF");
    expect(cells[0]!.meals).toEqual({ done: 1, total: 2 });
    expect(cells[1]!.meals).toEqual({ done: 0, total: 1 });
    expect(cells[2]!.meals).toBeNull();
  });

  it("a missed workout wins over a finished one on the same day", () => {
    const [cell] = weekDayCells(
      "Asia/Kolkata",
      ["2026-09-28"],
      [
        { localDate: "2026-09-28", status: "completed" },
        { localDate: "2026-09-28", status: "missed" },
      ],
      [],
    );
    expect(cell!.mark).toBe("missed");
  });
});

/** The day's kcal against the plan, as the ring reads it out. */
const KCAL = "410 of 1,950 kcal";

describe("ClientStatusScreen", () => {
  it("active client: kcal against the plan, Reminders card, Recent activity", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    renderScreen();
    await screen.findByLabelText(KCAL);
    expect(screen.getByText("Reminders")).toBeTruthy();
    expect(screen.getByText(/Responds to reminders/)).toBeTruthy();
    expect(screen.getByText("Recent activity")).toBeTruthy();
    expect(screen.getByText("Lower body A")).toBeTruthy();
    // No workout in this week's read: a dash, not "0 / 0".
    expect(screen.getByText("None this week")).toBeTruthy();
    expect(screen.getByText("Today's food")).toBeTruthy();
    expect(screen.queryByText("Reactivate")).toBeNull();
  });

  it("Remind… offers only unlogged items: logged meals (deviation, logged later) are not offered", async () => {
    const item = (id: string, type: string, source: string) => ({
      id,
      coachingRelationshipId: RID,
      type,
      severity: "warning",
      status: "active",
      sourceEntityType: type === "missed_workout" ? "workout_assignment" : "meal_assignment",
      sourceEntityId: UID,
      summary: `${type} summary`,
      details: { localDate: "2026-11-17", mealName: source, workoutDayName: source },
      detectedAt: "2026-11-17T04:00:00.000Z",
    });
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    api.listExceptions.mockResolvedValue({
      items: [
        item("e1", "meal_deviation", "Dinner"),
        item("e2", "meal_logged_later", "Lunch"),
      ],
      nextCursor: null,
    });
    renderScreen();
    await screen.findByLabelText(KCAL);
    fireEvent.click(screen.getByText("Remind…"));
    await screen.findByText("Nothing open to remind about");
    expect(screen.queryByText("Remind Kavya")).toBeNull();

    api.listExceptions.mockResolvedValue({
      items: [item("e1", "meal_deviation", "Dinner"), item("e3", "missed_workout", "Lower body A")],
      nextCursor: null,
    });
    fireEvent.click(screen.getByText("Remind…"));
    await screen.findByText("Remind Kavya");
    // Body is filled in a useEffect one tick after the heading (NudgeSheet).
    expect(
      await screen.findByText("Lower body A is waiting. Can you fit it in soon?"),
    ).toBeTruthy();
  });

  describe("stale nudge item (D-DPF-4)", () => {
    const staleItem = (id: string, type: string, source: string) => ({
      id,
      coachingRelationshipId: RID,
      type,
      severity: "warning",
      status: "active",
      sourceEntityType: type === "missed_workout" ? "workout_assignment" : "meal_assignment",
      sourceEntityId: UID,
      summary: `${type} summary`,
      details: { localDate: "2026-11-17", mealName: source, workoutDayName: source },
      detectedAt: "2026-11-17T04:00:00.000Z",
    });
    const notFound = () =>
      new ApiClientError({
        status: 404,
        code: "ACTIVITY_NOT_FOUND",
        message: "That item is no longer open. Pick another or close this.",
        requestId: "r",
      });

    it("refetches and selects the first item left", async () => {
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
      api.listExceptions.mockResolvedValue({
        items: [staleItem("e3", "missed_workout", "Lower body A")],
        nextCursor: null,
      });
      api.nudgeActivity.mockRejectedValueOnce(notFound());
      renderScreen();
      await screen.findByLabelText(KCAL);
      fireEvent.click(screen.getByText("Remind…"));
      await screen.findByText("Remind Kavya");
      await screen.findByText("Lower body A is waiting. Can you fit it in soon?");
      api.listExceptions.mockResolvedValueOnce({
        items: [staleItem("e4", "overdue_meal", "Dinner")],
        nextCursor: null,
      });
      fireEvent.click(screen.getByText("Send reminder"));
      expect(
        await screen.findByText("Dinner wasn't logged on Tue. Can you add it, even roughly?"),
      ).toBeTruthy();
      expect(screen.queryByText(/not found/i)).toBeNull();
      expect(screen.queryByText("That item is no longer open. Pick another or close this.")).toBeNull();
    });

    it("closes the sheet with the existing toast when nothing is left", async () => {
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
      api.listExceptions.mockResolvedValue({
        items: [staleItem("e3", "missed_workout", "Lower body A")],
        nextCursor: null,
      });
      api.nudgeActivity.mockRejectedValueOnce(notFound());
      renderScreen();
      await screen.findByLabelText(KCAL);
      fireEvent.click(screen.getByText("Remind…"));
      await screen.findByText("Remind Kavya");
      await screen.findByText("Lower body A is waiting. Can you fit it in soon?");
      api.listExceptions.mockResolvedValueOnce({ items: [], nextCursor: null });
      fireEvent.click(screen.getByText("Send reminder"));
      await screen.findByText("Nothing open to remind about");
      await waitFor(() => expect(screen.queryByText("Remind Kavya")).toBeNull());
    });
  });

  it("ended client: read-only banner, Reactivate, no live week/responsiveness", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: true }));
    api.getWorkspaceWeek.mockClear();
    api.getResponsiveness.mockClear();
    renderScreen();
    await screen.findByText(/Coaching ended on Sat 3 Oct/);
    expect(screen.getByText(/History is read only/)).toBeTruthy();
    expect(screen.getByText("Reactivate")).toBeTruthy();
    expect(screen.getByText("No plan since Sat 3 Oct")).toBeTruthy();
    expect(screen.getByText("No check-ins after coaching ended")).toBeTruthy();
    // Nothing can be sent to a client who is no longer coached, and nothing planned.
    expect(screen.queryByText("WhatsApp")).toBeNull();
    expect(screen.queryByText("Remind…")).toBeNull();
    expect(screen.queryByText("Today's food")).toBeNull();
    for (const gone of ["plan", "activity"]) {
      expect(screen.queryByTestId(`client-tab-${gone}`)).toBeNull();
    }
    for (const kept of ["overview", "progress", "checkins", "notes"]) {
      expect(screen.getByTestId(`client-tab-${kept}`)).toBeTruthy();
    }
    expect(screen.queryByText("Reminders")).toBeNull();
    expect(api.getWorkspaceWeek).not.toHaveBeenCalled();
    expect(api.getResponsiveness).not.toHaveBeenCalled();
  });

  it("ended client: dates follow the client's zone, not the trainer's", async () => {
    // Trainer is in Kolkata; the client is in Los Angeles. 19:00 UTC Sat 3 Oct is
    // 00:30 Sun 4 Oct for the trainer but still Sat 3 Oct for the client.
    api.getClientWorkspace.mockResolvedValue(
      workspace({ ended: true, traineeTz: "America/Los_Angeles", endedAt: "2026-10-03T19:00:00.000Z" }),
    );
    renderScreen();
    await screen.findByText(/Coaching ended on Sat 3 Oct/);
    expect(screen.getByText("No plan since Sat 3 Oct")).toBeTruthy();
  });

  it("ended client: Reactivate sheet sends the rejoin invite", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: true }));
    api.requestReactivation.mockClear();
    renderScreen();
    await screen.findByText("Reactivate");
    fireEvent.click(screen.getByText("Reactivate"));
    await screen.findByText("Reactivate Kavya?");
    expect(screen.getByText(/gets a WhatsApp invite to rejoin/)).toBeTruthy();
    fireEvent.click(screen.getByText("Send invite to rejoin"));
    await waitFor(() => expect(api.requestReactivation).toHaveBeenCalled());
    expect(api.requestReactivation).toHaveBeenCalledWith(
      RID,
      {},
      expect.any(String),
    );
    await screen.findByText("Rejoin invite sent");
  });

  it("a rejoin invite that can't go says why in the sheet itself (D-MFX1-49)", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: true }));
    api.requestReactivation.mockRejectedValueOnce(
      new ApiClientError({
        code: "RECIPIENT_UNAVAILABLE",
        message: "This client no longer has a FitBud account.",
        requestId: "req-1",
        status: 409,
      }),
    );
    renderScreen();
    fireEvent.click(await screen.findByText("Reactivate"));
    fireEvent.click(await screen.findByText("Send invite to rejoin"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "This client no longer has a FitBud account.",
    );
    expect(screen.getByText("Reactivate Kavya?")).toBeTruthy();
    // Trying again starts clean.
    fireEvent.click(screen.getByText("Send invite to rejoin"));
    await screen.findByText("Rejoin invite sent");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  describe("End coaching (D-MFX1-31)", () => {
    const openSheet = async () => {
      renderScreen();
      await screen.findByLabelText(KCAL);
      fireEvent.click(screen.getByLabelText("More"));
      fireEvent.click(await screen.findByTestId("client-end-coaching"));
      await screen.findByText("End coaching with Kavya Nair?");
    };

    it("asks first, then the page turns read-only with Reactivate on it", async () => {
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
      api.endRelationship.mockClear();
      await openSheet();
      expect(screen.getByText(/Plans and reminders stop today\. You can reactivate later\./)).toBeTruthy();
      expect(api.endRelationship).not.toHaveBeenCalled();
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: true }));
      fireEvent.click(screen.getByTestId("client-end-confirm"));
      await screen.findByText("Coaching with Kavya has ended");
      expect(api.endRelationship).toHaveBeenCalledTimes(1);
      expect(api.endRelationship).toHaveBeenCalledWith(RID, {}, expect.any(String));
      await screen.findByText(/History is read only/);
      expect(screen.getByText("Reactivate")).toBeTruthy();
      fireEvent.click(screen.getByLabelText("More"));
      await screen.findByText("Copy FitBud web link");
      expect(screen.queryByTestId("client-end-coaching")).toBeNull();
    });

    it("Cancel ends nothing", async () => {
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
      api.endRelationship.mockClear();
      await openSheet();
      fireEvent.click(screen.getByText("Cancel"));
      await waitFor(() => expect(screen.queryByText("End coaching with Kavya Nair?")).toBeNull());
      expect(api.endRelationship).not.toHaveBeenCalled();
    });

    it("a failure stays on the sheet with a plain reason; trying again ends it", async () => {
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
      api.endRelationship.mockClear();
      api.endRelationship.mockRejectedValueOnce(new TypeError("Network request failed"));
      await openSheet();
      fireEvent.click(screen.getByTestId("client-end-confirm"));
      await screen.findByText("You’re offline. Try again when you’re back.");
      expect(screen.getByText("End coaching with Kavya Nair?")).toBeTruthy();
      fireEvent.click(screen.getByTestId("client-end-confirm"));
      await screen.findByText("Coaching with Kavya has ended");
      expect(api.endRelationship).toHaveBeenCalledTimes(2);
    });

    it("coaching already ended elsewhere counts as done", async () => {
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
      await openSheet();
      api.getClientWorkspace.mockResolvedValue(workspace({ ended: true }));
      api.endRelationship.mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: "RELATIONSHIP_ALREADY_ENDED",
          message: "This coaching relationship has already ended.",
          requestId: "r",
        }),
      );
      fireEvent.click(screen.getByTestId("client-end-confirm"));
      await screen.findByText("Coaching with Kavya has ended");
      await screen.findByText(/History is read only/);
    });
  });

  it("a load started for trainer A that resolves after B signs in writes nothing under B (Z12-33)", async () => {
    clearTrainerCache();
    setTrainerCacheOwner(null);
    setTrainerCacheOwner(TRAINER_A);
    let resolveWorkspace: (value: ReturnType<typeof workspace>) => void = () => undefined;
    api.getClientWorkspace.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveWorkspace = resolve;
      }),
    );
    renderScreen();
    await waitFor(() => expect(api.getClientWorkspace).toHaveBeenCalled());

    // A signs out and B signs in while A's fetch is still in flight, in the
    // order AuthProvider runs them (sign-out clear, then B's `/me`).
    clearTrainerCache();
    setTrainerCacheOwner(null);
    setTrainerCacheOwner(TRAINER_B);

    resolveWorkspace(workspace({ ended: false }));
    // The activity on screen proves the load reached its cache write.
    await screen.findByText("Lower body A");
    expect(readTrainerCache(`trainer:client:${RID}`)).toBeNull();
    for (let index = 0; index < localStorage.length; index += 1) {
      expect(localStorage.key(index)?.startsWith("trainer:")).toBe(false);
    }
    clearTrainerCache();
    setTrainerCacheOwner(null);
  });

  it("Z14-3: paints the kept snapshot, and a server error keeps it with the retry banner", async () => {
    clearTrainerCache();
    setTrainerCacheOwner(null);
    setTrainerCacheOwner(TRAINER_A);
    // First visit: a good load leaves the snapshot behind.
    api.getClientWorkspace.mockResolvedValueOnce(workspace({ ended: false }));
    const first = render(
      <ClientStatusScreen
        relationshipId={RID}
        displayName="Kavya Nair"
        onBack={() => {}}
        onOpenException={() => {}}
        onOpenCheckin={() => {}}
      />,
    );
    await screen.findByText("Lower body A");
    first.unmount();
    expect(readTrainerCache(`trainer:client:${RID}`)).not.toBeNull();

    // Second visit: the snapshot is on screen before the read answers, then the
    // read fails on the server. The page keeps the snapshot and says so.
    let fail: (reason: unknown) => void = () => undefined;
    api.getClientWorkspace.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    renderScreen();
    expect(screen.getByText("Lower body A")).toBeTruthy();
    expect(screen.getByLabelText(KCAL)).toBeTruthy();
    expect(screen.queryByText("Couldn't load. Pull to try again.")).toBeNull();

    fail(new ApiClientError({ status: 500, code: "INTERNAL_ERROR", message: "Something went wrong.", requestId: "req-1" }));
    expect(await screen.findByText("Couldn't load. Pull to try again.")).toBeTruthy();
    expect(screen.getByText("Lower body A")).toBeTruthy();
    expect(screen.queryByText(/Couldn’t load Kavya’s page/)).toBeNull();
    clearTrainerCache();
    setTrainerCacheOwner(null);
  });
});

const note = (n: number, visibility: "private" | "client") => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  coachingRelationshipId: RID,
  trainerUserId: UID,
  checkinId: null,
  body: `Coach note ${n}`,
  visibility,
  subjectType: null,
  subjectId: null,
  sharedAt: null,
  seenAt: null,
  createdAt: `2026-11-${String(14 - n).padStart(2, "0")}T04:00:00.000Z`,
  updatedAt: "2026-11-14T04:00:00.000Z",
});

describe("ClientStatusScreen first steps", () => {
  type Workspace = ReturnType<typeof workspace>;
  function show(change: (ws: Workspace) => Workspace) {
    clearTrainerCache();
    api.getClientWorkspace.mockResolvedValue(change(workspace({ ended: false })));
    render(
      <ClientStatusScreen
        relationshipId={RID}
        displayName="Kavya Nair"
        onBack={() => {}}
        onOpenException={() => {}}
        onOpenCheckin={() => {}}
        onEditPlan={() => {}}
      />,
    );
  }
  const plan = {
    plan: {
      id: UID,
      coachingRelationshipId: RID,
      title: "Home strength",
      createdAt: "2026-11-10T04:00:00.000Z",
      updatedAt: "2026-11-10T04:00:00.000Z",
    },
    version: { id: PV, versionNumber: 1 },
  } as Workspace["plan"];

  it("a sent intake is reviewed here, not on web", async () => {
    show((ws) => ({ ...ws, header: { ...ws.header, onboardingStatus: "onboarding_submitted" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Review intake" }));
    expect(screen.getByText("Intake")).toBeTruthy();
    expect(screen.queryByText(/web/)).toBeNull();
  });

  it("a ready client is set up before a plan is built", async () => {
    show((ws) => ws);
    fireEvent.click(await screen.findByRole("button", { name: "Set up coaching" }));
    expect(screen.getByText("Coaching setup")).toBeTruthy();
    expect(screen.queryByText("Kavya has no plan yet")).toBeNull();
  });

  it("a plan published before the setup is named as not scheduled", async () => {
    show((ws) => ({ ...ws, plan }));
    expect(await screen.findByText("Kavya’s plan isn’t on the schedule yet")).toBeTruthy();
  });

  it("once set up, the plan is next", async () => {
    show((ws) => ({
      ...ws,
      configuration: {
        configuration: {
          checkin: { cadence: "weekly" },
        } as Workspace["configuration"]["configuration"],
        subscription: null,
      },
    }));
    expect(await screen.findByText("Kavya has no plan yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set up coaching" })).toBeNull();
  });
});

describe("ClientStatusScreen profile (Z14-24)", () => {
  it("loading: the header and action row paint at once; the cards show their titles with skeletons, no zeros", async () => {
    clearTrainerCache();
    setTrainerCacheOwner(null);
    setTrainerCacheOwner(TRAINER_A);
    api.getClientWorkspace.mockReturnValueOnce(new Promise(() => undefined));
    renderScreen();
    expect(screen.getByText("Kavya Nair")).toBeTruthy();
    expect(screen.getByText("WhatsApp")).toBeTruthy();
    expect(screen.getByText("Remind…")).toBeTruthy();
    expect(screen.getByLabelText("Add note")).toBeTruthy();
    for (const title of ["At a glance", "Today's food", "Coaching", "Recent activity"]) {
      expect(screen.getByLabelText(`${title}, loading`)).toBeTruthy();
    }
    expect(screen.queryByText(/0 of 0/)).toBeNull();
    expect(screen.queryByText("No WhatsApp number on file")).toBeNull();
    expect(screen.queryByText("Nothing logged yet.")).toBeNull();
    expect(screen.queryByText("–")).toBeNull();
    clearTrainerCache();
    setTrainerCacheOwner(null);
  });

  it("Remind… and WhatsApp are disabled while pending and enabled once the first answer brings a number", async () => {
    clearTrainerCache();
    setTrainerCacheOwner(null);
    setTrainerCacheOwner(TRAINER_A);
    let release: (w: ReturnType<typeof workspace>) => void = () => undefined;
    api.getClientWorkspace.mockImplementationOnce(
      () => new Promise((resolve) => { release = resolve; }),
    );
    renderScreen();
    const disabledOf = (label: string) =>
      screen.getByText(label).closest("[aria-disabled]")?.getAttribute("aria-disabled");
    expect(disabledOf("Remind…")).toBe("true");
    expect(disabledOf("WhatsApp")).toBe("true");
    release(workspace({ ended: false, wa: "+919876543210" }));
    await screen.findByLabelText(KCAL);
    await waitFor(() => expect(disabledOf("Remind…")).not.toBe("true"));
    expect(disabledOf("WhatsApp")).not.toBe("true");
    clearTrainerCache();
    setTrainerCacheOwner(null);
  });

  it("Add note is in the header only; the menu has three rows and Close", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    renderScreen();
    await screen.findByLabelText(KCAL);
    expect(screen.getAllByLabelText("Add note")).toHaveLength(1);
    expect(screen.queryByText("Edit plan")).toBeNull();
    fireEvent.click(screen.getByLabelText("More"));
    expect(await screen.findByText("Goal, intake and limitations")).toBeTruthy();
    expect(screen.getByText("Log in person for Kavya")).toBeTruthy();
    expect(screen.getByText("Copy FitBud web link")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(screen.getAllByLabelText("Add note")).toHaveLength(1);
  });

  it("Copy FitBud web link copies once and shows the existing toast", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(globalThis.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    renderScreen();
    await screen.findByLabelText(KCAL);
    fireEvent.click(screen.getByLabelText("More"));
    fireEvent.click(await screen.findByText("Copy FitBud web link"));
    expect(await screen.findByText("Link copied")).toBeTruthy();
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("the newest note is on the Overview with who can see it, and leads to all of them", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    api.listTrainerNotes.mockResolvedValueOnce({ items: [note(1, "client")], nextCursor: "1" });
    renderScreen();
    fireEvent.click(await screen.findByText("Coach note 1"));
    expect(api.listTrainerNotes).toHaveBeenCalledWith(RID, { limit: 1 });
    await waitFor(() => expect(api.listTrainerNotes).toHaveBeenCalledWith(RID, { limit: 30 }));
    expect(screen.getByTestId("client-tab-notes").getAttribute("aria-selected")).toBe("true");
  });

  it("Add note opens the one note sheet; Only me saves as private through the contract", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    renderScreen();
    await screen.findByLabelText(KCAL);
    fireEvent.click(screen.getByLabelText("Add note"));
    await screen.findByRole("heading", { name: "Note for Kavya" });
    expect(screen.getByText("Only you can see this note.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Check the knee" } });
    fireEvent.click(screen.getByLabelText("Save"));
    await waitFor(() =>
      expect(api.createTrainerNote).toHaveBeenCalledWith(
        RID,
        { body: "Check the knee", visibility: "private" },
        expect.any(String),
      ),
    );
    expect(await screen.findByText("Note saved")).toBeTruthy();
  });

  it("ended client: Add note is off and no note sheet opens", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: true }));
    renderScreen();
    await screen.findByText("Reactivate");
    expect(screen.getByLabelText("Add note").closest("[aria-disabled]")?.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByLabelText("Add note"));
    expect(screen.queryByRole("heading", { name: "Note for Kavya" })).toBeNull();
  });

  it("the Notes tab lists every note under the same header", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    renderScreen();
    await screen.findByLabelText(KCAL);
    api.listTrainerNotes.mockResolvedValueOnce({
      items: [note(1, "client"), note(2, "private")],
      nextCursor: null,
    });
    fireEvent.click(screen.getByTestId("client-tab-notes"));
    await screen.findByText("Coach note 2");
    expect(screen.getAllByTestId("note-row")).toHaveLength(2);
    expect(screen.getByText(/Kavya sees it · /)).toBeTruthy();
    expect(screen.getByText(/Only you · /)).toBeTruthy();
    expect(screen.getByText("Kavya Nair")).toBeTruthy();
  });

  it("the Activity tab opens on changes from the plan; View log shows everything", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ ended: false }));
    api.getActivityFeed.mockResolvedValue({ events: [], nextCursor: null });
    renderScreen();
    await screen.findByLabelText(KCAL);
    fireEvent.click(screen.getByTestId("client-tab-activity"));
    await screen.findByText("No changes yet");
    expect(api.getActivityFeed).toHaveBeenLastCalledWith(
      expect.objectContaining({ rid: RID, changes: true }),
    );
    expect(api.getActivityFeed.mock.calls.at(-1)![0]).not.toHaveProperty("since");
    fireEvent.click(screen.getByText("View log"));
    await waitFor(() =>
      expect(api.getActivityFeed.mock.calls.at(-1)![0]).not.toHaveProperty("changes"),
    );
    expect(api.getActivityFeed.mock.calls.at(-1)![0]).toHaveProperty("since");
  });

  it("recent activity says when a workout was not done, and leaves out one still ahead", async () => {
    const base = workspace({ ended: false });
    const row = base.overview.recentActivity[0]!;
    api.getClientWorkspace.mockResolvedValue({
      ...base,
      overview: {
        ...base.overview,
        recentActivity: [
          { ...row, id: "w1", title: "Upper body A", state: "assigned" },
          { ...row, id: "w2", title: "Lower body A", state: "missed" },
        ],
      },
    });
    renderScreen();
    expect(await screen.findByText(/^Missed · /)).toBeTruthy();
    expect(screen.queryByText("Upper body A")).toBeNull();
  });
});
