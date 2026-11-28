/**
 * @vitest-environment happy-dom
 *
 * Z14-52 follow-ups to Z14-49: plan rows find their drawing by library item id (so a renamed
 * plan exercise still works), an expired signed URL is re-fetched once before the dumbbell, and a
 * failed lookup is not cached.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ getExerciseLibraryDetail: vi.fn(), listExerciseLibrary: vi.fn() }));
vi.mock("../../lib/api", () => ({
  apiClient: api,
  resolveApiUrl: (path: string) => path,
}));

import { LibraryThumb } from "./LibraryThumb";

function detailFor(id: string, thumbnailUrl: string | null) {
  return { item: { id, thumbnailUrl } };
}

const ID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ID_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.stubGlobal("reportError", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("LibraryThumb plan-row lookup", () => {
  it("resolves the drawing by id with the detail call, whatever the plan row is named", async () => {
    api.getExerciseLibraryDetail.mockResolvedValue(detailFor(ID_A, "/library/exercise-media/a?exp=1&sig=1"));
    render(<LibraryThumb name="My renamed squat" libraryItemId={ID_A} />);
    await waitFor(() =>
      expect(screen.getByTestId("library-thumb-exercise").querySelector("img")?.getAttribute("src")).toBe(
        "/library/exercise-media/a?exp=1&sig=1",
      ),
    );
    expect(api.getExerciseLibraryDetail).toHaveBeenCalledWith(ID_A);
    expect(api.listExerciseLibrary).not.toHaveBeenCalled();
  });

  it("refetches once when the cached URL fails, then shows the new drawing", async () => {
    api.getExerciseLibraryDetail
      .mockResolvedValueOnce(detailFor(ID_B, "/library/exercise-media/b?exp=1&sig=old"))
      .mockResolvedValueOnce(detailFor(ID_B, "/library/exercise-media/b?exp=2&sig=new"));
    render(<LibraryThumb name="Squat" libraryItemId={ID_B} />);
    const tile = screen.getByTestId("library-thumb-exercise");
    await waitFor(() => expect(tile.querySelector("img")).not.toBeNull());
    fireEvent.error(tile.querySelector("img") as HTMLImageElement);
    await waitFor(() =>
      expect(tile.querySelector("img")?.getAttribute("src")).toBe("/library/exercise-media/b?exp=2&sig=new"),
    );
    expect(api.getExerciseLibraryDetail).toHaveBeenCalledTimes(2);
    // A second failure does not loop: the dumbbell takes over.
    fireEvent.error(tile.querySelector("img") as HTMLImageElement);
    await waitFor(() => expect(tile.getAttribute("data-thumb")).toBe("fallback"));
    expect(api.getExerciseLibraryDetail).toHaveBeenCalledTimes(2);
    // Two image failures, one report for the session, and it carries no URL.
    const report = globalThis.reportError as unknown as ReturnType<typeof vi.fn>;
    expect(report).toHaveBeenCalledTimes(1);
    expect((report.mock.calls[0]?.[0] as Error).message).not.toMatch(/exercise-media|sig=/);
  });

  it("does not cache a failed lookup", async () => {
    api.getExerciseLibraryDetail
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(detailFor(ID_C, "/library/exercise-media/c?exp=1&sig=1"));
    const first = render(<LibraryThumb name="Squat" libraryItemId={ID_C} />);
    await waitFor(() => expect(api.getExerciseLibraryDetail).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(screen.getByTestId("library-thumb-exercise").getAttribute("data-thumb")).toBe("fallback");
    first.unmount();
    render(<LibraryThumb name="Squat" libraryItemId={ID_C} />);
    await waitFor(() =>
      expect(screen.getByTestId("library-thumb-exercise").getAttribute("data-thumb")).toBe("image"),
    );
    expect(api.getExerciseLibraryDetail).toHaveBeenCalledTimes(2);
  });
});
