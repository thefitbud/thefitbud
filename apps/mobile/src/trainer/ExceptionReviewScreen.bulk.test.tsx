/** Resolve several from the exception screen (F-MFX1-2). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const api = {
  getException: vi.fn(),
  getAttentionGroups: vi.fn(),
  getClientWorkspace: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  listWorkoutAssignments: vi.fn(),
  listMealAssignments: vi.fn(),
  bulkResolveExceptions: vi.fn(),
  undoBulkResolveExceptions: vi.fn(),
};
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => mockAuth({ api, me: null }) }));
vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));

import { clearTrainerCache } from "./cache";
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

  it("is never offered for an ended client", async () => {
    endedAt = "2026-10-20T00:00:00.000Z";
    mount();
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalled());
    await screen.findByText("Kavya Nair");
    expect(screen.queryByTestId("exception-resolve-several")).toBeNull();
    expect(screen.queryByTestId("exception-resolve")).toBeNull();
  });
});
