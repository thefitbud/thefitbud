/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ExceptionDetail } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  bulkResolveExceptions: vi.fn(),
  undoBulkResolveExceptions: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ apiClient: api }));

import { BulkPanel } from "./BulkPanel";

const REL_ID = "55555555-5555-4555-8555-555555555555";

function item(
  n: number,
  type: ExceptionDetail["type"],
  summary: string,
): ExceptionDetail {
  const at = `2026-10-2${n}T10:00:00.000Z`;
  return {
    id: `0000000${n}-2222-4000-8000-000000000000`,
    coachingRelationshipId: REL_ID,
    type,
    status: "active",
    severity: "attention",
    ruleVersion: "v1",
    sourceEntityType: "workout_assignment",
    sourceEntityId: `0000000${n}-2222-4000-8000-0000000000aa`,
    summary,
    details: { localDate: "2026-10-20" },
    detectedAt: at,
    activatedAt: at,
    acknowledgedAt: null,
    resolvedAt: null,
    closedReason: null,
    createdAt: at,
    updatedAt: at,
    actions: [],
  };
}

const ROWS = [
  item(1, "missed_workout", "Missed workout 1"),
  item(2, "missed_workout", "Missed workout 2"),
  item(3, "overdue_meal", "Missed meal 3"),
  item(4, "meal_deviation", "Meal change"),
];

function renderPanel() {
  return render(
    <BulkPanel
      relationshipId={REL_ID}
      firstName="Ishita"
      items={ROWS}
      initialSelectedId={ROWS[0]!.id}
      outcomes={[{ id: "talked", label: "Talked to Ishita" }]}
      defaultOutcome="talked"
      online
      escapeRef={{ current: null }}
      onExit={vi.fn()}
      onOpenItem={vi.fn()}
      onResolved={vi.fn()}
      onRestored={vi.fn()}
      onEnded={vi.fn()}
      onClose={vi.fn()}
    />,
  );
}

const count = () => screen.getByTestId("bulk-count").textContent;
const boxes = () =>
  Array.from(
    document.querySelectorAll<HTMLInputElement>(
      '[data-testid="bulk-select-list"] input[type="checkbox"]',
    ),
  );

