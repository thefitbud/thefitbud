import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import type { PlanContent, WorkoutExercise } from "@fitbud/contracts";
import { blankContent } from "./planEdit";
import { usePlanDraft, type DraftDoc, type StoredDraft } from "./usePlanDraft";

vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));

const initial: StoredDraft = {
  title: "Strength",
  content: blankContent("workout"),
  recordVersion: 3,
};
const conflict = () =>
  new ApiClientError({
    code: "PLAN_VERSION_CONFLICT",
    message: "Changed.",
    requestId: "test",
    status: 409,
  });

const save =
  vi.fn<
    (doc: DraftDoc, version: number) => Promise<{ recordVersion: number; content: PlanContent }>
  >();
const read = vi.fn<() => Promise<StoredDraft | null>>();

beforeEach(() => {
  vi.useFakeTimers();
  save.mockReset();
  read.mockReset();
  save.mockImplementation(async (doc, version) => ({
    recordVersion: version + 1,
    content: doc.content,
  }));
});
afterEach(() => {
  vi.useRealTimers();
});

const setup = () => renderHook(() => usePlanDraft(initial, { save, read }));
const settle = () => act(async () => vi.advanceTimersByTimeAsync(1000));

describe("saving a draft", () => {
  it("saves once after typing stops, on top of the last version", async () => {
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "Str" }, "typing"));
    act(() => result.current.change({ ...initial, title: "Strong" }, "typing"));
    expect(result.current.state).toBe("waiting");
    await settle();
    expect(save.mock.calls.map(([doc, version]) => [doc.title, version])).toEqual([["Strong", 3]]);
    expect(result.current.state).toBe("saved");
    act(() => result.current.change({ ...initial, title: "Stronger" }));
    await settle();
    expect(save.mock.calls[1]?.[1]).toBe(4);
  });

  it("never runs two saves at once, and sends the newest edit after", async () => {
    let answer: (saved: StoredDraft) => void = () => {};
    save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "One" }));
    act(() => result.current.change({ ...initial, title: "Two" }));
    act(() => result.current.change({ ...initial, title: "Three" }));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => answer({ ...initial, recordVersion: 4 }));
    expect(save.mock.calls.map(([doc, version]) => [doc.title, version])).toEqual([
      ["One", 3],
      ["Three", 4],
    ]);
  });

  it("does not store a plan without a name, and says why", async () => {
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "  " }));
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ state: "invalid", problem: "Give the plan a name." });
    let left = true;
    await act(async () => {
      left = await result.current.flush();
    });
    expect(left).toBe(false);
  });

  it("asks before writing over a copy changed elsewhere", async () => {
    save.mockRejectedValueOnce(conflict());
    read.mockResolvedValue({ ...initial, title: "Theirs", recordVersion: 9 });
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "Mine" }));
    await settle();
    expect(result.current.state).toBe("conflict");
    act(() => result.current.change({ ...initial, title: "Mine too" }));
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => result.current.settle("mine"));
    expect(save.mock.lastCall?.[0].title).toBe("Mine too");
    expect(save.mock.lastCall?.[1]).toBe(9);
    expect(result.current.state).toBe("saved");
  });

  it("takes the other copy when the coach picks it", async () => {
    save.mockRejectedValueOnce(conflict());
    read.mockResolvedValue({ ...initial, title: "Theirs", recordVersion: 9 });
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "Mine" }));
    await settle();
    await act(async () => result.current.settle("theirs"));
    expect(result.current.doc.title).toBe("Theirs");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("recognises its own save when only the answer was lost", async () => {
    save.mockRejectedValueOnce(conflict());
    read.mockResolvedValue({ ...initial, title: "Mine", recordVersion: 4 });
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "Mine" }));
    await settle();
    expect(result.current.state).toBe("saved");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("recognises it with new ids, as a template comes back", async () => {
    save.mockRejectedValueOnce(conflict());
    const { result } = setup();
    const mine = { ...initial.content, workoutDays: [{ ...initial.content.workoutDays[0]!, name: "Push" }] };
    read.mockResolvedValue({
      title: "Strength",
      content: { ...mine, workoutDays: [{ ...mine.workoutDays[0]!, id: "00000000-0000-4000-8000-000000000077" }] },
      recordVersion: 4,
    });
    act(() => result.current.change({ title: "Strength", content: mine }));
    await settle();
    expect(result.current.state).toBe("saved");
  });

  it("puts the next edit on top of a save whose answer was lost", async () => {
    save.mockRejectedValueOnce(new TypeError("Network request failed")).mockRejectedValueOnce(conflict());
    read.mockResolvedValue({ ...initial, title: "One", recordVersion: 4 });
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "One" }));
    await settle();
    expect(result.current.state).toBe("failed");
    act(() => result.current.change({ ...initial, title: "Two" }));
    await settle();
    expect(save.mock.calls.map(([doc, version]) => [doc.title, version])).toEqual([
      ["One", 3],
      ["Two", 3],
      ["Two", 4],
    ]);
    expect(result.current.state).toBe("saved");
  });

  it("recognises any of its unanswered saves, not only the last", async () => {
    const lost = new TypeError("Network request failed");
    save.mockRejectedValueOnce(lost).mockRejectedValueOnce(lost).mockRejectedValueOnce(conflict());
    read.mockResolvedValue({ ...initial, title: "One", recordVersion: 4 });
    const { result } = setup();
    for (const title of ["One", "Two", "Three"]) {
      act(() => result.current.change({ ...initial, title }));
      await settle();
    }
    expect(save.mock.lastCall?.[0].title).toBe("Three");
    expect(save.mock.lastCall?.[1]).toBe(4);
    expect(result.current.state).toBe("saved");
  });

  it("asks when only a session note was changed elsewhere", async () => {
    save.mockRejectedValueOnce(conflict());
    const [day] = initial.content.workoutDays;
    read.mockResolvedValue({
      title: "Mine",
      content: { ...initial.content, workoutDays: [{ ...day!, instructions: "Warm up first" }] },
      recordVersion: 4,
    });
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "Mine" }));
    await settle();
    expect(result.current.state).toBe("conflict");
  });

  it("sends a new exercise's instructions again when the API filled in the library's", async () => {
    const day = initial.content.workoutDays[0]!;
    const exercise: WorkoutExercise = {
      id: "00000000-0000-4000-8000-000000000011",
      order: 1,
      name: "Dumbbell press",
      instructions: "Slow on the way down",
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      equipment: ["dumbbell"],
      difficulty: null,
      setTargets: [],
    };
    const withWords = (instructions: string, id = exercise.id): PlanContent => ({
      ...initial.content,
      workoutDays: [{ ...day, exercises: [{ ...exercise, id, instructions }] }],
    });
    // A template comes back with new ids on every save.
    save.mockResolvedValueOnce({
      recordVersion: 4,
      content: withWords("Library text", "00000000-0000-4000-8000-000000000099"),
    });
    const { result } = setup();
    act(() => result.current.change({ title: "Strength", content: withWords("Slow on the way down") }));
    await settle();
    expect(save.mock.calls.map(([, version]) => version)).toEqual([3, 4]);
    expect(save.mock.lastCall?.[0].content).toEqual(withWords("Slow on the way down"));
    expect(result.current.state).toBe("saved");
  });

  it("stops when the draft was published somewhere else", async () => {
    save.mockRejectedValueOnce(
      new ApiClientError({
        code: "PLAN_VERSION_IMMUTABLE",
        message: "Published.",
        requestId: "test",
        status: 409,
      }),
    );
    const { result } = setup();
    act(() => result.current.change({ ...initial, title: "Late" }));
    await settle();
    expect(result.current.state).toBe("closed");
  });

  it("saves the last edit when the screen goes away", async () => {
    const { result, unmount } = setup();
    act(() => result.current.change({ ...initial, title: "Last word" }, "typing"));
    unmount();
    await settle();
    expect(save.mock.calls.map(([doc]) => doc.title)).toEqual(["Last word"]);
  });
});
