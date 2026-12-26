/** Resolve several from the exception screen (F-MFX1-2). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const api = {
  getException: vi.fn(),
  getAttentionGroups: vi.fn(),
  getClientWorkspace: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  listWorkoutAssignments: vi.fn(),
  listMealAssignments: vi.fn(),
  acknowledgeException: vi.fn(),
  resolveException: vi.fn(),
  bulkResolveExceptions: vi.fn(),
  undoBulkResolveExceptions: vi.fn(),
};
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => mockAuth({ api, me: null }) }));
vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));

import { clearTrainerCache, setTrainerCacheOwner } from "./cache";
import { ExceptionReviewScreen } from "./ExceptionReviewScreen";

const REL = "22222222-2222-4222-8222-222222222222";
const BULK = "33333333-3333-4333-8333-333333333333";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B, CHANGE] = [uuid(1), uuid(2), uuid(9)];
const TYPES: Record<string, string> = { [CHANGE]: "meal_deviation" };

let statuses: Record<string, string>;
let endedAt: string | null;

beforeEach(() => {
  clearTrainerCache();
  setTrainerCacheOwner(null);
  setTrainerCacheOwner(uuid(70));
  Object.values(api).forEach((fn) => fn.mockReset());
  statuses = { [A]: "active", [B]: "active", [CHANGE]: "active" };
  endedAt = null;
  api.getException.mockImplementation(async (id: string) => ({
    id,
    coachingRelationshipId: REL,
    type: TYPES[id] ?? "missed_workout",
    severity: "critical",
    status: statuses[id],
    ruleVersion: "mvp.v2",
    sourceEntityType: "workout_assignment",
    sourceEntityId: uuid(50),
    summary: "Missed workout",
    details: { localDate: "2026-10-13", workoutDayName: "Lower body A" },
    detectedAt: "2026-10-14T00:05:00.000Z",
    activatedAt: null,
    acknowledgedAt: null,
    resolvedAt: statuses[id] === "resolved" ? "2026-10-15T00:05:00.000Z" : null,
    closedReason: null,
    createdAt: "2026-10-14T00:05:00.000Z",
    updatedAt: "2026-10-14T00:05:00.000Z",
    actions: [],
  }));
  api.getAttentionGroups.mockResolvedValue({
    groups: [
      {
        relationshipId: REL,
        items: [A, B, CHANGE].map((id, index) => ({
          id,
          type: TYPES[id] ?? "missed_workout",
          severity: "critical",
          status: "active",
          ageMinutes: 9000 - index,
          summary: "Missed workout",
          details: null,
        })),
      },
    ],
  });
  api.getClientWorkspace.mockImplementation(async () => ({
    header: {
      traineeDisplayName: "Kavya Nair",
      clientWhatsappE164: null,
      traineeTimezone: "Asia/Kolkata",
      goalShort: "Fat loss",
      startedAt: "2026-09-01T00:00:00.000Z",
      endedAt,
    },
  }));
  api.getWorkoutAssignment.mockRejectedValue(new TypeError("Failed to fetch"));
  api.listWorkoutAssignments.mockResolvedValue({ items: [], nextCursor: null });
  api.listMealAssignments.mockResolvedValue({ items: [], nextCursor: null });
  api.bulkResolveExceptions.mockImplementation(
    async (body: { exceptionIds: string[] }) => {
      body.exceptionIds.forEach((id) => (statuses[id] = "resolved"));
      return {
        bulkId: BULK,
        relationshipId: REL,
        resolvedCount: body.exceptionIds.length,
        skippedCount: 0,
        items: body.exceptionIds.map((id) => ({ id, status: "resolved" })),
        resolvedAt: null,
        undoExpiresAt: null,
      };
    },
  );
});

const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));

function mount() {
  render(<ExceptionReviewScreen exceptionId={A} onBack={vi.fn()} onOpenClient={vi.fn()} />);
}

async function resolveBoth() {
  fireEvent.click(await screen.findByTestId("exception-resolve-several"));
  press("bulk-select-all");
  press("bulk-next");
  press("bulk-confirm");
  await screen.findByTestId("bulk-result-list");
}

describe("ExceptionReviewScreen resolve several", () => {
  it("resolves this item with the others, then opens the one still open", async () => {
    mount();
    await resolveBoth();
    expect(api.bulkResolveExceptions).toHaveBeenCalledWith(
      { relationshipId: REL, exceptionIds: [A, B], outcome: "talked", note: null },
      expect.any(String),
    );
    fireEvent.click(screen.getByRole("button", { name: "Review meal change item" }));
    await waitFor(() =>
      expect(screen.getByTestId("exception-pager-label").textContent).toBe("3 of 3"),
    );
    await screen.findByTestId("exception-resolve");
    expect(screen.queryByTestId("exception-resolve-several")).toBeNull();
    // Stepping back: the resolved item is read only, with its outcome's line.
    press("exception-prev-item");
    await screen.findByTestId("exception-state-line");
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });

  it("Undo makes this item live again", async () => {
    mount();
    await resolveBoth();
    api.undoBulkResolveExceptions.mockImplementation(async () => {
      statuses[A] = "active";
      statuses[B] = "active";
      return {
        bulkId: BULK,
        relationshipId: REL,
        restoredCount: 2,
        items: [A, B].map((id) => ({ id, status: "active" })),
      };
    });
    press("bulk-undo");
    await screen.findByTestId("bulk-select-list");
    expect(screen.getByTestId("bulk-count").textContent).toBe("2 of 2 selected");
    fireEvent.click(screen.getByLabelText("Close"));
    await screen.findByTestId("exception-noted");
    expect(screen.getByTestId("exception-resolve-several")).toBeTruthy();
  });

  /** Runs `press` with its API call held open, closes the sheet, steps to B, then answers. */
  async function answerAfterStepping(fn: ReturnType<typeof vi.fn>, start: () => void) {
    const real = fn.getMockImplementation() as (...args: unknown[]) => Promise<unknown>;
    let release: () => void = () => {};
    const gate = new Promise<void>((done) => (release = done));
    fn.mockImplementation(async (...args: unknown[]) => {
      await gate;
      return real(...args);
    });
    start();
    fireEvent.click(screen.getByLabelText("Close"));
    press("exception-next-item");
    await waitFor(() =>
      expect(screen.getByTestId("exception-pager-label").textContent).toBe("2 of 3"),
    );
    await screen.findByTestId("exception-actions");
    await act(async () => release());
  }

  it("the answer lands after closing and stepping on: the item now shown reads resolved", async () => {
    mount();
    fireEvent.click(await screen.findByTestId("exception-resolve-several"));
    press("bulk-select-all");
    press("bulk-next");
    await answerAfterStepping(api.bulkResolveExceptions, () => press("bulk-confirm"));
    await screen.findByTestId("exception-state-line");
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });

  it("Undo lands after closing and stepping on: the item now shown is live again", async () => {
    mount();
    await resolveBoth();
    api.undoBulkResolveExceptions.mockImplementation(async () => {
      statuses[A] = "active";
      statuses[B] = "active";
      return {
        bulkId: BULK,
        relationshipId: REL,
        restoredCount: 2,
        items: [A, B].map((id) => ({ id, status: "active" })),
      };
    });
    await answerAfterStepping(api.undoBulkResolveExceptions, () => press("bulk-undo"));
    await screen.findByTestId("exception-resolve");
    expect(screen.queryByTestId("exception-state-line")).toBeNull();
  });

  it("the answer lands while the next item is still loading: an older read can't reopen it", async () => {
    mount();
    fireEvent.click(await screen.findByTestId("exception-resolve-several"));
    press("bulk-select-all");
    press("bulk-next");
    const resolve = api.bulkResolveExceptions.getMockImplementation() as (
      body: unknown,
    ) => Promise<unknown>;
    let answer: () => void = () => {};
    api.bulkResolveExceptions.mockImplementation(async (body) => {
      await new Promise<void>((done) => (answer = done));
      return resolve(body);
    });
    press("bulk-confirm");
    fireEvent.click(screen.getByLabelText("Close"));
    // B's first read is served before the bulk commits, and arrives after it.
    const read = api.getException.getMockImplementation() as (id: string) => Promise<unknown>;
    const older = await read(B);
    let arrive: () => void = () => {};
    api.getException.mockImplementationOnce(async () => {
      await new Promise<void>((done) => (arrive = done));
      return older;
    });
    press("exception-next-item");
    await act(async () => answer());
    await screen.findByTestId("exception-state-line");
    await act(async () => arrive());
    expect(screen.getByTestId("exception-state-line")).toBeTruthy();
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });

  it("a list read before this item was resolved doesn't offer it again", async () => {
    const list = (await api.getAttentionGroups()) as unknown;
    let arrive: () => void = () => {};
    api.getAttentionGroups.mockImplementation(async () => {
      await new Promise<void>((done) => (arrive = done));
      return list;
    });
    mount();
    fireEvent.click(await screen.findByTestId("exception-resolve"));
    api.acknowledgeException.mockResolvedValue({});
    api.resolveException.mockImplementation(async () => {
      statuses[A] = "resolved";
      return {};
    });
    press("resolve-confirm");
    await screen.findByTestId("exception-state-line");
    await act(async () => arrive());
    press("exception-next-item");
    await screen.findByTestId("exception-resolve");
    expect(screen.queryByTestId("exception-resolve-several")).toBeNull();
  });

  it("an item seen before the bulk resolve is read only on stepping back, even offline", async () => {
    mount();
    await screen.findByTestId("exception-resolve-several");
    press("exception-next-item");
    await resolveBoth();
    fireEvent.click(screen.getByLabelText("Close"));
    await screen.findByTestId("exception-state-line");
    api.getException.mockRejectedValue(new TypeError("Failed to fetch"));
    press("exception-prev-item");
    await waitFor(() =>
      expect(screen.getByTestId("exception-pager-label").textContent).toBe("1 of 3"),
    );
    await screen.findByText(/You're offline/);
    expect(screen.getByTestId("exception-state-line")).toBeTruthy();
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });

  it("is never offered for an ended client", async () => {
    endedAt = "2026-10-20T00:00:00.000Z";
    mount();
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalled());
    await screen.findByText("Kavya Nair");
    expect(screen.queryByTestId("exception-resolve-several")).toBeNull();
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });
});
