/**
 * Workouts and daily steps in the client's Progress (F-MFX1-7 C, D-MFX1-28).
 * DOM harness: proves copy, choice and which sections show, not layout.
 */
import type { ReactNode } from "react";
import type { PressableProps } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import {
  coachingRelationshipSchema,
  stepsDaysResponseSchema,
  strengthReadModelSchema,
  type StepsDaysResponse,
  type StrengthReadModel,
} from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { addDays, localDateInTimezone, startOfWeekMonday } from "../lib/dates";
import { act, fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => null,
  NativeModulesProxy: {},
  EventEmitter: class {},
}));

/** What the chart hands to the phone; the DOM keeps none of it. */
type ChartProps = Required<PressableProps>;
let chart: ChartProps | null = null;
vi.mock("react-native", async (importActual) => {
  const actual = await importActual<typeof import("react-native")>();
  const Real = actual.Pressable as unknown as (props: Record<string, unknown>) => ReactNode;
  return {
    ...actual,
    Pressable: (props: Record<string, unknown>) => {
      if (props.testID === "steps-chart") chart = props as unknown as ChartProps;
      return <Real {...props} />;
    },
  };
});

const reported: string[] = [];
vi.mock("../lib/reportError", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  reportError: (where: string) => reported.push(where),
}));

// The real Screen's pull to refresh is a native gesture; expose it as a button.
vi.mock("../components/Screen", () => ({
  PAGE_PADDING: 17,
  Screen: ({ children, onRefresh }: { children: ReactNode; onRefresh?: () => void }) => (
    <div>
      <button type="button" onClick={onRefresh}>
        Pull to refresh
      </button>
      {children}
    </div>
  ),
}));

let syncedAt: string | null = null;
vi.mock("../lib/health", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  useStepsSyncStatus: () => ({ status: { kind: "idle" }, syncedAt }),
}));

const ZONE = "Asia/Kolkata";
const TODAY = localDateInTimezone(ZONE);
const ago = (days: number) => addDays(TODAY, -days);
const TARGET = 8000;

function relationshipWith(n: number, ended = false) {
  return coachingRelationshipSchema.parse({
    id: `1b65e3ad-84cf-4fe1-a546-0d62656c2${String(n).padStart(3, "0")}`,
    trainerUserId: "a00ed048-8bac-4010-b641-dd888c8a8730",
    traineeUserId: "a0a69e20-297d-4101-a5e2-ecce9b8491cb",
    status: ended ? "ended" : "active",
    onboardingStatus: "coaching_ready",
    invitationId: null,
    startedAt: "2026-09-01T06:30:00.000Z",
    endedAt: ended ? "2026-12-14T06:30:00.000Z" : null,
    createdAt: "2026-09-01T06:30:00.000Z",
    updatedAt: "2026-11-01T06:30:00.000Z",
    trainerDisplayName: "Rahul Verma",
  });
}

function steps(days: Array<[number, number]>): StepsDaysResponse {
  return stepsDaysResponseSchema.parse({
    target: TARGET,
    from: ago(29),
    to: TODAY,
    days: [...days]
      .sort((a, b) => b[0] - a[0])
      .map(([back, count]) => ({
        localDate: ago(back),
        steps: count,
        source: "health_connect",
        syncedAt: "2026-12-27T06:00:00.000Z",
      })),
  });
}

function strength(
  counts: Array<[number, number]>,
  names: string[] = ["Bench press", "Squat"],
): StrengthReadModel {
  const monday = startOfWeekMonday(TODAY);
  return strengthReadModelSchema.parse({
    exercises: names.map((name) => ({
      exerciseId: name,
      name,
      chartBy: "load_kg",
      sessions: 2,
      plannedSessions: 2,
      points: [
        { localDate: ago(8), topLoadKg: 40, reps: 8, totalReps: 24, volumeKg: 960 },
        { localDate: ago(1), topLoadKg: 42.5, reps: 8, totalReps: 24, volumeKg: 1020 },
      ],
    })),
    workoutsPerWeek: counts.map(([count, planned], i) => ({
      weekStart: addDays(monday, (i - counts.length + 1) * 7),
      count,
      planned,
    })),
    notCharted: { sets: 0, items: [] },
  });
}

const WEEKS: Array<[number, number]> = [[4, 4], [2, 4], [3, 4], [1, 3]];
const NOTHING = strength([], []);

