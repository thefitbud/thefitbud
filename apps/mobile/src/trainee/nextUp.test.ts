import { describe, expect, it } from "vitest";
import type { Checkin, MealAssignment, WorkoutAssignment } from "@fitbud/contracts";
import { mealDueStatusLabel, nextUp, nextUpEyebrow } from "./nextUp";

function meal(
  partial: Partial<MealAssignment> & Pick<MealAssignment, "id" | "status">,
): MealAssignment {
  const { id, status, mealName, windowStartsAt, windowEndsAt, ...rest } = partial;
  return {
    id,
    coachingRelationshipId: "00000000-0000-4000-8000-000000000001",
    planId: "00000000-0000-4000-8000-000000000002",
    planVersionId: "00000000-0000-4000-8000-000000000003",
    mealPrescriptionId: "00000000-0000-4000-8000-000000000004",
    mealName: mealName ?? "Breakfast",
    localDate: "2026-10-18",
    windowStartsAt: windowStartsAt ?? "2026-10-18T02:30:00.000Z",
    windowEndsAt: windowEndsAt ?? "2026-10-18T03:30:00.000Z",
    photoRequired: false,
    status,
    scheduleStatus: "scheduled",
    prescription: {
      id: "00000000-0000-4000-8000-000000000005",
      mealSlotKey: "breakfast",
      items: [],
      instructions: null,
      scheduleHint: null,
    },
    compliance: null,
    createdAt: "2026-10-18T00:00:00.000Z",
    updatedAt: "2026-10-18T00:00:00.000Z",
    ...rest,
  } as MealAssignment;
}

function workout(
  status: WorkoutAssignment["status"],
): WorkoutAssignment {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    status,
    workoutDayName: "Lower body B",
    localDate: "2026-10-18",
    windowStartsAt: "2026-10-18T13:00:00.000Z",
    windowEndsAt: "2026-10-18T15:00:00.000Z",
    workoutDay: { exercises: [] },
  } as unknown as WorkoutAssignment;
}

function checkin(status: Checkin["status"]): Checkin {
  return {
    id: "00000000-0000-4000-8000-000000000020",
    status,
    localDate: "2026-10-18",
  } as Checkin;
}

describe("nextUp", () => {
  it("prefers overdue meal", () => {
    const hero = nextUp({
      meals: [meal({ id: "m1", status: "overdue" })],
      workout: workout("assigned"),
      checkin: checkin("due"),
      now: new Date("2026-10-18T04:00:00.000Z"),
    });
    expect(hero?.kind).toBe("meal");
    if (hero?.kind === "meal") expect(hero.reason).toBe("overdue");
  });

  it("at night prefers the most recently overdue meal over morning breakfast", () => {
    const hero = nextUp({
      meals: [
        meal({
          id: "breakfast",
          status: "overdue",
          mealName: "Breakfast",
          windowStartsAt: "2026-10-18T02:30:00.000Z",
          windowEndsAt: "2026-10-18T03:30:00.000Z",
        }),
        meal({
          id: "dinner",
          status: "overdue",
          mealName: "Dinner",
          windowStartsAt: "2026-10-18T14:30:00.000Z",
          windowEndsAt: "2026-10-18T15:30:00.000Z",
        }),
      ],
      workout: null,
      checkin: null,
      now: new Date("2026-10-18T17:20:00.000Z"), // ~10:50 pm IST
    });
    expect(hero?.kind).toBe("meal");
    if (hero?.kind === "meal") expect(hero.meal.id).toBe("dinner");
  });

  it("prefers meal in ±60 min window over workout", () => {
    const now = new Date("2026-10-18T02:40:00.000Z");
    const hero = nextUp({
      meals: [
        meal({
          id: "m1",
          status: "pending",
          windowStartsAt: "2026-10-18T02:30:00.000Z",
          windowEndsAt: "2026-10-18T03:30:00.000Z",
        }),
      ],
      workout: workout("assigned"),
      checkin: null,
      now,
    });
    expect(hero?.kind).toBe("meal");
  });

  it("falls back to unfinished workout", () => {
    const hero = nextUp({
      meals: [meal({ id: "m1", status: "confirmed" })],
      workout: workout("assigned"),
      checkin: checkin("due"),
      now: new Date("2026-10-18T10:00:00.000Z"),
    });
    expect(hero?.kind).toBe("workout");
  });

  it("treats a completed execution as done while the assignment status lags", () => {
    const lagging = {
      ...workout("assigned"),
      execution: { status: "completed" },
    } as unknown as WorkoutAssignment;
    const now = new Date("2026-10-18T10:00:00.000Z");
    expect(
      nextUp({
        meals: [meal({ id: "m1", status: "confirmed" })],
        workout: lagging,
        checkin: null,
        now,
      }),
    ).toBeNull();
    // A due check-in may still show beside the Done card.
    expect(
      nextUp({
        meals: [meal({ id: "m1", status: "confirmed" })],
        workout: lagging,
        checkin: checkin("due"),
        now,
      })?.kind,
    ).toBe("checkin");
  });

  it("falls back to due check-in", () => {
    const hero = nextUp({
      meals: [meal({ id: "m1", status: "confirmed" })],
      workout: workout("completed"),
      checkin: checkin("due"),
      now: new Date("2026-10-18T10:00:00.000Z"),
    });
    expect(hero?.kind).toBe("checkin");
  });

  it("eyebrow shows minutes until meal", () => {
    const hero = nextUp({
      meals: [
        meal({
          id: "m1",
          status: "pending",
          windowStartsAt: "2026-10-18T03:00:00.000Z",
          windowEndsAt: "2026-10-18T04:00:00.000Z",
        }),
      ],
      workout: null,
      checkin: null,
      now: new Date("2026-10-18T02:30:00.000Z"),
    });
    expect(hero).not.toBeNull();
    if (hero) {
      expect(nextUpEyebrow(hero, new Date("2026-10-18T02:30:00.000Z"))).toMatch(
        /in 30 min/,
      );
    }
  });
});

