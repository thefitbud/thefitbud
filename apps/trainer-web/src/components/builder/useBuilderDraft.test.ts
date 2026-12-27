/**
 * @vitest-environment happy-dom
 */
import { StrictMode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import type { PlanContent } from "@fitbud/contracts";
import { useBuilderDraft } from "./useBuilderDraft";

const content: PlanContent = {
  workoutDays: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      order: 1,
      name: "Lower A",
      weekday: 2,
      required: true,
      exercises: [],
    },
  ],
  mealPrescriptions: [],
};

describe("useBuilderDraft conflict", () => {
  it("marks conflict and keepMine clears it after prepare", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: "STALE_RECORD_VERSION",
          message: "stale",
          requestId: "r1",
        }),
      )
      .mockResolvedValueOnce(undefined);

    const { result } = renderHook(() =>
      useBuilderDraft({
        initialContent: content,
        title: "Plan",
        save,
        enabled: true,
      }),
    );

    act(() => {
      result.current.setContent((current) => ({
        ...current,
        workoutDays: current.workoutDays.map((day) => ({ ...day, name: "Lower B" })),
      }));
    });

    await act(async () => {
      await result.current.flush();
    });

    expect(result.current.saveState.kind).toBe("conflict");

    const prepare = vi.fn(async () => undefined);
    await act(async () => {
      await result.current.keepMine(prepare);
    });

    expect(prepare).toHaveBeenCalled();
    await waitFor(() => {
      expect(result.current.saveState.kind).toBe("saved");
    });
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe("useBuilderDraft edits", () => {
  const rename = (name: string) => (current: PlanContent) => ({
    ...current,
    workoutDays: current.workoutDays.map((day) => ({ ...day, name })),
  });

  it("one edit is one undo step, also when React runs the update twice", () => {
    const { result } = renderHook(
      () =>
        useBuilderDraft({
          initialContent: content,
          title: "Plan",
          save: vi.fn(async () => undefined),
          enabled: true,
        }),
      { wrapper: StrictMode },
    );
    act(() => result.current.setContent(rename("Lower B")));
    act(() => result.current.setContent(rename("Lower C")));
    act(() => result.current.undo());
    expect(result.current.content.workoutDays[0]!.name).toBe("Lower B");
    act(() => result.current.undo());
    expect(result.current.content.workoutDays[0]!.name).toBe("Lower A");
    expect(result.current.canUndo).toBe(false);
  });

  it("leaving right after an edit still saves it, and leaving without one saves nothing", async () => {
    const save = vi.fn(async () => undefined);
    const options = { initialContent: content, title: "Plan", save, enabled: true };
    const idle = renderHook(() => useBuilderDraft(options));
    idle.unmount();
    expect(save).not.toHaveBeenCalled();

    const { result, unmount } = renderHook(() => useBuilderDraft(options));
    act(() => result.current.setContent(rename("Lower B")));
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("Plan", rename("Lower B")(content));
  });
});
