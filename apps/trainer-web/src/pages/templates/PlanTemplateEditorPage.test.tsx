// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getPlanTemplate: vi.fn(),
  updatePlanTemplate: vi.fn(),
}));
vi.mock("../../lib/api", () => ({
  apiClient: new Proxy(api, {
    get: (target, name: string) =>
      name in target ? target[name as keyof typeof target] : async () => ({ items: [], nextCursor: null }),
  }),
}));

import { PlanTemplateEditorPage } from "./PlanTemplateEditorPage";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
/** Stored by an old demo seed: a workout template that also holds a day of meals. */
const mixed = {
  id: ID,
  ownership: "trainer",
  title: "Strength block",
  templateType: "workout",
  recordVersion: 4,
  content: {
    workoutDays: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        order: 1,
        name: "Lower A",
        weekday: 1,
        required: true,
        exercises: [
          {
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            order: 1,
            name: "Back squat",
            instructions: null,
            primaryMuscles: ["quads"],
            secondaryMuscles: [],
            equipment: ["barbell"],
            difficulty: null,
            setTargets: [
              {
                id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                order: 1,
                reps: 6,
                loadLabel: "60 kg",
                rpe: null,
                restSeconds: 90,
              },
            ],
          },
        ],
      },
    ],
    mealPrescriptions: [
      {
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        order: 1,
        name: "Lunch",
        mealType: "lunch",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        localTime: "13:30",
        scheduleHint: null,
        instructions: null,
        photoRequired: false,
        required: true,
        items: [],
      },
    ],
  },
};

describe("PlanTemplateEditorPage", () => {
  beforeEach(() => {
    api.getPlanTemplate.mockResolvedValue(mixed);
    api.updatePlanTemplate.mockResolvedValue({ ...mixed, recordVersion: 5 });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("saves only the half a workout template holds, which is all the API takes", async () => {
    render(
      <MemoryRouter initialEntries={[`/templates/workouts/${ID}/edit`]}>
        <Routes>
          <Route path="/templates/:hub/:templateId/edit" element={<PlanTemplateEditorPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const rest = await screen.findByRole("textbox", { name: "Rest for Back squat" });
    fireEvent.change(rest, { target: { value: "95" } });
    fireEvent.keyDown(rest, { key: "Enter" });
    await waitFor(() => expect(api.updatePlanTemplate).toHaveBeenCalled(), { timeout: 3000 });
    const [, sent] = api.updatePlanTemplate.mock.lastCall!;
    expect(sent.expectedRecordVersion).toBe(4);
    expect(sent.content.mealPrescriptions).toEqual([]);
    expect(sent.content.workoutDays[0].exercises[0].setTargets[0].restSeconds).toBe(95);
  });
});