// D-MFX2-2: due / overdue follow the planned time, not local midnight.
describe("planned time (Asia/Kolkata)", () => {
  const TZ = "Asia/Kolkata";
  // Window opens at local midnight, the stale server end is 6 h after it.
  const midnight = "2026-10-17T18:30:00.000Z";
  const staleEnd = "2026-10-18T00:30:00.000Z";
  function planned(id: string, name: string, localTime: string, windowEndsAt: string) {
    const base = meal({
      id,
      status: "overdue", // the old midnight-based status
      mealName: name,
      windowStartsAt: midnight,
      windowEndsAt,
    });
    return { ...base, prescription: { ...base.prescription, localTime } } as MealAssignment;
  }
  const at10 = new Date("2026-10-18T04:30:00.000Z"); // 10:00 am IST

  it("lunch 13:30 is a countdown at 10:00 even when status and end are stale", () => {
    const lunch = planned("lunch", "Lunch", "13:30", staleEnd);
    expect(mealDueStatusLabel(lunch, TZ, at10)).toBe("in 3 h 30 min");
  });

  it("breakfast 08:00 with a 6 h window is due now at 10:00, Overdue at 14:30", () => {
    const breakfast = planned("b", "Breakfast", "08:00", "2026-10-18T08:30:00.000Z");
    expect(mealDueStatusLabel(breakfast, TZ, at10)).toBe("due now");
    expect(
      mealDueStatusLabel(breakfast, TZ, new Date("2026-10-18T09:00:00.000Z")),
    ).toBe("Overdue");
  });

  it("nextUp does not call a future lunch overdue and picks the planned order", () => {
    const hero = nextUp({
      meals: [
        planned("lunch", "Lunch", "13:30", "2026-10-18T14:00:00.000Z"),
        planned("dinner", "Dinner", "20:30", "2026-10-18T20:30:00.000Z"),
      ],
      workout: null,
      checkin: null,
      now: at10,
      timeZone: TZ,
    });
    expect(hero?.kind).toBe("meal");
    if (hero?.kind === "meal") {
      expect(hero.meal.id).toBe("lunch");
      expect(hero.reason).toBe("window");
      expect(nextUpEyebrow(hero, at10, TZ)).toBe("Next up · in 3 h 30 min");
    }
  });
});