const api = {
  getProgressSummary: vi.fn(async () => ({ measurements: [], entries: [], media: [] })),
  listCheckins: vi.fn(async () => ({ items: [], nextCursor: null })),
  listWorkoutAssignments: vi.fn(async () => ({ items: [], nextCursor: null })),
  getStrength: vi.fn<(id: string, query: unknown) => Promise<StrengthReadModel>>(),
  getStepsDays: vi.fn<(from: string, to: string) => Promise<StepsDaysResponse>>(),
};
const auth = mockAuth({ api, me: { userId: "u", timezone: ZONE } });
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));
const syncEngine = {
  pullAndApply: async () => undefined,
  store: { listLocal: async () => [], listOutbox: async () => [] },
};
vi.mock("../sync/SyncProvider", () => ({ useSyncEngine: () => syncEngine }));

const { ProgressTab } = await import("./ProgressTab");

let nextRelationship = 100;
const openOverlay = vi.fn();
function show(options: { ended?: boolean } = {}) {
  const relationship = relationshipWith(nextRelationship++, options.ended);
  const view = render(<ProgressTab relationship={relationship} onOpenOverlay={openOverlay} />);
  return { relationship, ...view };
}

const chosen = () => screen.getByTestId("steps-chosen-day").textContent;
const bars = () => screen.queryAllByTestId(/^steps-bar-/);
const line = (back: number, text: string) => `${formatCivilDate(ago(back))} · ${text}`;
function tap(index: number, count: number) {
  act(() => chart!.onLayout!({ nativeEvent: { layout: { width: 300 } } } as never));
  act(() => chart!.onPress!({ nativeEvent: { locationX: (300 * (index + 0.5)) / count } } as never));
}
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(() => {
  chart = null;
  syncedAt = null;
  reported.length = 0;
  openOverlay.mockClear();
  api.getStrength.mockReset().mockResolvedValue(NOTHING);
  api.getStepsDays.mockReset().mockResolvedValue(steps([]));
});

describe("workouts", () => {
  it("shows the last 4 weeks without repeating this week, and opens the exercises", async () => {
    api.getStrength.mockResolvedValue(strength([[1, 4], ...WEEKS]));
    const { relationship } = show();
    await screen.findByText("Training consistency");
    expect(api.getStrength).toHaveBeenCalledWith(relationship.id, { range: "12w" });
    expect(screen.getAllByLabelText(/^Week of .* workouts finished$/)).toHaveLength(4);
    expect(screen.getByText("1/3")).toBeTruthy();
    expect(screen.queryByText("1 of 3 workouts finished")).toBeNull();
    expect(screen.queryByText(/This week ·/)).toBeNull();

    screen.getByText("2 exercises logged · last 12 weeks");
    fireEvent.click(screen.getByRole("button", { name: "Exercise progress" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Bench press, 2 sessions/ }));
    await screen.findByText("Heaviest set, kg");
    expect(screen.getAllByText("42.5 kg × 8").length).toBeGreaterThan(0);
  });

  it("leaves both out without data", async () => {
    show();
    await screen.findByText("Daily steps");
    expect(screen.queryByText("Training consistency")).toBeNull();
    expect(screen.queryByText("Exercise progress")).toBeNull();
  });

  it("a new client with a plan and nothing finished yet sees no card of zeros", async () => {
    api.getStrength.mockResolvedValue(strength([[0, 0], [0, 0], [0, 0], [0, 4]], []));
    show();
    await screen.findByText("Daily steps");
    expect(screen.queryByText("Training consistency")).toBeNull();
  });

  it("leaves both out when the read fails, reports it, and keeps the rest", async () => {
    api.getStrength.mockRejectedValue(new TypeError("Network request failed"));
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    show();
    await screen.findByTestId("steps-chart");
    expect(reported).toContain("ProgressTab.strength");
    expect(screen.queryByText("Training consistency")).toBeNull();
    expect(screen.queryByText("Exercise progress")).toBeNull();
    expect(screen.getByText("Check-ins")).toBeTruthy();
  });
});

