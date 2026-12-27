/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExerciseLibraryItem } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  listExerciseLibrary: vi.fn(),
  createExerciseLibraryItem: vi.fn(),
  updateExerciseLibraryItem: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ apiClient: api, resolveApiUrl: (path: string) => path }));

import { ExerciseDialog } from "./ExerciseDialog";

const now = "2026-12-01T10:00:00.000Z";

function exercise(overrides: Partial<ExerciseLibraryItem> = {}): ExerciseLibraryItem {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    ownership: "trainer",
    trainerUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    name: "Bulgarian split squat",
    instructions: "Back foot on a bench.",
    primaryMuscles: ["quads"],
    secondaryMuscles: [],
    equipment: ["dumbbell"],
    difficulty: null,
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function open(props: Partial<Parameters<typeof ExerciseDialog>[0]> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <MemoryRouter initialEntries={["/templates/libraries/exercises"]}>
      <Routes>
        <Route
          path="/templates/libraries/exercises"
          element={<ExerciseDialog onClose={onClose} onSaved={onSaved} {...props} />}
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  return { onClose, onSaved, dialog: screen.getByRole("dialog") };
}

const chip = (group: string, name: string) =>
  within(screen.getByRole("group", { name: group })).getByRole("button", { name });

beforeEach(() => {
  api.listExerciseLibrary.mockResolvedValue({ items: [], nextCursor: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ExerciseDialog", () => {
  it("adds an exercise from the name, chips, level and instructions", async () => {
    const saved = exercise();
    api.createExerciseLibraryItem.mockResolvedValue(saved);
    const { onSaved } = open();
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Bulgarian split squat " } });
    fireEvent.click(chip("Main muscles", "Quads"));
    fireEvent.click(chip("Main muscles", "Glutes"));
    fireEvent.click(chip("Equipment", "Dumbbell"));
    fireEvent.click(screen.getByRole("radio", { name: "Intermediate" }));
    fireEvent.change(screen.getByLabelText(/How to do it/), { target: { value: "Back foot on a bench." } });
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(api.createExerciseLibraryItem).toHaveBeenCalledWith({
      name: "Bulgarian split squat",
      instructions: "Back foot on a bench.",
      primaryMuscles: ["quads", "glutes"],
      secondaryMuscles: [],
      equipment: ["dumbbell"],
      difficulty: "intermediate",
    });
  });

  it("shows it filling in beside the form, in words", () => {
    open();
    const preview = screen.getByTestId("exercise-preview");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Pull-up" } });
    fireEvent.click(chip("Main muscles", "Upper back"));
    fireEvent.click(chip("Main muscles", "Lats"));
    fireEvent.click(chip("Equipment", "Bodyweight"));
    fireEvent.change(screen.getByLabelText(/How to do it/), { target: { value: "Chin over the bar." } });
    expect(within(preview).getAllByText("Pull-up")).toHaveLength(2);
    expect(within(preview).getByText("Upper back, lats · Bodyweight")).toBeTruthy();
    expect(within(preview).getByText("Chin over the bar.")).toBeTruthy();
  });

  it("keeps a main muscle out of the muscles it also works", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add muscles it also works" }));
    fireEvent.click(chip("Also works (optional)", "Quads"));
    expect(chip("Also works (optional)", "Quads").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chip("Main muscles", "Quads"));
    const also = chip("Also works (optional)", "Quads") as HTMLButtonElement;
    expect(also.getAttribute("aria-pressed")).toBe("false");
    expect(also.disabled).toBe(true);
  });

  it("asks for a name at the field and sends nothing", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    expect(screen.getByRole("alert").textContent).toBe("Give the exercise a name.");
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    expect(api.createExerciseLibraryItem).not.toHaveBeenCalled();
  });

  it("offers up to three exercises that already have the name, and opens one after asking", async () => {
    api.listExerciseLibrary.mockResolvedValue({
      items: ["Barbell", "Bodyweight", "Smith machine", "Cable"].map((kind, at) =>
        exercise({
          id: `cccccccc-cccc-4ccc-8ccc-cccccccccc0${at}`,
          name: `${kind} split squat`,
          ownership: "global",
          trainerUserId: null,
        }),
      ),
      nextCursor: null,
    });
    open();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "split squat" } });
    const matches = await screen.findByRole("region", { name: "Already in the library" });
    expect(within(matches).getAllByRole("button")).toHaveLength(3);
    expect(api.listExerciseLibrary).toHaveBeenCalledWith({ q: "split squat", limit: 10 });
    fireEvent.click(within(matches).getByRole("button", { name: /Bodyweight split squat/ }));
    expect(screen.getByText("Discard what you typed?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByTestId("where").textContent).toBe(
      "/library/exercises/cccccccc-cccc-4ccc-8ccc-cccccccccc01",
    );
  });

  it("stays quiet when the lookup fails", async () => {
    api.listExerciseLibrary.mockRejectedValue(new Error("boom"));
    open();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "split squat" } });
    await waitFor(() => expect(api.listExerciseLibrary).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("region", { name: "Already in the library" })).toBeNull();
  });

  it("edits: starts from what is stored, keeps older values, says Save changes", async () => {
    const item = exercise({ primaryMuscles: ["full_body"], secondaryMuscles: ["core"], difficulty: "advanced" });
    api.updateExerciseLibraryItem.mockResolvedValue(item);
    const { onSaved, dialog } = open({ item });
    expect(within(dialog).getByRole("heading", { name: "Edit exercise" })).toBeTruthy();
    expect(chip("Main muscles", "Full body").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.updateExerciseLibraryItem).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({
        primaryMuscles: ["full_body"],
        secondaryMuscles: ["core"],
        difficulty: "advanced",
      }),
    );
  });

  it("says in words when saving fails and keeps what was typed", async () => {
    api.createExerciseLibraryItem.mockRejectedValue(new Error("D1_ERROR at 0x1f"));
    const { onSaved } = open({ initialName: "Sled push" });
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/D1_ERROR/);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Sled push");
    expect(onSaved).not.toHaveBeenCalled();
  });
});
