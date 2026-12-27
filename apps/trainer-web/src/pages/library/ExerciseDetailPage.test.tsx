/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ApiClientError } from "@fitbud/api-client";
import type { ExerciseLibraryDetailResponse } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  getExerciseLibraryDetail: vi.fn(),
  createExerciseLibraryItem: vi.fn(),
  updateExerciseLibraryItem: vi.fn(),
  listExerciseLibrary: vi.fn(() => Promise.resolve({ items: [], nextCursor: null })),
  deleteExerciseLibraryItem: vi.fn(),
}));
vi.mock("../../lib/api", () => ({
  apiClient: api,
  resolveApiUrl: (path: string) => path,
}));

import { ExerciseDetailPage } from "./ExerciseDetailPage";

const ID = "11111111-1111-4111-8111-111111111111";
const EASIER = "22222222-2222-4222-8222-222222222222";
const HARDER = "33333333-3333-4333-8333-333333333333";

function detail(overrides: Partial<ExerciseLibraryDetailResponse["item"]> = {}): ExerciseLibraryDetailResponse {
  return {
    item: {
      id: ID,
      ownership: "global",
      trainerUserId: null,
      name: "Dumbbell Goblet Squat",
      instructions: "A compound exercise that mainly works the quads.",
      primaryMuscles: ["quads"],
      secondaryMuscles: ["abs", "lower_back"],
      equipment: ["dumbbell"],
      difficulty: "beginner",
      status: "active",
      media: [
        { id: "a1111111-1111-4111-8111-111111111111", frame: "0", author: null, licence: "CC BY-SA", licenceUrl: null, attribution: "Everkinetic", url: "/library/exercise-media/a?exp=1&sig=x" },
        { id: "b1111111-1111-4111-8111-111111111111", frame: "1", author: null, licence: "CC BY-SA", licenceUrl: null, attribution: "Everkinetic", url: "/library/exercise-media/b?exp=1&sig=x" },
      ],
      thumbnailMediaId: null,
      thumbnailUrl: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ...overrides,
    },
    description: null,
    steps: ["Hold the dumbbell at your chest.", "Sit your hips down and back."],
    cues: ["Brace your core"],
    mistakes: ["Knees caving inward"],
    related: {
      easier: [{ id: EASIER, name: "Bodyweight squat", thumbnailUrl: null }],
      harder: [{ id: HARDER, name: "Single-leg dumbbell squat", thumbnailUrl: null }],
      swapFor: [],
    },
  };
}

function Where() {
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice ?? "";
  return (
    <p data-testid="where" data-notice={notice}>
      {location.pathname + location.search}
    </p>
  );
}

