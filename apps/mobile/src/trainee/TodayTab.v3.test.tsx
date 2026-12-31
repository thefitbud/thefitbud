/**
 * Today v3 (Z9-1): kcal ring, macro bars and Workout / Meals / Steps chips for
 * an empty and a partly logged day. happy-dom + react-native-web: proves the
 * text, roles and labels, not layout (the Expo web captures do that).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDayViews } from "./dataCache";
import { longDayLabel } from "./useDayState";
import {
  coachingRelationshipSchema,
  effectivePlanResponseSchema,
  mealAssignmentSchema,
  stepsDaysResponseSchema,
  workoutAssignmentSchema,
  type MealAssignment,
} from "@fitbud/contracts";
import { mockAuth, render, screen, waitFor, fireEvent, act } from "../test/render";
import { addDays, localDateInTimezone, startOfWeekMonday } from "../lib/dates";
import { ApiClientError } from "@fitbud/api-client";
import { Appearance } from "react-native";
import { ThemeProvider } from "../providers/ThemeProvider";
import { themes } from "@fitbud/ui-mobile";

const TIME_ZONE = "Asia/Kolkata";
const TODAY = localDateInTimezone(TIME_ZONE);

const relationship = coachingRelationshipSchema.parse({
  id: "1b65e3ad-84cf-4fe1-a546-0d62656c2c79",
  trainerUserId: "a00ed048-8bac-4010-b641-dd888c8a8730",
  traineeUserId: "a0a69e20-297d-4101-a5e2-ecce9b8491cb",
  status: "active",
  onboardingStatus: "coaching_ready",
  invitationId: null,
  startedAt: "2026-09-01T06:30:00.000Z",
  endedAt: null,
  createdAt: "2026-09-01T06:30:00.000Z",
  updatedAt: "2026-11-01T06:30:00.000Z",
  trainerDisplayName: "Rahul Verma",
});

const livePlan = effectivePlanResponseSchema.parse({
  plan: {
    id: "3f4a9b2c-1d5e-4f60-9a71-8b2c3d4e5f60",
    coachingRelationshipId: relationship.id,
    title: "Strength block",
    createdAt: "2026-09-01T06:30:00.000Z",
    updatedAt: "2026-10-28T06:30:00.000Z",
  },
  version: {
    id: "5c6d7e8f-9a0b-41c2-83d4-e5f607182930",
    planId: "3f4a9b2c-1d5e-4f60-9a71-8b2c3d4e5f60",
    versionNumber: 3,
    status: "effective",
    recordVersion: 4,
    content: {
      workoutDays: [
        { id: "7a8b9c0d-1e2f-4304-9516-273849506172", order: 1, name: "Lower body B", exercises: [] },
      ],
      mealPrescriptions: [],
    },
    creationSource: "blank",
    sourceTemplateId: null,
    publishedAt: "2026-10-28T06:30:00.000Z",
    effectiveFrom: "2026-10-28T06:30:00.000Z",
    effectiveTo: null,
    createdAt: "2026-10-28T06:30:00.000Z",
    updatedAt: "2026-10-28T06:30:00.000Z",
  },
});

function meal(
  n: number,
  name: string,
  status: MealAssignment["status"],
): MealAssignment {
  const id = `00000000-0000-4000-8000-0000000001${n}0`;
  return mealAssignmentSchema.parse({
    id,
    coachingRelationshipId: relationship.id,
    planId: "3f4a9b2c-1d5e-4f60-9a71-8b2c3d4e5f60",
    planVersionId: "5c6d7e8f-9a0b-41c2-83d4-e5f607182930",
    mealPrescriptionId: `00000000-0000-4000-8000-0000000002${n}0`,
    mealName: name,
    localDate: TODAY,
    windowStartsAt: `${TODAY}T0${n}:00:00.000Z`,
    windowEndsAt: `${TODAY}T0${n}:59:00.000Z`,
    photoRequired: false,
    status,
    scheduleStatus: "scheduled",
    prescription: {
      id: `00000000-0000-4000-8000-0000000003${n}0`,
      order: n,
      name,
      mealType: "lunch",
      photoRequired: false,
      items: [
        {
          name: "Vegetable poha",
          portionLabel: "1 bowl",
          calories: 400,
          proteinGrams: 20,
          carbsGrams: 60,
          fatGrams: 10,
        },
      ],
      instructions: null,
      scheduleHint: null,
    },
    compliance: null,
    createdAt: `${TODAY}T00:00:00.000Z`,
    updatedAt: `${TODAY}T00:00:00.000Z`,
  });
}

const workoutAssignment = workoutAssignmentSchema.parse({
  id: "00000000-0000-4000-8000-000000000501",
  coachingRelationshipId: relationship.id,
  planId: "3f4a9b2c-1d5e-4f60-9a71-8b2c3d4e5f60",
  planVersionId: "5c6d7e8f-9a0b-41c2-83d4-e5f607182930",
  workoutDayId: "7a8b9c0d-1e2f-4304-9516-273849506172",
  workoutDayName: "Lower body B",
  localDate: TODAY,
  windowStartsAt: `${TODAY}T13:00:00.000Z`,
  windowEndsAt: `${TODAY}T15:00:00.000Z`,
  status: "assigned",
  workoutDay: {
    id: "7a8b9c0d-1e2f-4304-9516-273849506172",
    order: 1,
    name: "Lower body B",
    exercises: [1, 2].map((n) => ({
      id: `00000000-0000-4000-8000-00000000060${n}`,
      order: n,
      name: n === 1 ? "Back squat" : "Romanian deadlift",
      instructions: null,
      setTargets: [1, 2, 3].map((o) => ({
        id: `00000000-0000-4000-8000-0000000007${n}${o}`,
        order: o,
        reps: 8,
        loadLabel: null,
        rpe: null,
      })),
    })),
  },
  execution: null,
  createdAt: `${TODAY}T00:00:00.000Z`,
  updatedAt: `${TODAY}T00:00:00.000Z`,
});

let failDay = false;
let failOutbox = false;
let apiReachable: boolean | null = null;
let holdDay: Promise<void> | null = null;
let outboxRows: { status: string; payloadJson: string }[] = [];
let workouts: unknown[] = [];
let meals: MealAssignment[] = [];
let stepsToday: unknown = { localDate: TODAY, steps: null, target: 8000 };
let notifications: unknown[] = [];
let coachNoteItems: unknown[] = [];
let reminderStatus: unknown = null;
let executionDetail: unknown = null;
let checkinItems: unknown[] = [];
let holdSteps: Promise<void> | null = null;
let stepDays: { localDate: string; steps: number }[] = [];
let holdWeek: Promise<void> | null = null;
let weekError: Error | null = null;
const getStepsDays = vi.fn(async (from: string, to: string) => {
  if (holdWeek) await holdWeek;
  if (weekError) throw weekError;
  return stepsDaysResponseSchema.parse({
    target: 8000,
    from,
    to,
    days: stepDays
      .filter((day) => day.localDate >= from && day.localDate <= to)
      .map((day) => ({
        ...day,
        source: "health_connect",
        syncedAt: `${day.localDate}T17:00:00.000Z`,
      })),
  });
});
const syncSteps = vi.fn();
const markRead = vi.fn(async () => null);
const resume = vi.fn(async () => ({ mode: "normal", pausedUntil: null }));

const api = new Proxy(
  {},
  {
    get(_t, key: string) {
      if (key === "listWorkoutAssignments")
        return async () => {
          if (failDay) throw new TypeError("Network request failed");
          return { items: workouts, nextCursor: null };
        };
      if (key === "listMealAssignments")
        return async () => {
          if (holdDay) await holdDay;
          if (failDay) throw new TypeError("Network request failed");
          return { items: meals, nextCursor: null };
        };
      if (key === "listCheckins")
        return async () => ({ items: checkinItems, nextCursor: null });
      if (key === "listMeCoachNotes")
        return async () => ({ items: coachNoteItems });
      if (key === "listNotifications")
        return async () => ({ items: notifications, nextCursor: null });
      if (key === "getReminderStatus") return async () => reminderStatus;
      if (key === "markNotificationRead") return markRead;
      if (key === "resumeReminders") return resume;
      if (key === "getStepsToday")
        return async () => {
          if (holdSteps) await holdSteps;
          return stepsToday;
        };
      if (key === "getStepsDays") return getStepsDays;
      if (key === "getWorkoutExecution") return async () => executionDetail;
      if (key === "then") return undefined;
      return async () => null;
    },
  },
);

const auth = mockAuth({
  api,
  me: {
    id: relationship.traineeUserId,
    email: "aarav.ontrack@demo.fitbud.test",
    timezone: TIME_ZONE,
  },
});

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../auth/AuthProvider",
  );
  return { ...actual, useAuth: () => auth };
});
vi.mock("../sync/SyncProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../sync/SyncProvider",
  );
  return {
    ...actual,
    useReachability: () =>
      apiReachable === null
        ? null
        : { isReachable: () => apiReachable, subscribe: () => () => undefined },
    useSyncEngine: () => ({
      pullAndApply: vi.fn(async () => undefined),
      store: {
        upsertLocal: vi.fn(),
        listLocal: vi.fn(async () => []),
        listOutbox: vi.fn(async () => {
          if (failOutbox) throw new Error("storage");
          return outboxRows;
        }),
        getMeta: vi.fn(async () => ({ cursor: null, lastSyncedAt: null })),
      },
      enqueue: vi.fn(),
    }),
  };
});

let stepsSync: { kind: string } = { kind: "idle" };
vi.mock("./steps/useStepsSync", () => ({
  useStepsSync: () => ({ status: stepsSync, sync: syncSteps }),
}));

// Screen's own `onRefresh` is what a pull calls; react-native-web has no pull.
vi.mock("../components/Screen", async () => {
  const actual = await vi.importActual<typeof import("../components/Screen")>(
    "../components/Screen",
  );
  return {
    ...actual,
    Screen: (props: React.ComponentProps<typeof actual.Screen>) => (
      <>
        <button type="button" data-testid="pull-to-refresh" onClick={() => props.onRefresh?.()} />
        <actual.Screen {...props} />
      </>
    ),
  };
});

vi.mock("../providers/ConfigProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../providers/ConfigProvider",
  );
  return {
    ...actual,
    useConfig: () => ({ config: null, loading: false, refresh: async () => undefined }),
  };
});

const { TodayTab, effectivePlanStateFor } = await import("./TodayTab");
const fgModule = await import("./notifications/ForegroundBanner");
const { setForegroundBannerActive } = await import("./today/bannerSlot");
const { markAppOpened } = await import("../lib/appSession");

const completedWorkout = workoutAssignmentSchema.parse({
  ...workoutAssignment,
  status: "completed",
  execution: {
    id: "00000000-0000-4000-8000-000000000801",
    assignmentId: workoutAssignment.id,
    coachingRelationshipId: relationship.id,
    planVersionId: workoutAssignment.planVersionId,
    traineeUserId: relationship.traineeUserId,
    status: "completed",
    recordVersion: 3,
    startedAt: `${TODAY}T13:00:00.000Z`,
    pausedAt: null,
    completedAt: `${TODAY}T13:52:00.000Z`,
    sessionRpe: null,
    requireSessionRpe: false,
    createdAt: `${TODAY}T13:00:00.000Z`,
    updatedAt: `${TODAY}T13:52:00.000Z`,
  },
});

let openOverlay = vi.fn();

let onSelectDate = vi.fn();

function renderToday(
  selectedDate: string = TODAY,
  extra: Partial<React.ComponentProps<typeof TodayTab>> = {},
) {
  return render(
    <TodayTab
      relationship={relationship}
      planState={effectivePlanStateFor(livePlan)}
      planCacheError={null}
      selectedDate={selectedDate}
      onSelectDate={onSelectDate}
      onStartWorkout={() => undefined}
      onOpenDiet={() => undefined}
      onOpenCheckin={() => undefined}
      onRefreshPlan={() => undefined}
      onOpenOverlay={openOverlay}
      {...extra}
    />,
  );
}

beforeEach(() => {
  openOverlay = vi.fn();
  onSelectDate = vi.fn();
  holdDay = null;
  notifications = [];
  coachNoteItems = [];
  reminderStatus = null;
  executionDetail = null;
  checkinItems = [];
  markRead.mockClear();
  resume.mockClear();
  failOutbox = false;
  apiReachable = null;
  outboxRows = [];
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  failDay = false;
  meals = [];
  workouts = [];
  stepsToday = { localDate: TODAY, steps: null, target: 8000 };
  stepsSync = { kind: "idle" };
  holdSteps = null;
  stepDays = [];
  holdWeek = null;
  weekError = null;
  getStepsDays.mockClear();
  syncSteps.mockClear();
  // The app has been open since before anything here arrived.
  markAppOpened(0);
});

describe("Today v3 summary", () => {
  it("empty day: zero ring, zero bars, Meals 0 of N, Set up steps", async () => {
    meals = [
      meal(1, "Early morning", "pending"),
      meal(2, "Breakfast", "pending"),
    ];
    const view = renderToday();
    await waitFor(() => {
      expect(screen.getByTestId("today-summary")).toBeTruthy();
    });
    expect(screen.getByLabelText("0 of 800 kcal")).toBeTruthy();
    expect(screen.getByLabelText("Protein 0 of 40 g")).toBeTruthy();
    expect(screen.getByLabelText("Meals 0 of 2")).toBeTruthy();
    expect(screen.getByLabelText("Workout: rest day")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText("Steps: set up steps")).toBeTruthy();
    });
    expect(view.container.textContent).not.toMatch(/%/);
  });

  it("partial day: logged kcal and macros against the plan, server steps", async () => {
    meals = [
      meal(1, "Early morning", "confirmed"),
      meal(2, "Breakfast", "pending"),
    ];
    stepsToday = { localDate: TODAY, steps: 6240, target: 8000 };
    const view = renderToday();
    await waitFor(() => {
      expect(screen.getByLabelText("400 of 800 kcal")).toBeTruthy();
    });
    expect(screen.getByLabelText("Protein 20 of 40 g")).toBeTruthy();
    expect(screen.getByLabelText("Meals 1 of 2")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText("Steps 6,240 of 8,000")).toBeTruthy();
    });
    expect(view.container.textContent).not.toMatch(/%/);
  });

  it("reads steps again once the phone has sent them, and never says 'set up' while it is reading", async () => {
    meals = [meal(1, "Early morning", "pending")];
    stepsSync = { kind: "syncing" };
    const props: React.ComponentProps<typeof TodayTab> = {
      relationship,
      planState: effectivePlanStateFor(livePlan),
      planCacheError: null,
      selectedDate: TODAY,
      onSelectDate,
      onStartWorkout: () => undefined,
      onOpenDiet: () => undefined,
      onOpenCheckin: () => undefined,
      onRefreshPlan: () => undefined,
      onOpenOverlay: openOverlay,
    };
    const view = render(<TodayTab {...props} />);
    await waitFor(() => expect(screen.getByTestId("today-summary")).toBeTruthy());
    expect(screen.getByLabelText("Steps loading")).toBeTruthy();
    expect(screen.queryByLabelText("Steps: set up steps")).toBeNull();
    // The upload lands after Today asked the server.
    stepsToday = { localDate: TODAY, steps: 4200, target: 8000 };
    stepsSync = { kind: "synced" };
    view.rerender(<TodayTab {...props} />);
    await waitFor(() => expect(screen.getByLabelText("Steps 4,200 of 8,000")).toBeTruthy());
  });

  it("steps that were read but never reached the server say unavailable, not 'set up steps'", async () => {
    meals = [meal(1, "Early morning", "pending")];
    stepsSync = { kind: "error" };
    renderToday();
    await waitFor(() => expect(screen.getByLabelText("Steps unavailable")).toBeTruthy());
    expect(screen.queryByLabelText("Steps: set up steps")).toBeNull();
  });

  it("a failed steps read says unavailable, not 'set up steps'", async () => {
    stepsToday = null;
    meals = [meal(1, "Early morning", "pending")];
    renderToday();
    await waitFor(() => {
      expect(screen.getByLabelText("Steps unavailable")).toBeTruthy();
    });
  });

  it("scheduled workout: chip reads 0 of 1 and the workout leads as the hero", async () => {
    workouts = [workoutAssignment];
    meals = [meal(1, "Early morning", "pending")];
    renderToday();
    await waitFor(() => {
      expect(screen.getByLabelText("Workout 0 of 1")).toBeTruthy();
    });
    expect(screen.getByText("Lower body B")).toBeTruthy();
    expect(
      screen.getByText(/^2 exercises(?: · about \d+ min)? · 6 sets$/),
    ).toBeTruthy();
    expect(screen.getByLabelText("Start workout")).toBeTruthy();
  });

  it("dark: the workout hero sits on heroB, never on the same colour as its text (Z12-46)", async () => {
    workouts = [workoutAssignment];
    meals = [meal(1, "Early morning", "pending")];
    vi.spyOn(Appearance, "getColorScheme").mockReturnValue("dark");
    render(
      <ThemeProvider>
        <TodayTab
          relationship={relationship}
          planState={effectivePlanStateFor(livePlan)}
          planCacheError={null}
          selectedDate={TODAY}
          onSelectDate={onSelectDate}
          onStartWorkout={() => undefined}
          onOpenDiet={() => undefined}
          onOpenCheckin={() => undefined}
          onRefreshPlan={() => undefined}
          onOpenOverlay={openOverlay}
        />
      </ThemeProvider>,
    );
    const title = await screen.findByText("Lower body B");
    const dark = themes.dark.colors;
    // "rgb(242, 242, 246)" and "rgba(242, 242, 246, 1.00)" are the same colour.
    const rgbOf = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const toRgb = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return [n >> 16, (n >> 8) & 255, n & 255];
    };
    expect(dark.heroB).not.toBe(dark.heroFg);
    expect(rgbOf(getComputedStyle(title).color)).toEqual(toRgb(dark.heroFg));
    let node: HTMLElement | null = title;
    let bg = "";
    while (node && !bg) {
      const c = getComputedStyle(node).backgroundColor;
      if (c && !/^rgba\(0, 0, 0, 0(\.0+)?\)$/.test(c) && c !== "transparent") bg = c;
      node = node.parentElement;
    }
    expect(rgbOf(bg)).toEqual(toRgb(dark.heroB));
  });

  it("a session the list has not caught up with reads Continue, as on Workout (Z12-44)", async () => {
    // The list still says assigned; the execution summary says started.
    workouts = [
      workoutAssignmentSchema.parse({
        ...completedWorkout,
        status: "assigned",
        execution: {
          ...completedWorkout.execution,
          status: "started",
          completedAt: null,
        },
      }),
    ];
    renderToday();
    expect(await screen.findByLabelText("Continue workout")).toBeTruthy();
    expect(screen.queryByLabelText("Start workout")).toBeNull();
  });

  it("meals are a flat list with a logged count and a status chip per row", async () => {
    meals = [
      meal(1, "Early morning", "confirmed"),
      meal(2, "Breakfast", "pending"),
    ];
    renderToday();
    await waitFor(() => {
      expect(screen.getByText("1 of 2 logged ›")).toBeTruthy();
    });
    expect(screen.getByText("Logged")).toBeTruthy();
  });
});

describe("Today v3 done and rest states", () => {
  it("done day: green done chips, done card with time and duration", async () => {
    workouts = [completedWorkout];
    meals = [meal(1, "Early morning", "confirmed")];
    stepsToday = { localDate: TODAY, steps: 8420, target: 8000 };
    const view = renderToday();
    await waitFor(() => {
      expect(screen.getByLabelText("Workout 1 of 1, done")).toBeTruthy();
    });
    expect(screen.getByLabelText("Meals 1 of 1, done")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText("Steps 8,420 of 8,000, done")).toBeTruthy();
    });
    expect(screen.getByText("Done · 7:22 pm")).toBeTruthy();
    expect(screen.getByText("Lower body B")).toBeTruthy();
    expect(screen.getByText("2 exercises · 52 min")).toBeTruthy();
    expect(screen.queryByLabelText("Start workout")).toBeNull();
    expect(screen.queryByText(/Rest day/)).toBeNull();
    expect(view.container.textContent).not.toMatch(/%/);
  });

  it("lagging assignment status with a completed execution: Done card, no Start workout, due check-in still shows (MFX-2)", async () => {
    workouts = [
      workoutAssignmentSchema.parse({
        ...completedWorkout,
        status: "assigned",
      }),
    ];
    checkinItems = [
      {
        id: "00000000-0000-4000-8000-0000000b0003",
        localDate: TODAY,
        status: "due",
        review: null,
      },
    ];
    renderToday(TODAY, { onViewSummary: () => undefined });
    await screen.findByText(/^Weekly check-in · Due /);
    expect(screen.getByLabelText("Start check-in")).toBeTruthy();
    expect(screen.getByText("Lower body B")).toBeTruthy();
    expect(screen.getByLabelText("View summary")).toBeTruthy();
    expect(screen.queryByLabelText("Start workout")).toBeNull();
    expect(screen.queryByText("Start workout")).toBeNull();
  });

  it("partly done day: chips not yet complete carry no done state", async () => {
    workouts = [completedWorkout];
    meals = [
      meal(1, "Early morning", "confirmed"),
      meal(2, "Breakfast", "pending"),
    ];
    renderToday();
    await waitFor(() => {
      expect(screen.getByLabelText("Workout 1 of 1, done")).toBeTruthy();
    });
    expect(screen.getByLabelText("Meals 1 of 2")).toBeTruthy();
  });

  it("rest day: neutral chip, rest card with the next workout, header says rest day", async () => {
    meals = [meal(1, "Early morning", "confirmed")];
    const tomorrow = new Date(`${TODAY}T00:00:00.000Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const nextDate = tomorrow.toISOString().slice(0, 10);
    workouts = [
      {
        ...workoutAssignment,
        id: "00000000-0000-4000-8000-000000000502",
        localDate: nextDate,
        windowStartsAt: `${nextDate}T13:00:00.000Z`,
        windowEndsAt: `${nextDate}T15:00:00.000Z`,
      },
    ];
    const view = renderToday();
    await waitFor(() => {
      expect(screen.getByText("Recovery is part of the plan")).toBeTruthy();
    });
    expect(screen.getByLabelText("Workout: rest day")).toBeTruthy();
    await waitFor(() => {
      expect(
        screen.getByText(/^Next: Lower body B · \w{3} \d{1,2} \w{3}(?: \d{4})?, 6:30 pm$/),
      ).toBeTruthy();
    });
    // The plan-loaded marker stays; on a rest day it announces the rest day.
    const header = screen.getByText("Today's workout");
    expect(header.getAttribute("aria-label")).toBe("Today's workout: rest day");
    expect(view.container.textContent).not.toMatch(/%|\d{4}-\d{2}-\d{2}/);
  });

  it("rest day leads with the rest card even with a meal due; no meal hero", async () => {
    meals = [meal(1, "Early morning", "pending")];
    renderToday();
    await waitFor(() => {
      expect(screen.getByText("Recovery is part of the plan")).toBeTruthy();
    });
    expect(screen.queryByLabelText("Eaten as planned")).toBeNull();
    expect(screen.getByText("Early morning")).toBeTruthy();
  });

  it("rest day with nothing scheduled omits the Next line", async () => {
    renderToday();
    await waitFor(() => {
      expect(screen.getByText("Recovery is part of the plan")).toBeTruthy();
    });
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });

  it("Steps chip opens the steps setup screen", async () => {
    const { fireEvent } = await import("../test/render");
    renderToday();
    const chip = await screen.findByLabelText("Steps: set up steps");
    fireEvent.click(chip);
    expect(openOverlay).toHaveBeenCalledWith({ screen: "steps_settings", from: "Today" });
  });

  it("scheduled workout keeps the hidden header text without the rest-day label", async () => {
    workouts = [workoutAssignment];
    renderToday();
    const header = await screen.findByText("Today's workout");
    // Explicit label so iOS a11y exposes the marker (FitBud #485).
    expect(header.getAttribute("aria-label")).toBe("Today's workout");
  });

  it("a failed day load does not read as a rest day", async () => {
    failDay = true;
    renderToday();
    // No network: the neutral offline banner (D-W14-9), not a crit one.
    await waitFor(() => {
      expect(screen.getByText(/^You're offline\./)).toBeTruthy();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Recovery is part of the plan")).toBeNull();
    expect(screen.queryByText("Rest day")).toBeNull();
    expect(screen.queryByLabelText("Workout: rest day")).toBeNull();
    const header = screen.getByText("Today's workout");
    expect(header.getAttribute("aria-label")).toBe("Today's workout");
  });

  it("Next line skips missed workouts", async () => {
    const tomorrow = new Date(`${TODAY}T00:00:00.000Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const d = tomorrow.toISOString().slice(0, 10);
    workouts = [{ ...workoutAssignment, id: "00000000-0000-4000-8000-000000000503", localDate: d, windowStartsAt: `${d}T13:00:00.000Z`, windowEndsAt: `${d}T15:00:00.000Z`, status: "missed" }];
    renderToday();
    await waitFor(() => {
      expect(screen.getByText("Recovery is part of the plan")).toBeTruthy();
    });
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });
});

function dayBefore(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function queuedRow(n: number, status = "pending") {
  return {
    status,
    payloadJson: JSON.stringify({
      assignmentId: `00000000-0000-4000-8000-0000000001${n}0`,
      body: { photoIntent: null },
    }),
  };
}

describe("Today v3 past day, loading and offline", () => {
  const PAST = dayBefore(TODAY, 2);

  it("past day: TR-06c banner (late logging still open), no workout card", async () => {
    workouts = [
      { ...workoutAssignment, localDate: PAST, windowStartsAt: `${PAST}T13:00:00.000Z`, windowEndsAt: `${PAST}T15:00:00.000Z` },
    ];
    meals = [{ ...meal(1, "Breakfast", "overdue"), localDate: PAST }];
    renderToday(PAST);
    const banner = await screen.findByLabelText(/^Past day\./);
    await waitFor(() =>
      expect(banner.textContent).toBe(
        "Past days are read-only. You can still log a missed meal until Rahul reviews the day.",
      ),
    );
    expect(banner.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(screen.queryByText("Start workout")).toBeNull();
    expect(screen.queryByText("Today's workout")).toBeNull();
    // The way back is the coral-ringed today in the strip (TR-06c).
    expect(screen.queryByRole("button", { name: "Back to today" })).toBeNull();
  });

  it("today has no past banner", async () => {
    renderToday();
    await screen.findByRole("heading", { name: "Meals" });
    expect(screen.queryByText("Back to today")).toBeNull();
  });

  it("loading: skeleton in place of the cards, gone once the day loads", async () => {
    let release: () => void = () => undefined;
    holdDay = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderToday();
    await screen.findByLabelText("Loading today");
    expect(screen.queryByLabelText("Open diet")).toBeNull();
    expect(screen.queryByText("Rest day")).toBeNull();
    release();
    await waitFor(() => {
      expect(screen.queryByLabelText("Loading today")).toBeNull();
    });
    expect(screen.getByLabelText("Open diet")).toBeTruthy();
  });

  it("offline with 1 log queued says 1 log waiting to send", async () => {
    failDay = true;
    outboxRows = [queuedRow(1)];
    renderToday();
    await screen.findByText("1 log waiting to send");
  });

  it("offline with 3 logs queued says 3 logs waiting to send; failed rows do not count", async () => {
    failDay = true;
    outboxRows = [queuedRow(1), queuedRow(2), queuedRow(3, "in_flight"), queuedRow(4, "rejected")];
    renderToday();
    await screen.findByText("3 logs waiting to send");
  });

  it("offline with nothing queued shows the neutral offline banner only", async () => {
    failDay = true;
    renderToday();
    await screen.findByText(/^You're offline\./);
    expect(screen.queryByText(/waiting to send/)).toBeNull();
  });

  it("device offline: queued meal row carries a Waiting to send chip", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    meals = [meal(1, "Breakfast", "pending"), meal(2, "Lunch", "pending")];
    outboxRows = [queuedRow(1)];
    renderToday();
    await screen.findByText("1 log waiting to send");
    expect(screen.getAllByLabelText("Waiting to send")).toHaveLength(1);
  });

  it("past completed workout keeps a read-only Done card, no Start workout", async () => {
    workouts = [
      {
        ...completedWorkout,
        localDate: PAST,
        windowStartsAt: `${PAST}T13:00:00.000Z`,
        windowEndsAt: `${PAST}T15:00:00.000Z`,
      },
    ];
    renderToday(PAST);
    await screen.findByLabelText("Workout done: Lower body B");
    expect(screen.queryByText("Start workout")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start workout" })).toBeNull();
  });

  it("a skipped meal reads Skipped, not a green Logged", async () => {
    meals = [
      { ...meal(1, "Breakfast", "skipped"), localDate: PAST },
      { ...meal(2, "Lunch", "confirmed"), localDate: PAST },
    ];
    renderToday(PAST);
    await screen.findByLabelText(/^Past day\./);
    expect(screen.getAllByText("Logged")).toHaveLength(1);
    expect(screen.getAllByText("Skipped")).toHaveLength(1);
  });

  it("past day: a logged meal reads Logged", async () => {
    meals = [
      { ...meal(1, "Breakfast", "confirmed"), localDate: PAST },
      { ...meal(2, "Lunch", "overdue"), localDate: PAST },
    ];
    renderToday(PAST);
    await screen.findByLabelText(/^Past day\./);
    expect(screen.getAllByText("Logged")).toHaveLength(1);
  });

  it("an unreadable outbox never reads as 0 waiting", async () => {
    failDay = true;
    failOutbox = true;
    renderToday();
    await screen.findByText(/^You're offline\./);
    expect(screen.queryByText(/waiting to send/)).toBeNull();
  });

  it("many set-level rows for one workout count as one log", async () => {
    failDay = true;
    outboxRows = [1, 2, 3, 4].map((n) => ({
      status: "pending",
      recordId: "00000000-0000-4000-8000-000000000801",
      payloadJson: JSON.stringify({
        executionId: "00000000-0000-4000-8000-000000000801",
        setExecutionId: `00000000-0000-4000-8000-00000000090${n}`,
      }),
    }));
    renderToday();
    await screen.findByText("1 log waiting to send");
  });

  describe("banners (Z9-4)", () => {
    const notif = (type: string, extra: Record<string, unknown> = {}) => ({
      id: "00000000-0000-4000-8000-0000000a0001",
      recipientUserId: relationship.traineeUserId,
      coachingRelationshipId: relationship.id,
      type,
      notificationType: type,
      domainEntityId: "00000000-0000-4000-8000-0000000a0002",
      createdAt: `${TODAY}T08:00:00.000Z`,
      readAt: null,
      route: "/today",
      ...extra,
    });

    it("shows the reviewed banner (frame 113) and opens the reviewed check-in", async () => {
      notifications = [notif("checkin_reviewed")];
      checkinItems = [
        {
          id: "00000000-0000-4000-8000-0000000a0002",
          localDate: "2026-10-16",
          status: "reviewed",
          review: { outcome: "acknowledged", notes: "Good week." },
        },
      ];
      const onOpenCheckin = vi.fn();
      render(
        <TodayTab
          relationship={relationship}
          planState={effectivePlanStateFor(livePlan)}
          planCacheError={null}
          selectedDate={TODAY}
          onSelectDate={onSelectDate}
          onStartWorkout={() => undefined}
          onOpenDiet={() => undefined}
          onOpenCheckin={onOpenCheckin}
          onRefreshPlan={() => undefined}
          onOpenOverlay={openOverlay}
        />,
      );
      await screen.findByText("Rahul reviewed your check-in");
      screen.getByText("Tap to read the note");
      fireEvent.click(screen.getByRole("button", { name: "Open check-in review" }));
      await waitFor(() => expect(onOpenCheckin).toHaveBeenCalledTimes(1));
      expect(onOpenCheckin.mock.calls[0]![0].id).toBe(
        "00000000-0000-4000-8000-0000000a0002",
      );
      expect(markRead).toHaveBeenCalledWith("00000000-0000-4000-8000-0000000a0001");
      expect(screen.queryByText("Rahul reviewed your check-in")).toBeNull();
    });

    it("one banner at a time: reviewed banner waits while a meal or note banner is up", async () => {
      notifications = [notif("checkin_reviewed")];
      act(() => setForegroundBannerActive(true));
      renderToday();
      await screen.findByLabelText("Open diet");
      expect(screen.queryByText("Rahul reviewed your check-in")).toBeNull();
      act(() => setForegroundBannerActive(false));
      await screen.findByText("Rahul reviewed your check-in");
    });

    it("no reviewed banner without an unread reviewed notification", async () => {
      notifications = [notif("checkin_reviewed", { readAt: "2026-11-01T00:00:00.000Z" })];
      renderToday();
      await screen.findByLabelText("Open diet");
      expect(screen.queryByText("Rahul reviewed your check-in")).toBeNull();
    });

    it("paused reminders card (frame 115) and Turn back on", async () => {
      reminderStatus = {
        mode: "paused",
        pausedUntil: "2026-11-25T10:00:00.000Z",
        pushDeliverable: true,
        trainerDisabled: {},
      };
      renderToday();
      await screen.findByText(/Meal reminders paused/);
      screen.getByText(/paused them until Wed 25 Nov/);
      fireEvent.click(screen.getByRole("button", { name: "Turn back on" }));
      await waitFor(() => expect(resume).toHaveBeenCalled());
      await waitFor(() =>
        expect(screen.queryByText(/Meal reminders paused/)).toBeNull(),
      );
    });

    it("no paused card in normal mode", async () => {
      reminderStatus = { mode: "normal", pausedUntil: null };
      renderToday();
      await screen.findByLabelText("Open diet");
      expect(screen.queryByText(/Meal reminders paused/)).toBeNull();
    });

    it("after a review Today shows the next check-in, not the reviewed one (F4c)", async () => {
      checkinItems = [
        {
          id: "00000000-0000-4000-8000-0000000b0001",
          localDate: "2026-10-16",
          status: "reviewed",
          review: { outcome: "acknowledged", notes: "Good week." },
        },
        {
          id: "00000000-0000-4000-8000-0000000b0002",
          localDate: "2026-10-23",
          status: "scheduled",
          review: null,
        },
      ];
      renderToday();
      await screen.findByText("Next check-in Fri 23 Oct");
      expect(screen.queryByText("Acknowledged")).toBeNull();
    });
  });

  describe("foreground banner (Z9-4, frames 29 and 29b)", () => {
    const { ForegroundBanner } = fgModule;
    const renderBanner = () =>
      render(
        <ForegroundBanner
          relationship={relationship}
          coachName="Rahul"
          onOpenMeal={() => undefined}
          onGoToday={() => undefined}
        />,
      );

    it("meal banner: title, foods and tap to log (frame 29)", async () => {
      // The banner shows a meal only MEAL_REMINDER_AFTER_MINUTES (40) after its slot, in
      // the trainee's zone. Pin the clock to 09:00 IST on TODAY so a 00:00 breakfast is
      // always due; with the real clock this failed daily between 00:00 and 00:40 IST.
      // Only Date is faked, so findByText's timers stay real.
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(`${TODAY}T09:00:00+05:30`));
      try {
        const due = meal(1, "Breakfast", "pending");
        meals = [
          {
            ...due,
            prescription: { ...due.prescription, localTime: "00:00" },
          } as MealAssignment,
        ];
        renderBanner();
        await screen.findByText("Breakfast isn't logged yet");
        screen.getByText("Vegetable poha · tap to log");
        screen.getByText("FitBud · now");
      } finally {
        vi.useRealTimers();
      }
    });

    it("note banner: no preview when the note does not match the notification", async () => {
      meals = [];
      notifications = [
        {
          id: "00000000-0000-4000-8000-0000000c0001",
          type: "trainer_note_shared",
          createdAt: `${TODAY}T08:00:00.000Z`,
          domainEntityId: "00000000-0000-4000-8000-0000000c0002",
          readAt: null,
        },
      ];
      coachNoteItems = [
        { id: "00000000-0000-4000-8000-0000000c0099", body: "Other note.", seenAt: null },
      ];
      renderBanner();
      await screen.findByText("Rahul left a note");
      await waitFor(() => expect(screen.queryByText(/Other note/)).toBeNull());
    });

    it("note banner: title and the quoted note (frame 29b)", async () => {
      meals = [];
      notifications = [
        {
          id: "00000000-0000-4000-8000-0000000c0001",
          type: "trainer_note_shared",
          createdAt: `${TODAY}T08:00:00.000Z`,
          domainEntityId: "00000000-0000-4000-8000-0000000c0002",
          readAt: null,
        },
      ];
      coachNoteItems = [
        {
          id: "00000000-0000-4000-8000-0000000c0002",
          body: "Keep protein up on rest days.",
          seenAt: null,
        },
      ];
      renderBanner();
      await screen.findByText("Rahul left a note");
      screen.getByText('"Keep protein up on rest days."');
    });
  });
});

describe("Today header, past notice and done card (Z10-20)", () => {
  it("header: date eyebrow, Today title, bell with unread dot opens notifications", async () => {
    renderToday(TODAY, { unreadNotifications: 2 });
    await screen.findByRole("heading", { name: "Meals" });
    expect(screen.getByRole("heading", { name: "Today" })).toBeTruthy();
    // TR-06a: today's eyebrow is the long date alone.
    expect(screen.getByTestId("day-eyebrow").textContent).toBe(longDayLabel(TODAY));
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 2 unread" }));
    expect(openOverlay).toHaveBeenCalledWith({ screen: "notifications" });
  });

  it("header: sync button opens the sync overlay", async () => {
    renderToday();
    await screen.findByRole("heading", { name: "Meals" });
    fireEvent.click(
      await screen.findByRole("button", { name: "Sync status, Synced" }),
    );
    expect(openOverlay).toHaveBeenCalledWith({ screen: "sync" });
  });

  it("header: offline with nothing waiting reads 'Offline', never 'Synced' (TR-06e)", async () => {
    apiReachable = false;
    renderToday();
    await screen.findByRole("heading", { name: "Meals" });
    expect(
      await screen.findByRole("button", { name: "Sync status, Offline" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sync status, Synced" })).toBeNull();
  });

  it("header: a failed outbox row changes the sync button's label", async () => {
    outboxRows = [{ status: "rejected", payloadJson: "{}" }];
    renderToday();
    await screen.findByRole("heading", { name: "Meals" });
    expect(
      await screen.findByRole("button", {
        name: "Sync status, Couldn't send",
      }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sync status, Synced" })).toBeNull();
  });

  it("header: queued rows read 'Saved on phone'", async () => {
    outboxRows = [{ status: "pending", payloadJson: "{}" }];
    renderToday();
    expect(
      await screen.findByRole("button", {
        name: "Sync status, Saved on phone",
      }),
    ).toBeTruthy();
  });

  it("past day: the title stays Today, the eyebrow says past day, one notice shows", async () => {
    const past = dayBefore(TODAY, 2);
    const view = renderToday(past);
    await screen.findByLabelText(/^Past day\./);
    // TR-06c: "Thursday, 12 Nov · past day" over the "Today" title.
    expect(screen.getByRole("heading", { name: "Today" })).toBeTruthy();
    expect(screen.getByTestId("day-eyebrow").textContent).toBe(
      `${longDayLabel(past)} · past day`,
    );
    expect(screen.getAllByLabelText(/^Past day\./)).toHaveLength(1);
    expect(view.container.textContent).not.toMatch(/read-only except late logging/);
  });

  it("done card: executed of planned, and View summary hands the execution id on", async () => {
    workouts = [completedWorkout];
    const exerciseIds = completedWorkout.workoutDay.exercises.map((e) => e.id);
    executionDetail = {
      ...completedWorkout.execution,
      exercises: exerciseIds.map((exerciseId, i) => ({
        id: `00000000-0000-4000-8000-00000000090${i}`,
        workoutExecutionId: completedWorkout.execution!.id,
        exerciseId,
        name: `Exercise ${i + 1}`,
        order: i + 1,
        status: i === 0 ? "completed" : "pending",
        sets: [
          {
            id: `00000000-0000-4000-8000-00000000091${i}`,
            exerciseExecutionId: `00000000-0000-4000-8000-00000000090${i}`,
            setTargetId: completedWorkout.workoutDay.exercises[i]!.setTargets[0]!.id,
            order: 1,
            status: i === 0 ? "completed" : "pending",
            prescribedReps: 8,
            prescribedLoadLabel: null,
            actualReps: i === 0 ? 8 : null,
            actualLoadLabel: null,
            completedAt: i === 0 ? `${TODAY}T13:30:00.000Z` : null,
            createdAt: `${TODAY}T13:00:00.000Z`,
            updatedAt: `${TODAY}T13:52:00.000Z`,
          },
        ],
        createdAt: `${TODAY}T13:00:00.000Z`,
        updatedAt: `${TODAY}T13:52:00.000Z`,
      })),
    };
    const onViewSummary = vi.fn();
    renderToday(TODAY, { onViewSummary });
    expect(await screen.findByText("1 of 2 exercises · 52 min")).toBeTruthy();
    // Done-card label and View summary must both be addressable (iOS collapses
    // children when the label sits on the hero wrapper — FitBud #485).
    expect(
      screen.getByLabelText(`Workout done: ${completedWorkout.workoutDayName}`),
    ).toBeTruthy();
    const viewSummary = screen.getByRole("button", { name: "View summary" });
    expect(viewSummary).toBeTruthy();
    fireEvent.click(viewSummary);
    expect(onViewSummary).toHaveBeenCalledWith(completedWorkout.execution!.id);
  });

  it("done card keeps 'N exercises' when the full execution cannot be read", async () => {
    workouts = [completedWorkout];
    renderToday(TODAY, { onViewSummary: () => undefined });
    expect(await screen.findByText("2 exercises · 52 min")).toBeTruthy();
  });
});

function rerenderToday(
  view: ReturnType<typeof renderToday>,
  selectedDate: string,
) {
  view.rerender(
    <TodayTab
      relationship={relationship}
      planState={effectivePlanStateFor(livePlan)}
      planCacheError={null}
      selectedDate={selectedDate}
      onSelectDate={onSelectDate}
      onStartWorkout={() => undefined}
      onOpenDiet={() => undefined}
      onOpenCheckin={() => undefined}
      onRefreshPlan={() => undefined}
      onOpenOverlay={openOverlay}
    />,
  );
}

describe("Moving between days (Z12-40)", () => {
  it("a prefetched day (±3) paints in the same render, with no skeleton", async () => {
    const yesterday = dayBefore(TODAY, 1);
    meals = [{ ...meal(1, "Breakfast", "confirmed"), localDate: yesterday }];
    const view = renderToday(TODAY);
    await waitFor(() => {
      expect(screen.queryByLabelText("Loading today")).toBeNull();
    });
    // Let the ±3 prefetch settle, then hold every later load: a day that
    // still needed the network would now sit on the skeleton.
    await new Promise((resolve) => setTimeout(resolve, 50));
    holdDay = new Promise<void>(() => undefined);
    rerenderToday(view, yesterday);
    // Synchronously after the move: no skeleton, the past day is on screen.
    expect(screen.queryByLabelText("Loading today")).toBeNull();
    expect(screen.getByTestId("day-eyebrow").textContent).toBe(
      `${longDayLabel(yesterday)} · past day`,
    );
    expect(screen.getByLabelText(/^Past day\./)).toBeTruthy();
    // And back to today, also from cache.
    rerenderToday(view, TODAY);
    expect(screen.queryByLabelText("Loading today")).toBeNull();
    expect(screen.getByLabelText("Open diet")).toBeTruthy();
  });

  it("a first visit beyond the prefetch window shows the skeleton until it loads", async () => {
    const view = renderToday(TODAY);
    await screen.findByLabelText("Open diet");
    let release: () => void = () => undefined;
    holdDay = new Promise<void>((resolve) => {
      release = resolve;
    });
    rerenderToday(view, dayBefore(TODAY, 6));
    expect(screen.getByLabelText("Loading today")).toBeTruthy();
    release();
    await waitFor(() => {
      expect(screen.queryByLabelText("Loading today")).toBeNull();
    });
  });

  it("a cached day refetches underneath without a spinner when a log marks it stale", async () => {
    renderToday(TODAY);
    await screen.findByLabelText("Open diet");
    const { invalidateRelationshipDayData } = await import("./dataCache");
    let release: () => void = () => undefined;
    holdDay = new Promise<void>((resolve) => {
      release = resolve;
    });
    act(() => {
      invalidateRelationshipDayData(relationship.id);
    });
    // The refetch is held: the day keeps showing, with no skeleton.
    expect(screen.queryByLabelText("Loading today")).toBeNull();
    expect(screen.getByLabelText("Open diet")).toBeTruthy();
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByLabelText("Loading today")).toBeNull();
    expect(screen.getByLabelText("Open diet")).toBeTruthy();
  });
});

describe("Steps on past days (D-MFX1-26)", () => {
  // Last week, so both days are past whatever weekday the suite runs on.
  const LAST_MONDAY = addDays(startOfWeekMonday(TODAY), -7);
  const TUESDAY = addDays(LAST_MONDAY, 1);
  const WEDNESDAY = addDays(LAST_MONDAY, 2);
  const EARLIER = addDays(LAST_MONDAY, -5);

  function held(): { promise: Promise<void>; release: () => void } {
    let release: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  }

  it("a past day shows its own steps against the current target, from one read of its week", async () => {
    stepDays = [{ localDate: TUESDAY, steps: 8420 }];
    renderToday(TUESDAY);
    expect(await screen.findByLabelText("Steps 8,420 of 8,000, done")).toBeTruthy();
    expect(getStepsDays.mock.calls).toEqual([[LAST_MONDAY, addDays(LAST_MONDAY, 6)]]);
  });

  it("a past day with nothing saved says so, and never offers to set up", async () => {
    stepDays = [{ localDate: WEDNESDAY, steps: 100 }];
    renderToday(TUESDAY);
    expect(await screen.findByLabelText("No steps for this day")).toBeTruthy();
    expect(screen.queryByLabelText("Steps: set up steps")).toBeNull();
  });

  it("a failed read, as from an API without it, says unavailable", async () => {
    weekError = new ApiClientError({
      code: "NOT_FOUND",
      message: "Not found",
      requestId: "r",
      status: 404,
    });
    renderToday(TUESDAY);
    expect(await screen.findByLabelText("Steps unavailable")).toBeTruthy();
    expect(screen.queryByLabelText("Steps: set up steps")).toBeNull();
  });

  it("a future day stays unavailable and reads no week", async () => {
    renderToday(addDays(TODAY, 1));
    expect(await screen.findByLabelText("Steps unavailable")).toBeTruthy();
    expect(getStepsDays).not.toHaveBeenCalled();
  });

  it("moving between days never shows another day's number", async () => {
    stepsToday = { localDate: TODAY, steps: 6240, target: 8000 };
    stepDays = [
      { localDate: TUESDAY, steps: 1111 },
      { localDate: WEDNESDAY, steps: 2222 },
      { localDate: EARLIER, steps: 3333 },
    ];
    const view = renderToday(TODAY);
    await screen.findByLabelText("Steps 6,240 of 8,000");

    const first = held();
    holdWeek = first.promise;
    rerenderToday(view, TUESDAY);
    expect(await screen.findByLabelText("Steps loading")).toBeTruthy();
    expect(screen.queryByLabelText("Steps 6,240 of 8,000")).toBeNull();
    first.release();
    await screen.findByLabelText("Steps 1,111 of 8,000");

    // Same week: already read, so the next day is there at once.
    rerenderToday(view, WEDNESDAY);
    expect(screen.getByLabelText("Steps 2,222 of 8,000")).toBeTruthy();
    expect(getStepsDays).toHaveBeenCalledTimes(1);

    const second = held();
    holdWeek = second.promise;
    rerenderToday(view, EARLIER);
    expect(await screen.findByLabelText("Steps loading")).toBeTruthy();
    expect(screen.queryByLabelText("Steps 2,222 of 8,000")).toBeNull();
    second.release();
    await screen.findByLabelText("Steps 3,333 of 8,000");

    rerenderToday(view, TODAY);
    expect(await screen.findByLabelText("Steps 6,240 of 8,000")).toBeTruthy();
  });

  it("after midnight, the old today's number is not shown as the new day's", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(`${TODAY}T23:59:00+05:30`));
      stepsToday = { localDate: TODAY, steps: 6240, target: 8000 };
      const view = renderToday(TODAY);
      await screen.findByLabelText("Steps 6,240 of 8,000");

      const next = held();
      holdSteps = next.promise;
      const tomorrow = addDays(TODAY, 1);
      vi.setSystemTime(new Date(`${tomorrow}T00:01:00+05:30`));
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      rerenderToday(view, tomorrow);
      expect(await screen.findByLabelText("Steps loading")).toBeTruthy();
      expect(screen.queryByLabelText("Steps 6,240 of 8,000")).toBeNull();
      next.release();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a phone sync that settles reads the past day again, once", async () => {
    stepsSync = { kind: "synced" };
    const view = renderToday(TUESDAY);
    await screen.findByLabelText("No steps for this day");

    stepsSync = { kind: "syncing" };
    rerenderToday(view, TUESDAY);
    stepDays = [{ localDate: TUESDAY, steps: 5150 }];
    expect(getStepsDays).toHaveBeenCalledTimes(1);
    stepsSync = { kind: "synced" };
    rerenderToday(view, TUESDAY);
    await screen.findByLabelText("Steps 5,150 of 8,000");
    expect(getStepsDays).toHaveBeenCalledTimes(2);
  });

  it("pull to refresh starts a steps sync and reads the past day again (D-MFX1-22)", async () => {
    renderToday(TUESDAY);
    await screen.findByLabelText("No steps for this day");
    expect(syncSteps).not.toHaveBeenCalled();
    stepDays = [{ localDate: TUESDAY, steps: 700 }];
    fireEvent.click(screen.getByTestId("pull-to-refresh"));
    expect(syncSteps).toHaveBeenCalledTimes(1);
    await screen.findByLabelText("Steps 700 of 8,000");
  });
});

describe("Z12-46fu coach note card", () => {
  it("shows Read · 7:00 pm and marks the first note", async () => {
    // 13:30 UTC = 7:00 pm Asia/Kolkata
    coachNoteItems = [
      {
        id: "00000000-0000-4000-8000-0000000c0046",
        body: "Try 42.5 kg on the RDLs today if set 2 feels easy.",
        sharedAt: "2026-10-08T13:30:00.000Z",
        createdAt: "2026-10-08T13:30:00.000Z",
        seenAt: "2026-10-08T14:00:00.000Z",
      },
    ];
    renderToday();
    await screen.findByText("From your coach");
    expect(screen.getByTestId("coach-note-first")).toBeTruthy();
    expect(screen.getByText(/Read · .*7:00 pm/)).toBeTruthy();
  });
});

// Each test starts with no cached day views (Z12-40's per-day cache).
beforeEach(() => {
  clearDayViews();
});
