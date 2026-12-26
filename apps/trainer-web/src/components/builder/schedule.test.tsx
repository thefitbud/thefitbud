/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { PlanContent } from "@fitbud/contracts";
import { publishIssues } from "./validation";

vi.mock("../../lib/api", () => ({
  apiClient: {
    listExerciseLibrary: vi.fn(async () => ({ items: [], nextCursor: null })),
    listFoodLibrary: vi.fn(async () => ({ items: [], nextCursor: null })),
  },
}));
vi.mock("../../hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));

import { PlanBuilder } from "./PlanBuilder";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function workout(n: number, name: string, weekday: number | null) {
  return { id: id(n), order: n, name, weekday, required: true, exercises: [] };
}

function meal(n: number, weekdays: number[]) {
  return {
    id: id(100 + n),
    order: n,
    name: `Meal ${n}`,
    mealType: null,
    applicableWeekdays: weekdays,
    localTime: "08:00",
    required: true,
    scheduleHint: null,
    instructions: null,
    photoRequired: false,
    items: [],
  };
}

function build(content: PlanContent, onPublish = vi.fn(), tab: "workout" | "nutrition" = "workout") {
  const onTabChange = vi.fn();
  render(
    <MemoryRouter>
      <PlanBuilder
        backTo="/x"
        backLabel="Back"
        initialTitle="Block"
        initialContent={content}
        statusLabel="Draft v1"
        tab={tab}
        onTabChange={onTabChange}
        save={async () => undefined}
        online
        onPublish={onPublish}
        screenId="screen-TW-13"
      />
    </MemoryRouter>,
  );
  return { onTabChange };
}

const publishButton = () =>
  screen.getByRole("button", { name: "Publish & schedule" }) as HTMLButtonElement;

afterEach(cleanup);

describe("publishing with nothing scheduled (D-WEB-10)", () => {
  it("blocks when no workout has a weekday", () => {
    const issues = publishIssues(
      { workoutDays: [workout(1, "Push", null)], mealPrescriptions: [] },
      null,
    );
    expect(issues.blocking).toEqual(["Pick a weekday for at least one workout."]);
    expect(issues.notes).toEqual([]);
  });

  it("blocks when no meal is on any day", () => {
    const issues = publishIssues({ workoutDays: [], mealPrescriptions: [meal(1, [])] }, null);
    expect(issues.blocking).toEqual(["Pick days for at least one meal."]);
  });

  it("warns, by name, when only some workouts lack a weekday", () => {
    const issues = publishIssues(
      {
        workoutDays: [workout(1, "Push", 1), workout(2, "Legs", null), workout(3, "Pull", null)],
        mealPrescriptions: [],
      },
      { sessionsPerWeek: 1, mealsPerDay: 0 },
    );
    expect(issues.blocking).toEqual([]);
    expect(issues.notes).toContain("Legs and Pull have no weekday, so they won't be scheduled.");
    expect(issues.notes.join(" ")).not.toContain("not mapped to a weekday");
  });

  it("puts the message by Publish, and clicking it lands on the weekday choice", () => {
    build({ workoutDays: [workout(1, "Push", null)], mealPrescriptions: [] });
    expect(publishButton().disabled).toBe(true);
    const message = screen.getByTestId("publish-problem");
    expect(message.textContent).toBe("Pick a weekday for at least one workout.");
    const loose = screen.getByRole("tab", { name: /No day yet/ });
    expect(loose.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Workout name" })).toHaveProperty("value", "Push");

    fireEvent.click(message);
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Mon" }));
    fireEvent.click(screen.getByRole("radio", { name: "Wed" }));
    expect(screen.queryByTestId("publish-problem")).toBeNull();
    expect(publishButton().disabled).toBe(false);
    // The workout is still in front of the trainer, on the day it was given.
    expect(screen.queryByRole("tab", { name: /No day yet/ })).toBeNull();
    expect(screen.getByRole("tab", { name: /^Wed/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("walking the weekdays by arrow moves nothing until a day is chosen", () => {
    build({
      workoutDays: [workout(1, "Push", 1), workout(2, "Pull", 2)],
      mealPrescriptions: [],
    });
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    const monday = screen.getByRole("radio", { name: "Mon" });
    expect(document.activeElement).toBe(monday);
    fireEvent.keyDown(monday, { key: "ArrowRight" });
    const tuesday = screen.getByRole("radio", { name: "Tue, swaps with Pull" });
    expect(document.activeElement).toBe(tuesday);
    expect(screen.getByRole("tab", { name: /^Mon/ }).textContent).toContain("Push");

    fireEvent.keyDown(tuesday, { key: "Enter" });
    expect(screen.getByRole("tab", { name: /^Tue/ }).textContent).toContain("Push");
    expect(screen.getByRole("tab", { name: /^Mon/ }).textContent).toContain("Pull");
  });

  it("opens the meals tab for an unscheduled meal and lets its days be chosen", () => {
    const { onTabChange } = build(
      { workoutDays: [], mealPrescriptions: [meal(1, [])] },
      vi.fn(),
      "nutrition",
    );
    expect(publishButton().disabled).toBe(true);
    fireEvent.click(screen.getByTestId("publish-problem"));
    expect(onTabChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Mon" }));
    fireEvent.click(screen.getByRole("button", { name: "Every day" }));
    expect(publishButton().disabled).toBe(false);
  });
});