describe("daily steps", () => {
  it("opens on the newest day with steps, a week with one bar per saved day", async () => {
    api.getStepsDays.mockResolvedValue(steps([[0, 0], [1, 7006], [2, 9412], [20, 5000]]));
    show();
    await screen.findByTestId("steps-chart");
    expect(api.getStepsDays).toHaveBeenCalledWith(ago(29), TODAY);
    expect(chosen()).toBe(line(1, "7,006 steps"));
    expect(screen.queryAllByTestId(/^steps-day-/)).toHaveLength(7);
    // Today is saved as 0 and keeps its mark; the four missing days have none.
    expect(bars()).toHaveLength(3);
    expect(screen.getByTestId(`steps-bar-${TODAY}`)).toBeTruthy();
    expect(screen.getByTestId("steps-target-line")).toBeTruthy();
    expect(screen.getByText("Target 8,000")).toBeTruthy();
  });

  it("a tap chooses a day; a missing one says so and is never 0", async () => {
    api.getStepsDays.mockResolvedValue(steps([[0, 0], [1, 7006], [2, 9412]]));
    show();
    await screen.findByTestId("steps-chart");
    tap(4, 7);
    expect(chosen()).toBe(line(2, "9,412 steps"));
    tap(3, 7);
    expect(chosen()).toBe(line(3, "No steps for this day"));
    expect(screen.queryByTestId(`steps-bar-${ago(3)}`)).toBeNull();
    tap(6, 7);
    expect(chosen()).toBe(line(0, "0 steps"));
  });

  it("1M shows 30 days, and one tap area picks the nearest", async () => {
    api.getStepsDays.mockResolvedValue(steps([[1, 7006], [14, 6100], [29, 5000]]));
    show();
    await screen.findByTestId("steps-chart");
    expect(bars()).toHaveLength(1);
    fireEvent.click(screen.getByRole("tab", { name: "1M" }));
    expect(screen.queryAllByTestId(/^steps-day-/)).toHaveLength(30);
    expect(bars()).toHaveLength(3);
    tap(15, 30);
    expect(chosen()).toBe(line(14, "6,100 steps"));
    // Not in the week: back to its newest day with steps.
    fireEvent.click(screen.getByRole("tab", { name: "1W" }));
    expect(chosen()).toBe(line(1, "7,006 steps"));
  });

  it("opens on the month when the last 7 days hold nothing", async () => {
    api.getStepsDays.mockResolvedValue(steps([[12, 6100]]));
    show();
    await screen.findByTestId("steps-chart");
    expect(screen.queryAllByTestId(/^steps-day-/)).toHaveLength(30);
    expect(chosen()).toBe(line(12, "6,100 steps"));
  });

  it.each([false, true])(
    "stays on the month it opened on when a sync adds a recent day (day chosen: %s)",
    async (choosesDay) => {
      api.getStepsDays.mockResolvedValue(steps([[12, 6100], [20, 5000]]));
      const { relationship, rerender } = show();
      await screen.findByTestId("steps-chart");
      if (choosesDay) tap(9, 30);
      api.getStepsDays.mockResolvedValue(steps([[0, 3204], [12, 6100], [20, 5000]]));
      syncedAt = "2026-12-27T07:00:00.000Z";
      rerender(<ProgressTab relationship={relationship} onOpenOverlay={openOverlay} active />);
      await screen.findByTestId(`steps-bar-${TODAY}`);
      expect(screen.queryAllByTestId(/^steps-day-/)).toHaveLength(30);
      expect(chosen()).toBe(choosesDay ? line(20, "5,000 steps") : line(0, "3,204 steps"));
      fireEvent.click(screen.getByRole("tab", { name: "1W" }));
      expect(screen.queryAllByTestId(/^steps-day-/)).toHaveLength(7);
    },
  );

  it("is one adjustable control that moves day by day and stops at the ends", async () => {
    api.getStepsDays.mockResolvedValue(steps([[1, 7006], [2, 9412]]));
    show();
    await screen.findByTestId("steps-chart");
    const move = (actionName: string) =>
      act(() => chart!.onAccessibilityAction!({ nativeEvent: { actionName } } as never));
    expect(chart!.accessibilityRole).toBe("adjustable");
    expect(chart!.accessibilityValue!.text).toBe(`${formatCivilDate(ago(1))}, 7,006 steps`);
    move("decrement");
    expect(chart!.accessibilityValue!.text).toBe(`${formatCivilDate(ago(2))}, 9,412 steps`);
    move("decrement");
    expect(chart!.accessibilityValue!.text).toBe(
      `${formatCivilDate(ago(3))}, No steps for this day`,
    );
    for (let i = 0; i < 9; i += 1) move("increment");
    expect(chosen()).toBe(line(0, "No steps for this day"));
  });

  it("keeps the plain row when nothing was saved in 30 days", async () => {
    show();
    await screen.findByText("Nothing saved today");
    expect(screen.queryByTestId("steps-chart")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Daily steps" }));
    expect(openOverlay).toHaveBeenCalledWith({ screen: "steps_settings", from: "Progress" });
  });

  it("the chart leads to the Steps screen too", async () => {
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Open Steps" }));
    expect(openOverlay).toHaveBeenCalledWith({ screen: "steps_settings", from: "Progress" });
  });

  it("is left out when the read fails, and the rest stays", async () => {
    api.getStrength.mockResolvedValue(strength(WEEKS));
    api.getStepsDays.mockRejectedValue(
      new ApiClientError({ status: 404, code: "NOT_FOUND", message: "Not found.", requestId: "r" }),
    );
    show();
    await screen.findByText("Training consistency");
    await waitFor(() => expect(reported).toContain("ProgressTab.stepsDays"));
    expect(screen.queryByText("Daily steps")).toBeNull();
  });
});

describe("keeping and refreshing the answers", () => {
  it("keeps both while a refresh loads and when it fails, then takes the new ones", async () => {
    api.getStrength.mockResolvedValue(strength(WEEKS));
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    show();
    await screen.findByText("Training consistency");
    await screen.findByTestId("steps-chart");

    api.getStrength.mockRejectedValueOnce(new TypeError("Network request failed"));
    api.getStepsDays.mockRejectedValueOnce(new TypeError("Network request failed"));
    fireEvent.click(screen.getByText("Pull to refresh"));
    expect(screen.getByText("Training consistency")).toBeTruthy();
    await waitFor(() => expect(reported).toContain("ProgressTab.stepsDays"));
    expect(screen.getByText("Training consistency")).toBeTruthy();
    expect(chosen()).toBe(line(1, "7,006 steps"));

    api.getStrength.mockResolvedValue(strength(WEEKS, ["Bench press"]));
    api.getStepsDays.mockResolvedValue(steps([[1, 7500]]));
    fireEvent.click(screen.getByText("Pull to refresh"));
    await screen.findByText("1 exercise logged · last 12 weeks");
    await waitFor(() => expect(chosen()).toBe(line(1, "7,500 steps")));
  });

  it("a quick switch away and back reads no workouts again", async () => {
    api.getStrength.mockResolvedValue(strength(WEEKS));
    const { relationship, rerender } = show();
    await screen.findByText("Training consistency");
    for (const active of [false, true]) {
      rerender(
        <ProgressTab relationship={relationship} onOpenOverlay={openOverlay} active={active} />,
      );
    }
    await settle();
    expect(api.getStrength).toHaveBeenCalledTimes(1);
  });

  it("reads the steps again after a phone sync", async () => {
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    const { relationship, rerender } = show();
    await screen.findByTestId("steps-chart");
    api.getStepsDays.mockResolvedValue(steps([[1, 7006], [0, 3204]]));
    syncedAt = "2026-12-27T07:00:00.000Z";
    rerender(<ProgressTab relationship={relationship} onOpenOverlay={openOverlay} active />);
    await waitFor(() => expect(chosen()).toBe(line(0, "3,204 steps")));
  });

  it("never shows one relationship's answers under another, also when they come late", async () => {
    api.getStrength.mockResolvedValue(strength(WEEKS));
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    const { rerender } = show();
    await screen.findByText("Training consistency");
    await screen.findByTestId("steps-chart");

    const never = new Promise<never>(() => undefined);
    let late: (value: StepsDaysResponse) => void = () => undefined;
    api.getStrength.mockReturnValue(never);
    api.getStepsDays.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    fireEvent.click(screen.getByText("Pull to refresh"));
    api.getStepsDays.mockReturnValue(never);
    rerender(
      <ProgressTab relationship={relationshipWith(nextRelationship++)} onOpenOverlay={openOverlay} />,
    );
    expect(screen.queryByText("Training consistency")).toBeNull();
    expect(screen.queryByText("Daily steps")).toBeNull();
    late(steps([[1, 7777]]));
    await settle();
    expect(screen.queryByText("Daily steps")).toBeNull();
  });
});

describe("once coaching has ended", () => {
  it("workouts stay readable; steps are neither shown nor read", async () => {
    api.getStrength.mockResolvedValue(strength(WEEKS));
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    show({ ended: true });
    await screen.findByText("Training consistency");
    expect(screen.getByRole("button", { name: "Exercise progress" })).toBeTruthy();
    await settle();
    expect(api.getStepsDays).not.toHaveBeenCalled();
    expect(screen.queryByText("Daily steps")).toBeNull();
  });

  it("hides steps that were on screen when coaching ends", async () => {
    api.getStepsDays.mockResolvedValue(steps([[1, 7006]]));
    const { relationship, rerender } = show();
    await screen.findByTestId("steps-chart");
    rerender(
      <ProgressTab relationship={{ ...relationship, status: "ended" }} onOpenOverlay={openOverlay} />,
    );
    expect(screen.queryByText("Daily steps")).toBeNull();
  });
});
