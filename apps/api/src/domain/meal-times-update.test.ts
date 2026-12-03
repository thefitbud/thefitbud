import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { planContentSchema } from "@fitbud/contracts";
import { createMemoryDb } from "../test-support/memory-db.js";
import { insertMealAssignments } from "./assignment-schedule.js";
import { recomputeMealAssignmentTimes } from "./meal-times-update.js";
import {
  coachingConfigurations,
  coachingRelationships,
  mealAssignments,
  mealTimeOverrides,
  nutritionExpectations,
  plans,
  planVersions,
  users,
} from "../db/schema.js";
import { createId, nowIso } from "../lib/crypto.js";

const LOCAL_DATE = "2099-01-10";
const ZONE = "Asia/Kolkata";

function content(localTime: string | null) {
  return planContentSchema.parse({
    workoutDays: [],
    mealPrescriptions: [
      {
        id: "22222222-2222-4222-8222-222222222221",
        order: 1,
        name: "Lunch",
        mealType: "lunch",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        localTime,
        scheduleHint: null,
        instructions: null,
        photoRequired: false,
        items: [],
      },
    ],
  });
}

async function setup(localTime: string | null) {
  const handle = await createMemoryDb();
  const db = handle.db;
  const now = nowIso();
  const trainerId = createId();
  const traineeId = createId();
  const relId = createId();
  await db.insert(users).values(
    [trainerId, traineeId].map((id, index) => ({
      id,
      firebaseUid: `mt-${index}`,
      accountState: "active" as const,
      timezone: ZONE,
      createdAt: now,
      updatedAt: now,
    })),
  );
  await db.insert(coachingRelationships).values({
    id: relId,
    trainerUserId: trainerId,
    traineeUserId: traineeId,
    status: "active",
    startedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  const configId = createId();
  await db.insert(coachingConfigurations).values({
    id: configId,
    coachingRelationshipId: relId,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(nutritionExpectations).values({
    id: createId(),
    coachingConfigurationId: configId,
    mealsPerDay: 1,
    confirmationWindowHours: 6,
    photoRequirement: "none",
    createdAt: now,
    updatedAt: now,
  });
  const planId = createId();
  const versionId = createId();
  const planContent = content(localTime);
  await db.insert(plans).values({
    id: planId,
    coachingRelationshipId: relId,
    title: "Meals",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(planVersions).values({
    id: versionId,
    planId,
    versionNumber: 1,
    status: "effective",
    recordVersion: 1,
    contentJson: JSON.stringify(planContent),
    creationSource: "blank",
    publishedAt: now,
    effectiveFrom: now,
    createdAt: now,
    updatedAt: now,
  });
  await insertMealAssignments(db, {
    relationshipId: relId,
    planId,
    planVersionId: versionId,
    content: planContent,
    timeZone: ZONE,
    confirmationWindowHours: 6,
    photoRequirement: "none",
    dates: [LOCAL_DATE],
    now,
  });
  return { handle, db, relId, now };
}

describe("meal window follows the planned time (D-MFX2-3)", () => {
  it("ends 6 h after a 13:30 meal, not 6 h after midnight", async () => {
    const { handle, db } = await setup("13:30");
    const [row] = await db.select().from(mealAssignments);
    // 2099-01-10 00:00 IST = 2099-01-09T18:30Z
    expect(row!.windowStartsAt).toBe("2099-01-09T18:30:00.000Z");
    // 13:30 IST + 6 h = 19:30 IST = 14:00Z
    expect(row!.windowEndsAt).toBe("2099-01-10T14:00:00.000Z");
    handle.close();
  });

  it("keeps midnight + N hours when the meal has no localTime", async () => {
    const { handle, db } = await setup(null);
    const [row] = await db.select().from(mealAssignments);
    expect(row!.windowStartsAt).toBe("2099-01-09T18:30:00.000Z");
    expect(row!.windowEndsAt).toBe("2099-01-10T00:30:00.000Z");
    handle.close();
  });

  it("moves windowEndsAt and the prescription time on a 13:30 to 14:30 override", async () => {
    const { handle, db, relId, now } = await setup("13:30");
    await db.insert(mealTimeOverrides).values({
      relationshipId: relId,
      slotKey: "lunch",
      dayPattern: "all",
      time: "14:30",
      updatedAt: now,
    });
    const updated = await recomputeMealAssignmentTimes(db, {
      relationshipId: relId,
      now,
    });
    expect(updated).toBe(1);
    const [row] = await db
      .select()
      .from(mealAssignments)
      .where(eq(mealAssignments.localDate, LOCAL_DATE));
    expect(JSON.parse(row!.mealPrescriptionJson).localTime).toBe("14:30");
    expect(row!.windowStartsAt).toBe("2099-01-09T18:30:00.000Z");
    expect(row!.windowEndsAt).toBe("2099-01-10T15:00:00.000Z");
    handle.close();
  });

  it("repairs a row whose time already matches but still has the midnight end", async () => {
    const { handle, db, relId, now } = await setup("13:30");
    await db
      .update(mealAssignments)
      .set({ windowEndsAt: "2099-01-10T00:30:00.000Z" });
    await db.insert(mealTimeOverrides).values({
      relationshipId: relId,
      slotKey: "lunch",
      dayPattern: "all",
      time: "13:30",
      updatedAt: now,
    });
    expect(
      await recomputeMealAssignmentTimes(db, { relationshipId: relId, now }),
    ).toBe(1);
    const [row] = await db.select().from(mealAssignments);
    expect(row!.windowEndsAt).toBe("2099-01-10T14:00:00.000Z");
    handle.close();
  });
});
