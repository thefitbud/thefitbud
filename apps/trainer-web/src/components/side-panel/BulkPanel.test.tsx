/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ExceptionDetail } from "@fitbud/contracts";

vi.mock("../../lib/api", () => ({ apiClient: {} }));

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

describe("BulkPanel with more items than one call takes (D-WEB-8)", () => {
  afterEach(cleanup);

  it("selects at most 50, says so, and blocks the rest", () => {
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
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(count()).toBe("50 of 60 selected · up to 50 at a time");
    expect(boxes().filter((b) => b.checked)).toHaveLength(50);
    expect(boxes().filter((b) => b.disabled)).toHaveLength(10);
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeTruthy();
  });
});
