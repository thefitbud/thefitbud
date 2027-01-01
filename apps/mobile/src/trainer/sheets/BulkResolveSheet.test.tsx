import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import type { BulkResolveItemResult } from "@fitbud/contracts";
import { act, fireEvent, mockAuth, render, screen, waitFor, within } from "../../test/render";
import type { BulkItem } from "./bulkResolveModel";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const api = {
  bulkResolveExceptions: vi.fn(),
  undoBulkResolveExceptions: vi.fn(),
};
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => mockAuth({ api }) }));
const reportError = vi.hoisted(() => vi.fn());
vi.mock("../../lib/reportError", () => ({ reportError }));

const { BulkResolveSheet } = await import("./BulkResolveSheet");

const REL = "22222222-2222-4222-8222-222222222222";
const BULK = "33333333-3333-4333-8333-333333333333";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B, C, D, CHANGE] = [uuid(1), uuid(2), uuid(3), uuid(4), uuid(9)];

function item(id: string, over: Partial<BulkItem> = {}): BulkItem {
  return {
    id,
    type: "missed_workout",
    severity: "critical",
    status: "active",
    ageMinutes: 1500,
    summary: "Missed workout",
    details: { localDate: "2026-10-15", workoutDayName: "Lower body A" },
    acknowledgedAt: null,
    ...over,
  };
}
const CHANGE_ITEM = item(CHANGE, {
  type: "meal_deviation",
  severity: "attention",
  summary: "Meal change",
  details: null,
});
// The individual-only row comes first here, so the sheet must move it last.
const ITEMS = [CHANGE_ITEM, item(A), item(B, { status: "acknowledged" }), item(C), item(D)];

function apiError(code: string, message: string, status = 409) {
  return new ApiClientError({ code, message, requestId: "r", status });
}

function answer(items: BulkResolveItemResult[]) {
  const resolvedCount = items.filter((row) => row.status === "resolved").length;
  return {
    bulkId: resolvedCount ? BULK : null,
    relationshipId: REL,
    resolvedCount,
    skippedCount: items.length - resolvedCount,
    items,
    resolvedAt: null,
    undoExpiresAt: null,
  };
}
const allResolved = (body: { exceptionIds: string[] }) =>
  answer(body.exceptionIds.map((id) => ({ id, status: "resolved" as const })));

function mount(over: Partial<Parameters<typeof BulkResolveSheet>[0]> = {}) {
  const props = {
    relationshipId: REL,
    traineeDisplayName: "Rohan Mehta",
    items: ITEMS,
    initialSelectedId: A,
    onDismiss: vi.fn(),
    onResolved: vi.fn(),
    onRestored: vi.fn(),
    onOpenItem: vi.fn(),
    onEnded: vi.fn(),
    ...over,
  };
  const view = render(<BulkResolveSheet {...props} />);
  return { ...props, ...view };
}

