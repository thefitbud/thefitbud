/**
 * The trainee's selected day shows the state `GET /me/day/:date` returned
 * (Z5-8, G10; BT17 made `state` part of `MeDayResponse`).
 *
 * Before Z5-8 the mobile app fetched `/me/day` on Today and Diet but never
 * read its `state`: the strip took every day, the selected one included, from
 * `/me/week` alone, so a selected day whose week failed to load showed the
 * no-information dot although the day's own response said what happened on
 * it. These tests render the strip from a parsed `MeDayResponse` and check
 * the selected day says that state, one test per state the contract allows.
 *
 * The shared strip says each day's date and state in its accessible name on
 * every platform, so the tests read that name.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDayViews } from "./dataCache";
import {
  coachingRelationshipSchema,
  effectivePlanResponseSchema,
  meDayResponseSchema,
  type MeDayResponse,
  type WeekDayState,
  type WeekReadModel,
} from "@fitbud/contracts";
import { formatCivilDate, labelFor } from "@fitbud/core";
import { DateNavigator } from "@fitbud/ui-mobile";
import { mockAuth, render, screen, waitFor } from "../test/render";
import {
  addDays,
  localDateInTimezone,
  startOfWeekMonday,
  weekDatesFrom,
} from "../lib/dates";

vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));

const TIME_ZONE = "Asia/Kolkata";
const TODAY = localDateInTimezone(TIME_ZONE);

/** Realistic `/me/day` body, parsed by the contract the API answers with. */
function meDay(date: string, state: WeekDayState): MeDayResponse {
  return meDayResponseSchema.parse({
    date,
    state,
    assignments: {
      workouts: [
        { id: "7a8b9c0d-1e2f-4304-9516-273849506172", name: "Upper body A" },
      ],
      meals: [
        { id: "2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091", slotKey: "breakfast" },
      ],
    },
    logs: { workouts: state === "done" ? 1 : 0, meals: 1 },
    totals: {
      kcalScaled: 420,
      perMeal: [{ slotKey: "breakfast", kcalScaled: 420 }],
    },
  });
}

let dayResponse: MeDayResponse | null = null;
let weekResponse: WeekReadModel | null = null;
/** Per-date `/me/day`; defaults to `dayResponse` for any date. */
let dayFetch: (date: string) => Promise<MeDayResponse | null> = async () =>
  dayResponse;

const api = new Proxy(
  {},
  {
    get(_target, key: string) {
      if (key === "then") return undefined;
      if (key === "getMeDay") return (date: string) => dayFetch(date);
      if (key === "getMeWeek") return async () => weekResponse;
      if (key === "listMeCoachNotes") return async () => ({ items: [] });
      return async () => ({ items: [], nextCursor: null });
    },
  },
);

