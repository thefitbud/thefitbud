/**
 * Resolve several from the Attention review sheet (F-MFX1-2): the bulk answer
 * lands on the review sheet item by item, Undo puts the items back, and
 * resolving one item still works.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  attentionGroupsResponseSchema,
  type AttentionGroupsResponse,
} from "@fitbud/contracts";
import { ApiClientError } from "@fitbud/api-client";
import { act, fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";
import { NoticeHost } from "../../components/notice/NoticeHost";
import { createNoticeQueue } from "../../components/notice/noticeQueue";

vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));

const api = {
  getAttentionGroups: vi.fn(),
  listCoachAsks: vi.fn(),
  listTrainerCheckinInbox: vi.fn(),
  getClientWorkspace: vi.fn(),
  getException: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  getMealAssignment: vi.fn(),
  acknowledgeException: vi.fn(),
  resolveException: vi.fn(),
  bulkResolveExceptions: vi.fn(),
  undoBulkResolveExceptions: vi.fn(),
};
const auth = mockAuth({ api, relationships: [], selectedRole: "trainer" });
vi.mock("../../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});
vi.mock("react-native-gesture-handler", () => ({
  Swipeable: ({ children }: { children: unknown }) => children,
}));
const useRealtimeHints = vi.fn();
vi.mock("../../realtime/useRealtimeHints", () => ({ useRealtimeHints }));

const { AttentionTab } = await import("../AttentionTab");
const { clearTrainerCache, setTrainerCacheOwner } = await import("../cache");

const TRAINER = "6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f";
const REL = "6a68b615-c47c-4bfc-a7f8-550becf7878a";
const BULK = "33333333-3333-4333-8333-333333333333";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B, CHANGE] = [uuid(1), uuid(2), uuid(9)];

type Item = AttentionGroupsResponse["groups"][number]["items"][number];
function item(id: string, ageMinutes: number, over: Partial<Item> = {}): Item {
  return {
    id,
    type: "missed_workout",
    severity: "critical",
    status: "active",
    ageMinutes,
    summary: "Missed workout",
    details: { localDate: "2026-11-10", workoutDayName: "Lower body A" },
    acknowledgedAt: null,
    ...over,
  };
}
const change = item(CHANGE, 100, {
  type: "meal_deviation",
  severity: "attention",
  summary: "Meal change",
  details: null,
});

function attention(items: Item[]): AttentionGroupsResponse {
  const groups = items.length
    ? [
        {
          relationshipId: REL,
          traineeDisplayName: "Rohan Mehta",
          clientWhatsappE164: null,
          bucket: "needs_you",
          itemCount: items.length,
          mostSevere: "critical",
          oldestAgeMinutes: 7200,
          items,
        },
      ]
    : [];
  return attentionGroupsResponseSchema.parse({ groups, needsYou: groups, reviewed: [] });
}

const result = (rows: Array<Record<string, unknown>>) => {
  const resolvedCount = rows.filter((row) => row.status === "resolved").length;
  return {
    bulkId: resolvedCount ? BULK : null,
    relationshipId: REL,
    resolvedCount,
    skippedCount: rows.length - resolvedCount,
    items: rows,
    resolvedAt: null,
    undoExpiresAt: null,
  };
};

async function openSheet(items: Item[]) {
  api.getAttentionGroups.mockResolvedValue(attention(items));
  render(
    <NoticeHost queue={createNoticeQueue()}>
      <AttentionTab onOpenClients={vi.fn()} onReviewException={vi.fn()} onReviewCheckin={vi.fn()} />
    </NoticeHost>,
  );
  // Listed once per section its items fall in.
  const [review] = await screen.findAllByRole("button", { name: /^Review Rohan Mehta/ });
  fireEvent.click(review!);
  await screen.findByTestId("review-sheet-resolve");
}

const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));

async function resolveAll() {
  press("review-sheet-resolve-several");
  press("bulk-select-all");
  press("bulk-next");
  press("bulk-confirm");
  await screen.findByTestId("bulk-result-list");
}

beforeEach(() => {
  clearTrainerCache();
  setTrainerCacheOwner(null);
  setTrainerCacheOwner(TRAINER);
  Object.values(api).forEach((fn) => fn.mockReset());
  api.listCoachAsks.mockResolvedValue({ items: [] });
  api.listTrainerCheckinInbox.mockResolvedValue({ items: [], nextCursor: null });
  api.getClientWorkspace.mockRejectedValue(new TypeError("Failed to fetch"));
  api.getException.mockRejectedValue(new TypeError("Failed to fetch"));
});

describe("AttentionTab resolve several", () => {
  it("is not offered with fewer than two items that go together", async () => {
    await openSheet([item(A, 7200), change]);
    expect(screen.queryByTestId("review-sheet-resolve-several")).toBeNull();
    expect(screen.getByTestId("review-sheet-resolve")).toBeTruthy();
  });

  it("resolves every item, then closes on the all-done summary", async () => {
    await openSheet([item(A, 7200), item(B, 5000)]);
    api.bulkResolveExceptions.mockResolvedValue(
      result([
        { id: A, status: "resolved" },
        { id: B, status: "resolved" },
      ]),
    );
    api.getAttentionGroups.mockResolvedValue(attention([]));
    await resolveAll();
    expect(api.acknowledgeException).not.toHaveBeenCalled();
    expect(api.resolveException).not.toHaveBeenCalled();
    expect(screen.getByTestId("bulk-still-open").textContent).toBe("Every item is resolved");
    press("bulk-after");
    await screen.findByText("All done for Rohan");
    expect(screen.getByText("2 resolved")).toBeTruthy();
    expect(screen.getAllByText("Resolved · Talked to client")).toHaveLength(2);
  });

  it("partial: the review button opens the item still open", async () => {
    await openSheet([item(A, 7200), item(B, 5000), change]);
    api.bulkResolveExceptions.mockResolvedValue(
      result([
        { id: A, status: "resolved" },
        { id: B, status: "skipped", reason: "already_resolved" },
      ]),
    );
    api.getAttentionGroups.mockResolvedValue(attention([change]));
    await resolveAll();
    fireEvent.click(screen.getByRole("button", { name: "Review meal change item" }));
    // B was resolved elsewhere, so it left: A (read only) and the meal change stay.
    await screen.findByText("2 of 2");
    expect(screen.queryByTestId("bulk-result-list")).toBeNull();
    expect(screen.getByTestId("review-sheet-resolve")).toBeTruthy();
    expect(screen.queryByTestId("review-sheet-resolve-several")).toBeNull();
  });

  it("everything was already resolved elsewhere: closing leaves the review sheet", async () => {
    await openSheet([item(A, 7200), item(B, 5000)]);
    api.bulkResolveExceptions.mockResolvedValue(
      result([
        { id: A, status: "skipped", reason: "already_resolved" },
        { id: B, status: "skipped", reason: "already_resolved" },
      ]),
    );
    api.getAttentionGroups.mockResolvedValue(attention([]));
    await resolveAll();
    expect(screen.getByTestId("bulk-summary").textContent).toContain("Nothing was resolved");
    press("bulk-after");
    await waitFor(() => expect(screen.queryByTestId("bulk-result-list")).toBeNull());
    expect(screen.queryByTestId("review-sheet-actions")).toBeNull();
  });

  it("Undo brings the items back even after a reload dropped the client", async () => {
    const items = [item(A, 7200), item(B, 5000, { status: "acknowledged" })];
    await openSheet(items);
    api.bulkResolveExceptions.mockResolvedValue(
      result([
        { id: A, status: "resolved" },
        { id: B, status: "resolved" },
      ]),
    );
    api.getAttentionGroups.mockResolvedValue(attention([]));
    await resolveAll();
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalledTimes(2));
    api.undoBulkResolveExceptions.mockResolvedValue({
      bulkId: BULK,
      relationshipId: REL,
      restoredCount: 2,
      items: [
        { id: A, status: "active" },
        { id: B, status: "acknowledged" },
      ],
    });
    // The reload after Undo never answers: the items must not depend on it.
    api.getAttentionGroups.mockReturnValue(new Promise(() => {}));
    press("bulk-undo");
    await screen.findByTestId("bulk-select-list");
    expect(screen.getByTestId("bulk-count").textContent).toBe("2 of 2 selected");
    fireEvent.click(screen.getAllByLabelText("Close").at(-1)!);
    await screen.findByText("1 of 2");
    expect(screen.getByTestId("review-sheet-noted")).toBeTruthy();
    expect(screen.getByTestId("review-sheet-resolve")).toBeTruthy();
  });

  it("a slow reload from the resolve can't hide the items Undo restored", async () => {
    const items = [item(A, 7200), item(B, 5000)];
    await openSheet(items);
    api.bulkResolveExceptions.mockResolvedValue(
      result([
        { id: A, status: "resolved" },
        { id: B, status: "resolved" },
      ]),
    );
    let arrive: () => void = () => {};
    api.getAttentionGroups.mockImplementationOnce(async () => {
      await new Promise<void>((done) => (arrive = done));
      return attention([]);
    });
    await resolveAll();
    api.undoBulkResolveExceptions.mockResolvedValue({
      bulkId: BULK,
      relationshipId: REL,
      restoredCount: 2,
      items: [A, B].map((id) => ({ id, status: "active" })),
    });
    press("bulk-undo");
    await screen.findByTestId("bulk-select-list");
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalledTimes(3));
    await act(async () => arrive());
    expect(screen.getByTestId("bulk-count").textContent).toBe("2 of 2 selected");
  });

  it("a reload that fails after the resolve or Undo keeps their result on screen", async () => {
    await openSheet([item(A, 7200), item(B, 5000)]);
    api.bulkResolveExceptions.mockResolvedValue(
      result([
        { id: A, status: "resolved" },
        { id: B, status: "resolved" },
      ]),
    );
    api.undoBulkResolveExceptions.mockResolvedValue({
      bulkId: BULK,
      relationshipId: REL,
      restoredCount: 2,
      items: [A, B].map((id) => ({ id, status: "active" })),
    });
    api.getAttentionGroups.mockRejectedValue(new TypeError("Failed to fetch"));
    await resolveAll();
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Review Rohan Mehta/, hidden: true })).toBeNull();
    press("bulk-undo");
    await screen.findByTestId("bulk-select-list");
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalledTimes(3));
    await act(async () => {});
    expect(screen.getByTestId("bulk-count").textContent).toBe("2 of 2 selected");
  });

  it("a first load still shows its list when a newer reload failed before it", async () => {
    let arrive: () => void = () => {};
    api.getAttentionGroups.mockImplementationOnce(async () => {
      await new Promise<void>((done) => (arrive = done));
      return attention([item(A, 7200)]);
    });
    api.getAttentionGroups.mockRejectedValue(new TypeError("Failed to fetch"));
    render(
      <NoticeHost queue={createNoticeQueue()}>
        <AttentionTab onOpenClients={vi.fn()} onReviewException={vi.fn()} onReviewCheckin={vi.fn()} />
      </NoticeHost>,
    );
    const reload = useRealtimeHints.mock.lastCall![2] as () => void;
    await act(async () => reload());
    await waitFor(() => expect(api.getAttentionGroups).toHaveBeenCalledTimes(2));
    await act(async () => arrive());
    expect(
      (await screen.findAllByRole("button", { name: /^Review Rohan Mehta/ })).length,
    ).toBeGreaterThan(0);
  });

  it("a client that ended meanwhile: the sheet closes and the reason shows", async () => {
    await openSheet([item(A, 7200), item(B, 5000)]);
    api.bulkResolveExceptions.mockRejectedValue(
      new ApiClientError({
        code: "RELATIONSHIP_ENDED",
        message: "This client has ended, so that action isn't available.",
        requestId: "r",
        status: 409,
      }),
    );
    api.getAttentionGroups.mockResolvedValue(attention([]));
    press("review-sheet-resolve-several");
    press("bulk-next");
    press("bulk-confirm");
    await screen.findByText("This client has ended, so that action isn't available.");
    expect(screen.queryByTestId("review-sheet-actions")).toBeNull();
  });

  it("resolving one item still works next to it", async () => {
    await openSheet([item(A, 7200), item(B, 5000)]);
    api.acknowledgeException.mockResolvedValue({});
    api.resolveException.mockResolvedValue({});
    press("review-sheet-resolve");
    press("resolve-confirm");
    await waitFor(() => expect(api.resolveException).toHaveBeenCalledTimes(1));
    expect(api.bulkResolveExceptions).not.toHaveBeenCalled();
    // One left that goes together: nothing to resolve several of.
    await waitFor(() =>
      expect(screen.queryByTestId("review-sheet-resolve-several")).toBeNull(),
    );
  });
});