describe("BulkPanel select all button (TWF2-1, D-TWF2-1)", () => {
  afterEach(cleanup);

  it("has no master checkbox, only the labelled button", () => {
    renderPanel();
    expect(screen.queryByRole("checkbox", { name: /select all items/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Select all" })).toBeTruthy();
  });

  it("Select all checks every compatible item only, then Clear selection unchecks", () => {
    renderPanel();
    expect(count()).toBe("1 of 3 selected");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(count()).toBe("3 of 3 selected");
    // The meal change has no checkbox and is never selected.
    expect(boxes()).toHaveLength(3);
    expect(boxes().every((b) => b.checked)).toBe(true);
    const clear = screen.getByRole("button", { name: "Clear selection" });
    fireEvent.click(clear);
    expect(count()).toBe("0 of 3 selected");
    expect(boxes().every((b) => !b.checked)).toBe(true);
    expect(screen.getByRole("button", { name: "Select all" })).toBeTruthy();
  });

  it("flips with partial and manual selection", () => {
    renderPanel();
    const [a, b, c] = boxes();
    // Partial: one selected, button still offers Select all.
    expect(screen.getByRole("button", { name: "Select all" })).toBeTruthy();
    fireEvent.click(b!);
    fireEvent.click(c!);
    expect(count()).toBe("3 of 3 selected");
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeTruthy();
    fireEvent.click(a!);
    expect(count()).toBe("2 of 3 selected");
    expect(screen.getByRole("button", { name: "Select all" })).toBeTruthy();
  });

  it("is disabled while the resolve form is open", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^Resolve 1 item/ }));
    expect(
      (screen.getByRole("button", { name: "Select all" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("is disabled when no item can be resolved together", () => {
    render(
      <BulkPanel
        relationshipId={REL_ID}
        firstName="Ishita"
        items={[ROWS[3]!]}
        initialSelectedId={null}
        outcomes={[{ id: "talked", label: "Talked to Ishita" }]}
        defaultOutcome="talked"
        online
        escapeRef={{ current: null }}
        onExit={vi.fn()}
        onOpenItem={vi.fn()}
        onResolved={vi.fn()}
        onRestored={vi.fn()}
        onEnded={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(count()).toBe("0 of 0 selected");
    expect(
      (screen.getByRole("button", { name: "Select all" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

/** What the server says when every item could be resolved. */
let calls = 0;
const answer = (ids: string[]) => ({
  bulkId: `bulk-${++calls}`,
  relationshipId: REL_ID,
  resolvedCount: ids.length,
  skippedCount: 0,
  items: ids.map((id) => ({ id, status: "resolved" as const })),
  resolvedAt: "2026-10-22T12:00:00.000Z",
  undoExpiresAt: "2026-10-22T12:00:05.000Z",
});

describe("BulkPanel with more items than one call takes (D-WEB-48)", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  function renderMany() {
    const many = Array.from({ length: 60 }, (_, i) => ({
      ...ROWS[0]!,
      id: `${String(i).padStart(8, "0")}-3333-4000-8000-000000000000`,
    }));
    render(
      <BulkPanel
        relationshipId={REL_ID}
        firstName="Ishita"
        items={many}
        initialSelectedId={null}
        outcomes={[{ id: "talked", label: "Talked to Ishita" }]}
        defaultOutcome="talked"
        online
        escapeRef={{ current: null }}
        onExit={vi.fn()}
        onOpenItem={vi.fn()}
        onResolved={vi.fn()}
        onRestored={vi.fn()}
        onEnded={vi.fn()}
        onClose={vi.fn()}
        nextClient={{ name: "Neha Reddy", onOpen: vi.fn() }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
  }

  async function resolveAll() {
    fireEvent.click(screen.getByRole("button", { name: "Resolve 60 items…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resolve 60 items" }));
  }

  it("resolves all of them at once, and one Undo takes them all back", async () => {
    renderMany();
    expect(count()).toBe("60 of 60 selected");
    expect(boxes().filter((b) => b.checked)).toHaveLength(60);
    expect(boxes().filter((b) => b.disabled)).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeTruthy();

    // One call takes 50, so 60 go out as two, each with its own key.
    api.bulkResolveExceptions.mockImplementation(async (body: { exceptionIds: string[] }) =>
      answer(body.exceptionIds),
    );
    await resolveAll();
    expect((await screen.findByTestId("bulk-undo-toast")).textContent).toMatch(/60 items resolved/);
    expect(api.bulkResolveExceptions.mock.calls.map(([body]) => body.exceptionIds.length)).toEqual([50, 10]);
    expect(new Set(api.bulkResolveExceptions.mock.calls.map(([, key]) => key)).size).toBe(2);

    // One Undo takes both back.
    api.undoBulkResolveExceptions.mockResolvedValue({});
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByTestId("bulk-select-list");
    expect(api.undoBulkResolveExceptions).toHaveBeenCalledTimes(2);
    expect(count()).toBe("60 of 60 selected");
  });

  it("when one part of Undo fails, keeps Undo for the items that stay resolved", async () => {
    renderMany();
    api.bulkResolveExceptions.mockImplementation(async (body: { exceptionIds: string[] }) =>
      answer(body.exceptionIds),
    );
    await resolveAll();
    await screen.findByTestId("bulk-undo-toast");
    api.undoBulkResolveExceptions
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new TypeError("network"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(
      await screen.findByText(/10 items could not be restored and are still resolved/),
    ).toBeTruthy();
    expect(screen.getByTestId("bulk-undo-toast").textContent).toMatch(/10 items resolved/);

    const [, failedCall] = api.undoBulkResolveExceptions.mock.calls;
    api.undoBulkResolveExceptions.mockResolvedValue({});
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByTestId("bulk-select-list");
    // Only the part that failed goes out again, with its own key.
    expect(api.undoBulkResolveExceptions).toHaveBeenCalledTimes(3);
    expect(api.undoBulkResolveExceptions.mock.calls[2]).toEqual(failedCall);
  });

  it("a failed Undo stops saying to press it again once its 5 seconds are over", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderMany();
    api.bulkResolveExceptions.mockImplementation(async (body: { exceptionIds: string[] }) =>
      answer(body.exceptionIds),
    );
    await resolveAll();
    await screen.findByTestId("bulk-undo-toast");
    api.undoBulkResolveExceptions
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new TypeError("network"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByText(/Press Undo to try again/);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.queryByText(/Press Undo/)).toBeNull();
    expect(screen.getByText("Too late to undo. These items stay resolved.")).toBeTruthy();
  });

  it("an Undo whose failure comes after the 5 seconds does not offer another try", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderMany();
    api.bulkResolveExceptions.mockImplementation(async (body: { exceptionIds: string[] }) =>
      answer(body.exceptionIds),
    );
    await resolveAll();
    await screen.findByTestId("bulk-undo-toast");
    const fail: Array<(reason: Error) => void> = [];
    api.undoBulkResolveExceptions.mockImplementation(
      () => new Promise((_, reject) => fail.push(reject)),
    );
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await act(() => vi.advanceTimersByTimeAsync(6000));
    await act(async () => fail.forEach((reject) => reject(new TypeError("network"))));
    expect(await screen.findByText("Too late to undo. These items stay resolved.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("shows the way on at once, beside Undo", async () => {
    renderMany();
    api.bulkResolveExceptions.mockImplementation(async (body: { exceptionIds: string[] }) =>
      answer(body.exceptionIds),
    );
    await resolveAll();
    expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
    expect(screen.getByText("Every item is resolved")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next client: Neha Reddy" })).toBeTruthy();
  });

  it("when one part fails, says how many are still open and keeps the rest", async () => {
    renderMany();
    api.bulkResolveExceptions.mockImplementation(async (body: { exceptionIds: string[] }) => {
      if (body.exceptionIds.length === 10) throw new TypeError("network");
      return answer(body.exceptionIds);
    });
    await resolveAll();
    expect((await screen.findByTestId("bulk-undo-toast")).textContent).toMatch(/50 items resolved/);
    expect(screen.getByText(/10 items could not be resolved and are still open/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Next: / })).toBeTruthy();
  });

  it("when nothing went through, a second try sends the same keys", async () => {
    renderMany();
    api.bulkResolveExceptions.mockRejectedValue(new TypeError("network"));
    await resolveAll();
    expect(await screen.findByText("Could not resolve these items.")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Resolve 60 items" }));
    await vi.waitFor(() => expect(api.bulkResolveExceptions).toHaveBeenCalledTimes(4));
    const keys = api.bulkResolveExceptions.mock.calls.map(([, key]) => key as string);
    expect(keys.slice(2)).toEqual(keys.slice(0, 2));
  });
});