function renderPage(path = `/library/exercises/${ID}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/library/exercises/:id" element={<ExerciseDetailPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ExerciseDetailPage", () => {
  it("shows the approved layout from the detail response", async () => {
    api.getExerciseLibraryDetail.mockResolvedValue(detail());
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Dumbbell Goblet Squat" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Exercises" })).toBeTruthy();
    expect(screen.getByText("Start")).toBeTruthy();
    expect(screen.getByText("End")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "About" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").some((li) => li.textContent === "Hold the dumbbell at your chest.")).toBe(true);
    expect(screen.getByRole("heading", { name: "Coaching cues" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Common mistakes" })).toBeTruthy();
    // Humanised labels, never stored keys.
    expect(screen.getByText("Abs, lower back")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/lower_back|CC BY|Everkinetic/);
    expect(screen.getByText("FitBud")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    const easier = screen.getByRole("link", { name: /Bodyweight squat/ });
    expect(easier.getAttribute("href")).toBe(`/library/exercises/${EASIER}`);
    expect(screen.getByRole("heading", { name: "Easier" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Harder" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Swap for" })).toBeNull();
  });

  describe("About text", () => {
    const aboutHeading = () => screen.queryByRole("heading", { name: "About" });

    it("shows the FitBud description", async () => {
      api.getExerciseLibraryDetail.mockResolvedValue({
        ...detail({ instructions: "1. Hold the dumbbell at your chest. 2. Sit your hips down and back." }),
        description: "A compound strength exercise using dumbbells.",
      });
      renderPage();
      expect(await screen.findByText("A compound strength exercise using dumbbells.")).toBeTruthy();
      expect(aboutHeading()).toBeTruthy();
    });

    it("shows a trainer's own free-text instructions", async () => {
      api.getExerciseLibraryDetail.mockResolvedValue(
        detail({
          ownership: "trainer",
          trainerUserId: "44444444-4444-4444-8444-444444444444",
          instructions: "Keep the chest tall and pause at the bottom.",
        }),
      );
      renderPage();
      expect(await screen.findByText("Keep the chest tall and pause at the bottom.")).toBeTruthy();
    });

    it("hides instructions that are the numbered steps", async () => {
      api.getExerciseLibraryDetail.mockResolvedValue(
        detail({ instructions: "1. Hold the dumbbell at your chest.\n2. Sit your hips down and back." }),
      );
      renderPage();
      await screen.findByRole("heading", { level: 1, name: "Dumbbell Goblet Squat" });
      expect(aboutHeading()).toBeNull();
    });

    it("still shows a description that only contains a short first-step phrase", async () => {
      api.getExerciseLibraryDetail.mockResolvedValue({
        ...detail(),
        description: "Great for leg day: hold the weight, then squat.",
        steps: ["hold the weight", "Squat down."],
      });
      renderPage();
      expect(await screen.findByText("Great for leg day: hold the weight, then squat.")).toBeTruthy();
    });

    it("still shows instructions that only contain the first step mid-text", async () => {
      api.getExerciseLibraryDetail.mockResolvedValue(
        detail({ instructions: "Tip: Hold the dumbbell at your chest, then relax." }),
      );
      renderPage();
      expect(await screen.findByText("Tip: Hold the dumbbell at your chest, then relax.")).toBeTruthy();
    });
  });

  it("leaves out sections with no data and shows the dumbbell tile with no drawing", async () => {
    const base = detail({ media: [], instructions: null, secondaryMuscles: [] });
    api.getExerciseLibraryDetail.mockResolvedValue({
      ...base,
      steps: [],
      cues: [],
      mistakes: [],
      related: { easier: [], harder: [], swapFor: [] },
    });
    renderPage();
    expect(await screen.findByText("No drawing for this exercise yet")).toBeTruthy();
    for (const heading of ["About", "How to do it", "Coaching cues", "Common mistakes", "Related exercises"]) {
      expect(screen.queryByRole("heading", { name: heading })).toBeNull();
    }
    expect(screen.queryByText("Also works")).toBeNull();
  });

  it("shows You and Edit for a trainer's own exercise, and Edit changes it on the page", async () => {
    const own = { ownership: "trainer", trainerUserId: "44444444-4444-4444-8444-444444444444" } as const;
    api.getExerciseLibraryDetail
      .mockResolvedValueOnce(detail(own))
      .mockResolvedValue(detail({ ...own, name: "Heels-up goblet squat" }));
    api.updateExerciseLibraryItem.mockResolvedValue({ ...detail(own).item, name: "Heels-up goblet squat" });
    renderPage();
    expect(await screen.findByText("You")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit exercise" });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Heels-up goblet squat" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Heels-up goblet squat" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Changes saved")).toBeTruthy();
  });

  it("says the exercise isn't in the library for a 404 or a malformed id, with a link back", async () => {
    api.getExerciseLibraryDetail.mockRejectedValue(
      new ApiClientError({ code: "NOT_FOUND", message: "Not found.", requestId: "r", status: 404 }),
    );
    renderPage();
    expect(await screen.findByText("This exercise isn't in your library")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to exercises" }).getAttribute("href")).toBe(
      "/templates/libraries/exercises",
    );
    cleanup();
    api.getExerciseLibraryDetail.mockClear();
    renderPage("/library/exercises/not-an-id");
    expect(await screen.findByText("This exercise isn't in your library")).toBeTruthy();
    expect(api.getExerciseLibraryDetail).not.toHaveBeenCalled();
  });

  it("maps a failure to friendly copy with Try again, never the raw error", async () => {
    api.getExerciseLibraryDetail
      .mockRejectedValueOnce(new Error("D1_ERROR: SQLITE_BUSY at 0x1f"))
      .mockResolvedValueOnce(detail());
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/D1_ERROR|SQLITE|0x1f/);
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("shows a loading skeleton first", () => {
    api.getExerciseLibraryDetail.mockReturnValue(new Promise(() => undefined));
    renderPage();
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });

  it("hides About when the description repeats the steps, shows it otherwise", async () => {
    api.getExerciseLibraryDetail.mockResolvedValue(
      detail({ instructions: "1. Hold the dumbbell at your chest. 2. Sit your hips down and back." }),
    );
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: "About" })).toBeNull();
    cleanup();
    api.getExerciseLibraryDetail.mockResolvedValue(detail());
    renderPage();
    expect(await screen.findByRole("heading", { name: "About" })).toBeTruthy();
  });

  it("FitBud exercise: Make my copy creates the copy and opens its page", async () => {
    const COPY = "55555555-5555-4555-8555-555555555555";
    api.getExerciseLibraryDetail.mockResolvedValue(detail());
    api.createExerciseLibraryItem.mockResolvedValue({ ...detail().item, id: COPY });
    renderPage();
    expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Make my copy" }));
    // The copy's own page is the same route, so it loads the new id.
    await waitFor(() => expect(api.getExerciseLibraryDetail).toHaveBeenCalledWith(COPY));
    expect(await screen.findByText("Duplicated to mine.")).toBeTruthy();
    expect(api.createExerciseLibraryItem).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Dumbbell Goblet Squat (mine)", primaryMuscles: ["quads"] }),
    );
  });

  it("own exercise: Archive asks first, then archives and returns to the Library list", async () => {
    api.getExerciseLibraryDetail.mockResolvedValue(detail({ ownership: "trainer", trainerUserId: "44444444-4444-4444-8444-444444444444" }));
    api.deleteExerciseLibraryItem.mockResolvedValue(undefined);
    renderPage();
    expect(screen.queryByRole("button", { name: "Make my copy" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
    expect(api.deleteExerciseLibraryItem).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Archive exercise?" })).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/templates/libraries/exercises"));
    expect(api.deleteExerciseLibraryItem).toHaveBeenCalledWith(ID);
    expect(screen.getByTestId("where").getAttribute("data-notice")).toBe("Archived.");
  });

  it("shows friendly copy when archive fails", async () => {
    api.getExerciseLibraryDetail.mockResolvedValue(detail({ ownership: "trainer", trainerUserId: "44444444-4444-4444-8444-444444444444" }));
    api.deleteExerciseLibraryItem.mockRejectedValue(new Error("D1_ERROR boom"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Archive exercise?" })).getByRole("button", { name: "Archive" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/D1_ERROR/);
  });
});