const row = (id: string) => screen.getByTestId(`bulk-item-${id}`);
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const count = () => screen.getByTestId("bulk-count").textContent;

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  reportError.mockReset();
  api.bulkResolveExceptions.mockImplementation(async (body) => allResolved(body));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("BulkResolveSheet: selection", () => {
  it("starts on the item it was opened from; meal changes are listed last and can't be picked", () => {
    mount();
    expect(count()).toBe("1 of 4 selected");
    expect(row(A).getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    const single = screen.getByTestId("bulk-single");
    expect(screen.getByTestId("bulk-select-list").lastElementChild).toBe(single);
    expect(within(single).getByText("Resolve one at a time")).toBeTruthy();
    expect(within(single).getByTestId(`bulk-item-${CHANGE}`)).toBe(row(CHANGE));
    expect(row(CHANGE).getAttribute("role")).toBeNull();
  });

  it("opened from a meal change, nothing is preselected and Resolve is off", () => {
    mount({ initialSelectedId: CHANGE });
    expect(count()).toBe("0 of 4 selected");
    expect(screen.getByTestId("bulk-next").getAttribute("aria-disabled")).toBe("true");
  });

  it("select all takes every item that goes together, then clears", () => {
    mount();
    press("bulk-select-all");
    expect(count()).toBe("4 of 4 selected");
    expect(screen.getByTestId("bulk-select-all").textContent).toBe("Clear selection");
    press("bulk-select-all");
    expect(count()).toBe("0 of 4 selected");
  });

  it("picks and clears a whole day; the row says its day to a screen reader", () => {
    const friday = { localDate: "2026-10-16", workoutDayName: "Upper body B" };
    mount({ items: [item(C, { details: friday }), item(A), item(D, { details: friday })] });
    expect(
      Array.from(screen.getByTestId("bulk-select-list").children, (el) => el.getAttribute("data-testid")),
    ).toEqual(["bulk-day-2026-10-15", "bulk-day-2026-10-16"]);
    expect(row(C).getAttribute("aria-label")).toBe(
      "Missed workout, Upper body B, Fri 16 Oct, Critical",
    );
    // One item that day: its own checkbox is enough.
    expect(screen.queryByTestId("bulk-day-all-2026-10-15")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Select Fri 16 Oct" }));
    expect(count()).toBe("3 of 3 selected");
    fireEvent.click(screen.getByRole("button", { name: "Clear Fri 16 Oct" }));
    expect(count()).toBe("1 of 3 selected");
    expect(row(A).getAttribute("aria-checked")).toBe("true");
  });

  it("a day stops at the limit too", () => {
    const thursday = Array.from({ length: 30 }, (_, n) => item(uuid(100 + n)));
    const friday = Array.from({ length: 30 }, (_, n) =>
      item(uuid(200 + n), { details: { localDate: "2026-10-16" } }),
    );
    mount({ items: [...thursday, ...friday], initialSelectedId: null });
    press("bulk-day-all-2026-10-15");
    press("bulk-day-all-2026-10-16");
    expect(count()).toBe("50 of 60 selected · up to 50 at a time");
    expect(screen.getByTestId("bulk-day-all-2026-10-16").getAttribute("aria-disabled")).toBe("true");
    press("bulk-day-all-2026-10-15");
    expect(count()).toBe("20 of 60 selected · up to 50 at a time");
  });

  it("stops at 50 and says so", () => {
    const many = Array.from({ length: 52 }, (_, n) => item(uuid(100 + n)));
    mount({ items: many, initialSelectedId: null });
    press("bulk-select-all");
    expect(count()).toBe("50 of 52 selected · up to 50 at a time");
    expect(row(uuid(151)).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(row(uuid(100)));
    fireEvent.click(row(uuid(151)));
    expect(count()).toBe("50 of 52 selected · up to 50 at a time");
    expect(row(uuid(151)).getAttribute("aria-checked")).toBe("true");
  });
});

describe("BulkResolveSheet: resolve", () => {
  it("sends the picked items once, with one outcome and note", async () => {
    const props = mount();
    fireEvent.click(row(C));
    press("bulk-next");
    expect(screen.getByRole("heading", { name: "Resolve 2 items" })).toBeTruthy();
    expect(api.bulkResolveExceptions).not.toHaveBeenCalled();
    press("resolve-outcome-plan_adjusted");
    fireEvent.change(screen.getByLabelText("Note (only you)"), {
      target: { value: "  Moved to Sat " },
    });
    press("bulk-confirm");
    await screen.findByTestId("bulk-result-list");
    expect(api.bulkResolveExceptions).toHaveBeenCalledTimes(1);
    expect(api.bulkResolveExceptions).toHaveBeenCalledWith(
      {
        relationshipId: REL,
        exceptionIds: [A, C],
        outcome: "plan_adjusted",
        note: "Moved to Sat",
      },
      expect.any(String),
    );
    expect(props.onResolved).toHaveBeenCalledWith(
      [
        { id: A, status: "resolved" },
        { id: C, status: "resolved" },
      ],
      "plan_adjusted",
    );
    expect(screen.getByRole("heading", { name: "2 items resolved" })).toBeTruthy();
    expect(screen.getByText("Plan adjusted")).toBeTruthy();
    expect(screen.queryByTestId("bulk-summary")).toBeNull();
    // Everything went through: one line for the day, not a row per item.
    expect(within(screen.getByTestId("bulk-result-list")).getByText("Thu 15 Oct")).toBeTruthy();
    expect(screen.queryByTestId(`bulk-item-${A}`)).toBeNull();
  });

  it("asks by name above three items; Cancel and close go back with the selection kept", () => {
    const props = mount();
    press("bulk-select-all");
    press("bulk-next");
    expect(screen.getByRole("heading", { name: "Resolve 4 items for Rohan?" })).toBeTruthy();
    expect(screen.getByText("Rohan can't log these days late once they're resolved.")).toBeTruthy();
    const chosen = within(screen.getByTestId("bulk-chosen"));
    expect(chosen.getByText("Thu 15 Oct")).toBeTruthy();
    expect(chosen.getByText(Array(4).fill("Missed workout").join(" · "))).toBeTruthy();
    press("bulk-cancel");
    expect(count()).toBe("4 of 4 selected");
    press("bulk-next");
    fireEvent.click(screen.getByLabelText("Close"));
    expect(count()).toBe("4 of 4 selected");
    expect(props.onDismiss).not.toHaveBeenCalled();
    expect(api.bulkResolveExceptions).not.toHaveBeenCalled();
  });

  it("partial result: a mark per item, what was left, and the next open item", async () => {
    api.bulkResolveExceptions.mockResolvedValue(
      answer([
        { id: A, status: "resolved" },
        { id: B, status: "skipped", reason: "already_resolved" },
        { id: C, status: "skipped", reason: "not_found" },
        { id: D, status: "resolved" },
      ]),
    );
    const props = mount();
    press("bulk-select-all");
    press("bulk-next");
    press("bulk-confirm");
    await screen.findByTestId("bulk-result-list");
    expect(screen.getByTestId("bulk-summary").textContent).toBe(
      "2 resolved, 1 already resolved elsewhere, 1 no longer exists. Those items were left as they were.",
    );
    // What was left comes first; the line above the button says what is still open.
    expect(
      Array.from(screen.getByTestId("bulk-result-list").children, (el) => el.getAttribute("data-testid")),
    ).toEqual([B, C, A, D].map((id) => `bulk-item-${id}`));
    expect(within(row(A)).getByText("Resolved")).toBeTruthy();
    expect(within(row(B)).getByText("Already resolved")).toBeTruthy();
    expect(within(row(C)).getByText("No longer exists")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "2 items resolved" })).toBeTruthy();
    expect(screen.getByText("Talked to Rohan")).toBeTruthy();
    expect(screen.getByTestId("bulk-still-open").textContent).toBe(
      "1 item still open · Meal change",
    );
    fireEvent.click(screen.getByRole("button", { name: "Review meal change item" }));
    expect(props.onOpenItem).toHaveBeenCalledWith(CHANGE);
  });

  it("nothing resolved: no Undo", async () => {
    api.bulkResolveExceptions.mockResolvedValue(
      answer([{ id: A, status: "skipped", reason: "already_resolved" }]),
    );
    mount();
    press("bulk-next");
    press("bulk-confirm");
    await screen.findByTestId("bulk-summary");
    expect(screen.getByRole("heading", { name: "Result" })).toBeTruthy();
    expect(screen.queryByText("Talked to Rohan")).toBeNull();
    expect(screen.queryByTestId("bulk-undo")).toBeNull();
  });

  it("a lost connection retries the same items on the same key, even if the list moved", async () => {
    api.bulkResolveExceptions.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const props = mount();
    fireEvent.click(row(C));
    press("bulk-next");
    press("bulk-confirm");
    await screen.findByText("You're offline. Reviewing and reminding need a connection.");
    props.rerender(<BulkResolveSheet {...props} items={[item(A), item(D)]} />);
    await waitFor(() =>
      expect(screen.getByTestId("bulk-confirm").getAttribute("aria-busy")).not.toBe("true"),
    );
    press("bulk-confirm");
    await screen.findByTestId("bulk-result-list");
    const [first, second] = api.bulkResolveExceptions.mock.calls;
    expect(second).toEqual(first);
    expect(second![0].exceptionIds).toEqual([A, C]);
  });

  it("a changed note is a new action with a new key", async () => {
    api.bulkResolveExceptions.mockRejectedValueOnce(
      apiError("INTERNAL_ERROR", "An unexpected server error occurred.", 500),
    );
    mount();
    press("bulk-next");
    press("bulk-confirm");
    await screen.findByText("An unexpected server error occurred.");
    fireEvent.change(screen.getByLabelText("Note (only you)"), { target: { value: "Hi" } });
    await waitFor(() =>
      expect(screen.getByTestId("bulk-confirm").getAttribute("aria-busy")).not.toBe("true"),
    );
    press("bulk-confirm");
    await screen.findByTestId("bulk-result-list");
    const [first, second] = api.bulkResolveExceptions.mock.calls;
    expect(second![1]).not.toBe(first![1]);
  });

  it("an unknown failure is reported and never shown raw", async () => {
    api.bulkResolveExceptions.mockRejectedValue(new Error("boom at line 3"));
    mount();
    press("bulk-next");
    press("bulk-confirm");
    await waitFor(() => expect(reportError).toHaveBeenCalled());
    expect(screen.getByText("Could not resolve these items.")).toBeTruthy();
    expect(screen.queryByText(/boom/)).toBeNull();
    expect(screen.queryByTestId("bulk-result-list")).toBeNull();
  });

  it("an ended client hands over to the opener", async () => {
    api.bulkResolveExceptions.mockRejectedValue(
      apiError("RELATIONSHIP_ENDED", "This client has ended, so that action isn't available."),
    );
    const props = mount();
    press("bulk-next");
    press("bulk-confirm");
    await waitFor(() =>
      expect(props.onEnded).toHaveBeenCalledWith(
        "This client has ended, so that action isn't available.",
      ),
    );
  });

  it("offline: picking works, resolving waits for a connection", () => {
    mount({ offline: true });
    expect(screen.getByTestId("bulk-next").getAttribute("aria-disabled")).toBe("true");
    expect(
      screen.getByText("You're offline. Reviewing and reminding need a connection."),
    ).toBeTruthy();
  });

  it("closed while it is being sent: the answer still reaches the opener", async () => {
    let finish: (value: unknown) => void = () => {};
    api.bulkResolveExceptions.mockReturnValue(new Promise((done) => (finish = done)));
    const props = mount();
    press("bulk-next");
    press("bulk-confirm");
    fireEvent.click(screen.getByLabelText("Close"));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    props.unmount();
    await act(async () => finish(answer([{ id: A, status: "resolved" }])));
    expect(props.onResolved).toHaveBeenCalledTimes(1);
  });
});

describe("BulkResolveSheet: undo", () => {
  async function resolveTwo(over: Partial<Parameters<typeof BulkResolveSheet>[0]> = {}) {
    const props = mount(over);
    fireEvent.click(row(B));
    press("bulk-next");
    press("bulk-confirm");
    await screen.findByTestId("bulk-undo");
    return props;
  }

  it("restores each item's own status and the selection", async () => {
    api.undoBulkResolveExceptions.mockResolvedValue({
      bulkId: BULK,
      relationshipId: REL,
      restoredCount: 2,
      items: [
        { id: A, status: "active" },
        { id: B, status: "acknowledged" },
      ],
    });
    const props = await resolveTwo();
    press("bulk-undo");
    await screen.findByTestId("bulk-select-list");
    expect(api.undoBulkResolveExceptions).toHaveBeenCalledWith(BULK, expect.any(String));
    expect(props.onRestored).toHaveBeenCalledWith([
      expect.objectContaining({ id: A, status: "active" }),
      expect.objectContaining({ id: B, status: "acknowledged" }),
    ]);
    expect(count()).toBe("2 of 4 selected");
  });

  it("goes away after 5 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await resolveTwo();
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    expect(screen.queryByTestId("bulk-undo")).toBeTruthy();
    await act(async () => vi.advanceTimersByTimeAsync(1200));
    expect(screen.queryByTestId("bulk-undo")).toBeNull();
    expect(screen.getByTestId("bulk-result-list")).toBeTruthy();
  });

  it("too late: says the items stay resolved", async () => {
    api.undoBulkResolveExceptions.mockRejectedValue(apiError("undo_expired", "Undo expired."));
    const props = await resolveTwo();
    press("bulk-undo");
    await screen.findByText("Too late to undo. These items stay resolved.");
    expect(screen.queryByTestId("bulk-undo")).toBeNull();
    expect(props.onRestored).not.toHaveBeenCalled();
  });

  it("a lost undo is retried on its key, and an undo already done counts as done", async () => {
    api.undoBulkResolveExceptions.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    api.undoBulkResolveExceptions.mockRejectedValueOnce(
      apiError("BULK_ALREADY_UNDONE", "Already undone."),
    );
    const props = await resolveTwo();
    press("bulk-undo");
    await screen.findByText("You're offline. Reviewing and reminding need a connection.");
    await waitFor(() =>
      expect(screen.getByTestId("bulk-undo").getAttribute("aria-disabled")).not.toBe("true"),
    );
    press("bulk-undo");
    await waitFor(() => expect(props.onRestored).toHaveBeenCalledTimes(1));
    const [first, second] = api.undoBulkResolveExceptions.mock.calls;
    expect(second).toEqual(first);
  });
});