const auth = mockAuth({
  api,
  me: {
    id: "a0a69e20-297d-4101-a5e2-ecce9b8491cb",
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

const syncEngine = {
  pullAndApply: vi.fn(async () => undefined),
  store: {
    upsertLocal: vi.fn(async () => undefined),
    listLocal: vi.fn(async () => []),
    listOutbox: vi.fn(async () => []),
  },
  enqueue: vi.fn(async () => undefined),
};

vi.mock("../sync/SyncProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../sync/SyncProvider",
  );
  return { ...actual, useSyncEngine: () => syncEngine };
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

const { navigatorDaysFor, TraineeDateNavigator } = await import(
  "./TraineeDateNavigator"
);
const { TodayTab, effectivePlanStateFor } = await import("./TodayTab");
const { DietTab } = await import("./DietTab");

const WEEK = weekDatesFrom(startOfWeekMonday(TODAY));
const labels = {
  timeZone: TIME_ZONE,
  weekdayShortOf: () => "Wed",
  dayOfMonthOf: (_tz: string, date: string) => date.slice(8),
};

/**
 * What the native strip says for each server state (Z7-18, D-W7-13).
 * `missed` is spoken as "Missed" (the strip's `open` maps to it).
 */
const SPOKEN: Record<WeekDayState, string> = {
  done: "Done",
  partial: "Partial",
  due: "To do",
  missed: "Missed",
  rest: "Rest",
  future: "Upcoming",
};
const STATES = Object.keys(SPOKEN) as WeekDayState[];

/**
 * Background colours of the web strip's dots, in day order: the one inline
 * background inside each day button (the pill's own styles are classes).
 */
/** The strip's spoken name for a day: its date and state. */
function spoken(date: string, state: WeekDayState): string {
  return `${formatCivilDate(date)}, ${labelFor("week_day_state", state)}`;
}

beforeEach(() => {
  dayResponse = null;
  weekResponse = null;
  dayFetch = async () => dayResponse;
});

describe("navigatorDaysFor reads MeDayResponse.state", () => {
  it.each(STATES)(
    "the selected day speaks %s when the week did not load",
    (state) => {
      const date = WEEK[2]!;
      const days = navigatorDaysFor({
        weekState: { status: "unavailable" },
        dates: WEEK,
        ...labels,
        day: meDay(date, state),
      });
      render(
        <DateNavigator
          days={days}
          selectedDate={date}
          todayDate={TODAY}
          onSelect={() => {}}
          onToday={() => {}}
        />,
      );
      expect(
        screen.getByRole("button", {
          name: `${formatCivilDate(date)}, ${SPOKEN[state]}`,
        }),
      ).toBeTruthy();
    },
  );

  it("the day's own state wins over the week's for that date", () => {
    const date = WEEK[1]!;
    const days = navigatorDaysFor({
      weekState: {
        status: "loaded",
        week: {
          start: WEEK[0]!,
          workouts: { assigned: 1, completed: 0 },
          meals: { assigned: 0, logged: 0 },
          days: [
            {
              date,
              state: "missed",
              workoutLabel: "Upper body A",
              mealsLogged: 0,
              mealsAssigned: 0,
              mealSlots: [],
            },
          ],
          todayNutrition: {
            date: TODAY,
            logged: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
            assigned: null,
          },
        },
      },
      dates: WEEK,
      ...labels,
      day: meDay(date, "done"),
    });
    expect(days[1]?.state).toBe("done");
  });

  it("applies only to the date the response names", () => {
    const days = navigatorDaysFor({
      weekState: { status: "unavailable" },
      dates: WEEK,
      ...labels,
      day: meDay(WEEK[4]!, "done"),
    });
    expect(days.map((d) => d.state)).toEqual([
      "unknown",
      "unknown",
      "unknown",
      "unknown",
      "done",
      "unknown",
      "unknown",
    ]);
  });
});

describe("the strip hosts pass the day through", () => {
  it.each(["done", "partial", "missed", "rest"] as const)(
    "TraineeDateNavigator says the selected day %s from its day prop",
    (state) => {
      const date = WEEK[3]!;
      const view = render(
        <TraineeDateNavigator
          selectedDate={date}
          onSelectDate={() => {}}
          showPreviewBanner={false}
          weekState={{ status: "unavailable" }}
          day={meDay(date, state)}
        />,
      );
      expect(screen.getByRole("button", { name: spoken(date, state) })).toBeTruthy();
      expect(screen.getAllByRole("button", { name: /State not known$/ })).toHaveLength(6);
      view.unmount();
    },
  );

  it.each(["done", "partial", "missed", "rest"] as const)(
    "TodayTab shows today's %s from GET /me/day when the week fails",
    async (state) => {
      dayResponse = meDay(TODAY, state);
      weekResponse = null;
      const view = render(
        <TodayTab
          relationship={coachingRelationshipSchema.parse({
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
          })}
          planState={effectivePlanStateFor(
            effectivePlanResponseSchema.parse({ plan: null, version: null }),
          )}
          planCacheError={null}
          selectedDate={TODAY}
          onSelectDate={() => undefined}
          onStartWorkout={() => undefined}
          onOpenDiet={() => undefined}
          onOpenCheckin={() => undefined}
          onRefreshPlan={() => undefined}
          onOpenOverlay={() => undefined}
        />,
      );
      expect(await screen.findByRole("button", { name: spoken(TODAY, state) })).toBeTruthy();
      view.unmount();
    },
  );
});

/**
 * Diet reads the same `/me/day` state as Today (#249 review) through the
 * shared strip (Z12-40), and keeps a day's `/me/day` answer on the strip
 * after the trainee moves to another day whose load is pending.
 */
describe("DietTab passes the day through", () => {
  it("marks a day /me/day called future, with the week unavailable", async () => {
    const nextWeek = weekDatesFrom(addDays(startOfWeekMonday(TODAY), 7));
    const answered = nextWeek[2]!;
    const pending = nextWeek[1]!;
    // The answered day's `/me/day` settles only when the test says so, after
    // the week has already failed: the strip must then update from the day
    // alone, not ride on a later week update.
    let answer: () => void = () => undefined;
    const answeredDay = new Promise<MeDayResponse>((resolve) => {
      answer = () => resolve(meDay(answered, "future"));
    });
    dayFetch = (date) =>
      date === answered ? answeredDay : new Promise<never>(() => undefined);
    weekResponse = null;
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
    const view = render(
      <DietTab
        relationship={relationship}
        selectedDate={answered}
        onSelectDate={() => undefined}
        onOpenOverlay={() => undefined}
      />,
    );
    // The week has failed first.
    await waitFor(() => {
      expect(screen.queryByText("Couldn't load your week. Pull down to try again")).toBeTruthy();
    });
    // Then the answered day's `/me/day` settles while it is selected.
    answer();
    await new Promise((resolve) => setTimeout(resolve, 20));

    view.rerender(
      <DietTab
        relationship={relationship}
        selectedDate={pending}
        onSelectDate={() => undefined}
        onOpenOverlay={() => undefined}
      />,
    );

    // Unselected, no week: a day nothing answered for says so, while the day
    // `/me/day` called future keeps that state.
    expect(await screen.findByRole("button", { name: spoken(answered, "future") })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: `${formatCivilDate(nextWeek[4]!)}, State not known` }),
    ).toBeTruthy();
    view.unmount();
  });
});

// Each test starts with no cached day views (Z12-40's per-day cache).
beforeEach(() => {
  clearDayViews();
});
