import { and, eq, like } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MCP_CAPABILITIES_FULL_COACHING, type PlanTemplate, type PlanVersion } from "@fitbud/contracts";
import { setTestDbOverride, type Db } from "../../db/client.js";
import {
  checkinReviews,
  checkins,
  clientInvitations,
  coachAsks,
  coachingConfigurations,
  coachingRelationships,
  exceptions,
  exerciseLibraryItems,
  foodLibraryItems,
  notifications,
  planTemplates,
  planVersions,
  plans,
  trainerMcpAudit,
  trainerNotes,
  userIdentities,
  workoutAssignments,
} from "../../db/schema.js";
import { api, connectDemoTrainer, mcpTestEnv, mintToken } from "../../test-support/mcp.js";
import { mcpCall, mcpTool } from "../../test-support/mcp-client.js";
import type { MemoryDbHandle } from "../../test-support/memory-db.js";
import { createDemoSeededDb } from "../../test-support/seeded-db.js";
import { CLIENT_ENDED, CONFIRM_REQUIRED, GRANT_DENIED } from "../tool.js";

const NOW = "2026-12-26T06:30:00.000Z";
const NOBODY = "00000000-0000-4000-8000-000000000000";
const EVERYTHING = { ...MCP_CAPABILITIES_FULL_COACHING, client_messaging: "write" } as const;
const env = mcpTestEnv({ FLAG_TRAINER_MCP_WRITES: "1" });

let handle: MemoryDbHandle;
let db: Db;
let rahul: Awaited<ReturnType<typeof connectDemoTrainer>>;
let priya: Awaited<ReturnType<typeof connectDemoTrainer>>;
let noMessaging: string;

type Draft = { planId: string; versionId: string; recordVersion: number; title: string; days?: string[]; mealCount: number };
type DraftReply = { draft: Draft; result: string };
type Items = { items: Array<{ id: string; name: string; result: string }> };

async function relationshipOf(persona: string): Promise<string> {
  const [row] = await db
    .select({ id: coachingRelationships.id })
    .from(coachingRelationships)
    .innerJoin(userIdentities, eq(userIdentities.userId, coachingRelationships.traineeUserId))
    .where(eq(userIdentities.emailNorm, `${persona}@demo.fitbud.test`));
  return row!.id;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  handle = await createDemoSeededDb(NOW);
  db = handle.db;
  setTestDbOverride(db);
  rahul = await connectDemoTrainer(env, "rahul.coach@demo.fitbud.test", "read_write", EVERYTHING);
  priya = await connectDemoTrainer(env, "priya.coach@demo.fitbud.test", "read_write", EVERYTHING);
  noMessaging = (await mintToken(env, rahul.headers, "read_write", "Full coaching", MCP_CAPABILITIES_FULL_COACHING)).token;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  setTestDbOverride(null);
  handle.close();
  vi.useRealTimers();
});

function tool<T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown>,
  token = rahul.token,
  useEnv = env,
) {
  vi.setSystemTime(Date.now() + 2_000);
  return mcpTool<T>(useEnv, token, name, args);
}

async function ok<T = Record<string, unknown>>(name: string, args: Record<string, unknown>, token?: string): Promise<T> {
  const reply = await tool<T>(name, args, token);
  expect(reply.isError, `${name}: ${reply.text}`).toBe(false);
  return reply.data;
}

const versionRow = async (id: string) => (await db.select().from(planVersions).where(eq(planVersions.id, id)))[0]!;
const plansOf = (relationshipId: string) => db.select().from(plans).where(eq(plans.coachingRelationshipId, relationshipId));
const inboxOf = async (relationshipId: string) =>
  (await db.select().from(notifications).where(eq(notifications.coachingRelationshipId, relationshipId))).length;
const openItems = (relationshipId: string) =>
  db.select().from(exceptions).where(and(eq(exceptions.coachingRelationshipId, relationshipId), eq(exceptions.status, "active")));
const statusOf = async (exceptionId: string) =>
  (await db.select().from(exceptions).where(eq(exceptions.id, exceptionId)))[0]!.status;

async function globalExercise(): Promise<string> {
  const found = await ok<{ exercises: Array<{ id: string; ownership: string }> }>("search_library", { kind: "exercise", limit: 10 });
  return found.exercises.find((item) => item.ownership === "global")!.id;
}

async function foodWithServing() {
  const found = await ok<{ foods: Array<{ id: string; name: string; servings: Array<{ servingId: string }> }> }>(
    "search_library",
    { kind: "food", detail: "full", limit: 20 },
  );
  return found.foods.find((item) => item.servings.length > 0)!;
}

describe("exercise to template to client draft", () => {
  it("takes three calls and never publishes", async () => {
    const relationshipId = await relationshipOf("rohan.slipping");
    const live = await ok<{ current: { versionId: string } }>("get_client_plan", { relationshipId });
    const added = await ok<Items>("upsert_library_items", {
      items: [{ kind: "exercise", name: "Tempo goblet squat", primaryMuscles: ["quads"], equipment: ["dumbbell"] }],
    });
    const template = await ok<{ template: { id: string; title: string; type: string } }>("save_template", {
      mode: "create",
      title: "Knee-friendly lower",
      ops: [{ op: "add_day", name: "Lower A", weekday: 1, exercises: [{ libraryItemId: added.items[0]!.id, sets: 3, reps: 10, load: "16 kg" }] }],
    });
    expect(template.template).toMatchObject({ title: "Knee-friendly lower", type: "workout" });
    const drafted = await ok<DraftReply>("draft_client_plan", { relationshipId, templateId: template.template.id });

    expect(drafted.draft).toMatchObject({ status: "draft", days: ["Lower A"] });
    expect(drafted.result).toMatch(/not published/);
    const content = JSON.parse((await versionRow(drafted.draft.versionId)).contentJson) as PlanVersion["content"];
    expect(content.workoutDays[0]!.exercises[0]).toMatchObject({
      name: "Tempo goblet squat",
      sourceExerciseLibraryItemId: added.items[0]!.id,
      setTargets: [
        { reps: 10, loadLabel: "16 kg", rpe: null, restSeconds: null },
        { reps: 10 },
        { reps: 10 },
      ],
    });
    const after = await ok<{ current: { versionId: string }; drafts: Draft[] }>("get_client_plan", { relationshipId });
    expect(after.current.versionId).toBe(live.current.versionId);
    expect(after.drafts.map((draft) => draft.versionId)).toEqual([drafted.draft.versionId]);

    // A retry of the same call finds the same draft.
    const again = await ok<DraftReply>("draft_client_plan", { relationshipId, templateId: template.template.id });
    expect(again.draft.versionId).toBe(drafted.draft.versionId);
    expect(again.result).toMatch(/already made today/);
  });
});

describe("upsert_library_items", () => {
  it("keeps what the trainer did not mention, and refuses global and other trainers' rows before any write", async () => {
    const [created] = (
      await ok<Items>("upsert_library_items", {
        items: [{ kind: "exercise", name: "Box step-up", primaryMuscles: ["glutes"], equipment: ["box"], instructions: "Drive through the heel." }],
      })
    ).items;
    await ok("upsert_library_items", { items: [{ kind: "exercise", id: created!.id, name: "Low box step-up" }] });
    const [row] = await db.select().from(exerciseLibraryItems).where(eq(exerciseLibraryItems.id, created!.id));
    expect(row).toMatchObject({ name: "Low box step-up", instructions: "Drive through the heel." });
    expect(row!.primaryMusclesJson).toContain("glutes");

    const refused = await tool("upsert_library_items", {
      items: [
        { kind: "exercise", name: "Must not be saved" },
        { kind: "exercise", id: await globalExercise(), name: "Renamed global" },
      ],
    });
    expect(refused.text).toBe("Nothing was changed. Global exercises cannot be edited.");
    expect(await db.select().from(exerciseLibraryItems).where(eq(exerciseLibraryItems.name, "Must not be saved"))).toHaveLength(0);
    const foreign = await tool("upsert_library_items", { items: [{ kind: "exercise", id: created!.id, name: "Taken" }] }, priya.token);
    expect(foreign.text).toBe("Nothing was changed. Exercise not found.");
  });

  it("adds and edits a food with its nutrients intact", async () => {
    const base = { kind: "food", classification: "prepared_food", basis: "per_100_g", servings: [{ label: "1 bowl", unit: "bowl", conversion: 180 }] };
    const [food] = (await ok<Items>("upsert_library_items", { items: [{ ...base, name: "Moong chilla mix", energyKcal: 150, proteinGrams: 9.5 }] })).items;
    await ok("upsert_library_items", { items: [{ ...base, id: food!.id, name: "Moong chilla mix", energyKcal: 160 }] });
    const [row] = await db.select().from(foodLibraryItems).where(eq(foodLibraryItems.id, food!.id));
    const perUnit = row!.energyKcalScaled! / 160;
    expect(row!.proteinScaled).toBe(9.5 * perUnit);

    // Only what changed is needed; the servings and basis stay as they were.
    await ok("upsert_library_items", { items: [{ kind: "food", id: food!.id, name: "Moong chilla mix", energyKcal: 170 }] });
    const [edited] = await db.select().from(foodLibraryItems).where(eq(foodLibraryItems.id, food!.id));
    expect(edited).toMatchObject({ classification: "prepared_food", proteinScaled: 9.5 * perUnit, energyKcalScaled: 170 * perUnit });
    const full = await ok<{ foods: Array<Record<string, unknown>> }>("search_library", { kind: "food", query: "Moong chilla mix", detail: "full" });
    expect(full.foods.find((row) => row.id === food!.id)).toMatchObject({
      basis: "per_100_g",
      energyKcal: 170,
      proteinGrams: 9.5,
      servings: [{ label: "1 bowl", unit: "bowl", conversion: 180 }],
    });

    const count = async () => (await db.select().from(foodLibraryItems)).length;
    const before = await count();
    const vague = await tool("upsert_library_items", { items: [{ ...base, name: "Fine food" }, { kind: "food", name: "Vague food" }] });
    expect(vague.text).toMatch(/Nothing was changed\. Vague food needs classification, basis and servings/);
    expect(await count()).toBe(before);
  });
});

describe("save_template", () => {
  it("forks a global template, edits the copy, and never edits the global one", async () => {
    const [global] = await db.select().from(planTemplates).where(and(eq(planTemplates.ownership, "global"), like(planTemplates.title, "Beginner full body%")));
    const inPlace = await tool("save_template", { mode: "edit", templateId: global!.id, expectedRecordVersion: global!.recordVersion, ops: [{ op: "rename", title: "Mine" }] });
    expect(inPlace.text).toMatch(/Global templates cannot be edited/);

    const args = { mode: "fork", templateId: global!.id, title: "Beginner, my way" };
    const fork = await ok<{ template: { id: string; recordVersion: number } }>("save_template", args);
    expect((await ok<typeof fork>("save_template", args)).template.id).toBe(fork.template.id);

    const full = await ok<{ template: { workoutDays: Array<{ id: string; name: string; exercises: Array<{ id: string }> }> } }>("get_templates", { templateId: fork.template.id, detail: "full" });
    const day = full.template.workoutDays[0]!;
    const edit = {
      mode: "edit",
      templateId: fork.template.id,
      expectedRecordVersion: fork.template.recordVersion,
      ops: [
        { op: "rename_day", dayId: day.id, name: "Opening day" },
        { op: "remove_exercise", dayName: "Opening day", exerciseId: day.exercises[0]!.id },
        { op: "add_exercise", dayName: "opening day", libraryItemId: await globalExercise(), sets: 2 },
      ],
    };
    const edited = await ok<{ template: { recordVersion: number } }>("save_template", edit);
    expect(edited.template.recordVersion).toBe(fork.template.recordVersion + 1);
    // The same edit again is a retry, not a conflict; a different one from the old version is.
    expect((await ok<{ result: string }>("save_template", edit)).result).toMatch(/already saved today/);
    const stale = await tool("save_template", { ...edit, ops: [{ op: "rename", title: "Late" }] });
    expect(stale.isError).toBe(true);
    const stored = await api<PlanTemplate>(env, "GET", `/templates/${fork.template.id}`, { headers: rahul.headers });
    expect(stored.data).toMatchObject({ title: "Beginner, my way" });
    expect(stored.data.content.workoutDays[0]).toMatchObject({ name: "Opening day" });
    expect(stored.data.content.workoutDays[0]!.exercises).toHaveLength(day.exercises.length);
  });

  it("copies a client plan version, and refuses empty content and other trainers' items", async () => {
    const relationshipId = await relationshipOf("aarav.ontrack");
    const { current } = await ok<{ current: Draft }>("get_client_plan", { relationshipId });
    const copy = await ok<{ template: { type: string } }>("save_template", { mode: "from_plan_version", planId: current.planId, versionId: current.versionId, title: "From Aarav", templateType: "combined" });
    expect(copy.template.type).toBe("combined");
    expect((await tool("save_template", { mode: "create", title: "Empty" })).text).toMatch(/at least one day or meal/);
    const stolen = await tool("save_template", { mode: "from_plan_version", planId: current.planId, versionId: current.versionId, title: "Taken", templateType: "combined" }, priya.token);
    expect(stolen.isError).toBe(true);
    const missing = await tool("save_template", { mode: "create", title: "Bad item", ops: [{ op: "add_day", name: "A", exercises: [{ libraryItemId: NOBODY, sets: 3 }] }] });
    expect(missing.text).toMatch(/not in the library/);
  });
});

describe("plan drafts", () => {
  it("starts a blank draft only for a client without a plan", async () => {
    const relationshipId = await relationshipOf("harpreet.ready");
    const food = await foodWithServing();
    const ops = [
      { op: "add_day", name: "Full body", weekday: 2, exercises: [{ libraryItemId: await globalExercise(), sets: 3, reps: 12 }] },
      { op: "add_meal", name: "Breakfast", mealType: "breakfast", weekdays: [1, 2, 3], localTime: "08:30", foods: [{ libraryItemId: food.id, quantity: 1.5 }] },
    ];
    expect((await tool("draft_client_plan", { relationshipId })).text).toMatch(/at least one day or meal/);
    expect(await plansOf(relationshipId)).toHaveLength(0);

    const drafted = await ok<DraftReply>("draft_client_plan", { relationshipId, title: "Harpreet start", ops });
    expect(drafted.draft).toMatchObject({ title: "Harpreet start", status: "draft", days: ["Full body"], mealCount: 1 });
    expect((await ok<DraftReply>("draft_client_plan", { relationshipId, title: "Harpreet start", ops })).draft.versionId).toBe(drafted.draft.versionId);
    expect(await plansOf(relationshipId)).toHaveLength(1);
    const full = await ok<{ drafts: Array<{ meals: unknown[] }> }>("get_client_plan", { relationshipId, detail: "full" });
    expect(full.drafts[0]!.meals[0]).toMatchObject({ name: "Breakfast", weekdays: [1, 2, 3], foods: [{ name: food.name, quantity: 1.5 }] });

    const second = await tool("draft_client_plan", { relationshipId, ops: [ops[0]] });
    expect(second.text).toMatch(/already has a plan/);
    expect(await plansOf(relationshipId)).toHaveLength(1);
  });

  it("drafts from the live plan, leaves the live plan alone, and refuses bad targets whole", async () => {
    const relationshipId = await relationshipOf("aarav.ontrack");
    const { current } = await ok<{ current: Draft }>("get_client_plan", { relationshipId });
    const liveBefore = (await versionRow(current.versionId)).contentJson;
    const versions = async () => (await db.select().from(planVersions).where(eq(planVersions.planId, current.planId))).length;
    const before = await versions();
    const edit = (ops: unknown[], extra = {}) =>
      ({ relationshipId, expectedRecordVersion: current.recordVersion, ops, ...extra });

    const missingDay = await tool("edit_plan_draft", edit([{ op: "set_instructions", dayName: "No such day", instructions: "x" }]));
    expect(missingDay.text).toBe("Nothing was changed. That day was not found.");
    const staleLive = await tool("edit_plan_draft", edit([{ op: "add_day", name: "Extra" }], { expectedRecordVersion: current.recordVersion + 7 }));
    expect(staleLive.text).toMatch(/Someone else updated this plan/);
    const tooMany = await tool("edit_plan_draft", edit(Array.from({ length: 15 }, (_, index) => ({ op: "add_day", name: `Day ${index}` }))));
    expect(tooMany.text).toMatch(/Nothing was changed\. The result is more than a plan can hold/);
    expect(await versions()).toBe(before);

    const args = edit([{ op: "set_instructions", dayName: current.days![0], instructions: "Slow lowering." }]);
    const drafted = await ok<DraftReply>("edit_plan_draft", args);
    expect(drafted.draft.versionId).not.toBe(current.versionId);
    expect(drafted.draft.title).toBe(current.title);
    expect((await ok<DraftReply>("edit_plan_draft", args)).draft.versionId).toBe(drafted.draft.versionId);
    expect(await versions()).toBe(before + 1);
    expect((await versionRow(current.versionId)).contentJson).toBe(liveBefore);
    expect((await versionRow(drafted.draft.versionId)).contentJson).toContain("Slow lowering.");

    // The next edit goes to that draft, from its own version.
    const next = await ok<DraftReply>("edit_plan_draft", { relationshipId, expectedRecordVersion: drafted.draft.recordVersion, ops: [{ op: "add_day", name: "Mobility" }] });
    expect(next.draft).toMatchObject({ versionId: drafted.draft.versionId, recordVersion: drafted.draft.recordVersion + 1 });
    const stale = await tool("edit_plan_draft", { relationshipId, expectedRecordVersion: drafted.draft.recordVersion, ops: [{ op: "add_day", name: "Late" }] });
    expect(stale.text).toMatch(/Someone else updated this plan/);
    const published = await tool("edit_plan_draft", { planId: current.planId, versionId: current.versionId, expectedRecordVersion: current.recordVersion, ops: [{ op: "add_day", name: "Late" }] });
    expect(published.text).toMatch(/published and cannot be edited/);
  });

  it("says so when the template was copied but the edits were not applied", async () => {
    const relationshipId = await relationshipOf("meera.ack");
    const [template] = await db.select().from(planTemplates).where(and(eq(planTemplates.trainerUserId, rahul.userId), like(planTemplates.title, "W01%")));
    const reply = await ok<DraftReply>("draft_client_plan", { relationshipId, templateId: template!.id, ops: [{ op: "rename_day", dayName: "No such day", name: "X" }] });
    expect(reply.result).toMatch(/Your edits were not applied: That day was not found\./);
    expect((await versionRow(reply.draft.versionId)).status).toBe("draft");
  });

  it("says a draft exists when the live plan was copied but the save failed", async () => {
    const relationshipId = await relationshipOf("rajesh.senior");
    const { current } = await ok<{ current: Draft }>("get_client_plan", { relationshipId });
    vi.spyOn(console, "error").mockImplementation(() => {});
    handle.sqlite.exec("CREATE TRIGGER no_edit BEFORE UPDATE OF content_json ON plan_versions BEGIN SELECT RAISE(ABORT, 'forced'); END");
    try {
      const reply = await tool<DraftReply>("edit_plan_draft", {
        relationshipId,
        expectedRecordVersion: current.recordVersion,
        ops: [{ op: "add_day", name: "Extra" }],
      });
      expect(reply.isError, reply.text).toBe(false);
      expect(reply.data.result).toMatch(/A draft of the current plan was made\. Your edits were not applied/);
      expect((await versionRow(reply.data.draft.versionId)).status).toBe("draft");
    } finally {
      handle.sqlite.exec("DROP TRIGGER no_edit");
      vi.restoreAllMocks();
    }
  });
});

describe("publish_client_plan", () => {
  async function draftFor(persona: string, name: string) {
    const relationshipId = await relationshipOf(persona);
    const { current } = await ok<{ current: Draft }>("get_client_plan", { relationshipId });
    const { draft } = await ok<DraftReply>("edit_plan_draft", { relationshipId, expectedRecordVersion: current.recordVersion, ops: [{ op: "rename_day", dayName: current.days![0], name }] });
    return { relationshipId, live: current, draft, target: { planId: draft.planId, versionId: draft.versionId, expectedRecordVersion: draft.recordVersion } };
  }
  type Published = { status?: string; versionNumber?: number; effectiveFrom?: string; differences?: string[]; workoutsCreated?: number; result: string };

  it("publishes now, once, only when confirmed and up to date", async () => {
    const { live, draft, target } = await draftFor("ishita.pushoff", "Renamed day");
    expect((await tool("publish_client_plan", target)).text).toBe(CONFIRM_REQUIRED);
    const stale = await tool("publish_client_plan", { ...target, expectedRecordVersion: target.expectedRecordVersion + 1, confirm: true });
    expect(stale.text).toMatch(/Someone else updated this draft/);
    expect((await tool("publish_client_plan", { ...target, confirm: true }, priya.token)).text).toBe("Plan not found.");
    expect((await versionRow(draft.versionId)).status).toBe("draft");

    const args = { ...target, acknowledgeConsistency: true, confirm: true };
    const done = await ok<Published>("publish_client_plan", args);
    expect(done).toMatchObject({ result: "Published.", effectiveFrom: "Sat 2026-12-26" });
    expect((await versionRow(draft.versionId)).status).toBe("effective");
    expect((await ok<Published>("publish_client_plan", args)).result).toMatch(/already published today/);
    // What the client is on now is the new version; the old one keeps its content.
    const now = await ok<{ current: Draft }>("get_client_plan", { relationshipId: await relationshipOf("ishita.pushoff") });
    expect(now.current.versionId).toBe(draft.versionId);
    expect((await versionRow(live.versionId)).contentJson).not.toContain("Renamed day");
  });

  it("schedules for a later day in the client's time zone", async () => {
    const { draft, target, live, relationshipId } = await draftFor("deepak.dubai", "From January");
    for (const bad of [{ mode: "scheduled" }, { mode: "scheduled", effectiveFrom: "2026-12-26" }, { mode: "assign", effectiveFrom: "2026-12-01" }, { effectiveFrom: "2027-01-04" }]) {
      expect((await tool("publish_client_plan", { ...target, ...bad, acknowledgeConsistency: true, confirm: true })).isError, JSON.stringify(bad)).toBe(true);
    }
    expect((await versionRow(draft.versionId)).status).toBe("draft");
    const done = await ok<Published>("publish_client_plan", { ...target, mode: "scheduled", effectiveFrom: "2027-01-04", acknowledgeConsistency: true, confirm: true });
    expect(done).toMatchObject({ result: "Scheduled.", effectiveFrom: "Mon 2027-01-04" });
    // Midnight in Dubai (UTC+4), not in India or UTC.
    expect((await versionRow(draft.versionId)).effectiveFrom).toBe("2027-01-03T20:00:00.000Z");
    expect((await ok<{ current: Draft }>("get_client_plan", { relationshipId })).current.versionId).toBe(live.versionId);
  });

  it("shows differences from the coaching setup, then assigns once they are accepted", async () => {
    const relationshipId = await relationshipOf("divya.wedding");
    const { current } = await ok<{ current: Draft }>("get_client_plan", { relationshipId });
    const exercise = await globalExercise();
    const { draft } = await ok<DraftReply>("edit_plan_draft", {
      relationshipId,
      expectedRecordVersion: current.recordVersion,
      ops: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ op: "add_day", name: `Extra ${weekday}`, weekday, exercises: [{ libraryItemId: exercise, sets: 1 }] })),
    });
    const args = { planId: draft.planId, versionId: draft.versionId, expectedRecordVersion: draft.recordVersion, mode: "assign", confirm: true };
    const blocked = await ok<Published>("publish_client_plan", args);
    expect(blocked.result).toMatch(/^Not published/);
    expect(blocked.differences!.length).toBeGreaterThan(0);
    expect((await versionRow(draft.versionId)).status).toBe("draft");

    const inbox = await inboxOf(relationshipId);
    const done = await ok<Published>("publish_client_plan", { ...args, acknowledgeConsistency: true });
    expect(done.result).toBe("Published and assigned. The client was told.");
    expect(done.workoutsCreated).toBeGreaterThan(0);
    const assigned = await db.select().from(workoutAssignments).where(eq(workoutAssignments.planVersionId, draft.versionId));
    expect(assigned.length).toBe(done.workoutsCreated);
    expect(await inboxOf(relationshipId)).toBeGreaterThan(inbox);
    await ok("publish_client_plan", { ...args, acknowledgeConsistency: true });
    expect(await db.select().from(workoutAssignments).where(eq(workoutAssignments.planVersionId, draft.versionId))).toHaveLength(assigned.length);
  });

  it("says the plan is live when only the first week could not be scheduled", async () => {
    const { draft, target } = await draftFor("siddharth.yearly", "Assign day");
    vi.spyOn(console, "error").mockImplementation(() => {});
    handle.sqlite.exec("CREATE TRIGGER no_assign BEFORE INSERT ON workout_assignments BEGIN SELECT RAISE(ABORT, 'forced'); END");
    try {
      const args = { ...target, mode: "assign", acknowledgeConsistency: true, confirm: true };
      // A repeat, for example after a lost reply, says the same.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        expect((await ok<Published>("publish_client_plan", args)).result).toMatch(/^The plan was published, but FitBud could not finish scheduling/);
      }
      expect((await versionRow(draft.versionId)).status).toBe("effective");
    } finally {
      handle.sqlite.exec("DROP TRIGGER no_assign");
      vi.restoreAllMocks();
    }
  });
});

describe("exceptions", () => {
  type Resolved = { resolvedCount: number; skippedCount: number; items: Array<{ exceptionId: string; result: string; reason?: string }> };

  it("notes many items, all or none", async () => {
    const mine = await openItems(await relationshipOf("farhan.paused"));
    const [theirs] = await openItems(await relationshipOf("lakshmi.foods"));
    const refused = await tool("acknowledge_exceptions", { exceptionIds: [mine[0]!.id, theirs!.id] });
    expect(refused.text).toBe("Client not found.");
    expect(await statusOf(mine[0]!.id)).toBe("active");
    const ids = [mine[0]!.id, mine[1]!.id, mine[0]!.id];
    const noted = await ok<{ items: Array<{ result: string }> }>("acknowledge_exceptions", { exceptionIds: ids });
    expect(noted.items.map((item) => item.result)).toEqual(["noted", "noted"]);
    expect(await statusOf(mine[1]!.id)).toBe("acknowledged");
    expect((await ok<{ items: Array<{ result: string }> }>("acknowledge_exceptions", { exceptionIds: ids })).items[0]!.result).toBe("already noted");
  });

  it("resolves several, and says which kinds it left open", async () => {
    const items = await openItems(await relationshipOf("rohan.slipping"));
    const deviation = items.find((item) => item.type === "meal_deviation")!;
    const others = items.filter((item) => item.type !== "meal_deviation");
    const exceptionIds = items.map((item) => item.id);
    expect((await tool("resolve_exceptions", { exceptionIds, outcome: "talked" })).text).toBe(CONFIRM_REQUIRED);
    expect((await tool("resolve_exceptions", { exceptionIds, confirm: true })).text).toMatch(/needs an outcome/);
    const [elsewhere] = await openItems(await relationshipOf("arjun.attention"));
    const mixed = await tool("resolve_exceptions", { exceptionIds: [others[0]!.id, elsewhere!.id], outcome: "talked", confirm: true });
    expect(mixed.text).toMatch(/one client at a time/);
    expect(await statusOf(others[0]!.id)).toBe("active");

    const done = await ok<Resolved>("resolve_exceptions", { exceptionIds, outcome: "talked", confirm: true });
    expect(done).toMatchObject({ resolvedCount: others.length, skippedCount: 1 });
    expect(done.items).toContainEqual({ exceptionId: deviation.id, result: "not changed", reason: "this kind of item is resolved one at a time" });
    for (const item of others) expect(await statusOf(item.id)).toBe("resolved");
    expect(await statusOf(deviation.id)).toBe("active");

    const again = await ok<Resolved>("resolve_exceptions", { exceptionIds, outcome: "talked", confirm: true });
    expect(again.resolvedCount).toBe(0);
    const single = { exceptionIds: [deviation.id], note: "Agreed a swap", confirm: true };
    expect((await ok<Resolved>("resolve_exceptions", single)).items[0]!.result).toBe("resolved");
    expect((await ok<Resolved>("resolve_exceptions", single)).items[0]!.result).toBe("already resolved");
  });
});

describe("review_checkin", () => {
  it("records one review, tells the client the outcome, and keeps the note private", async () => {
    const rows = await db
      .select({ checkin: checkins, review: checkinReviews.id })
      .from(checkins)
      .innerJoin(coachingRelationships, eq(coachingRelationships.id, checkins.coachingRelationshipId))
      .leftJoin(checkinReviews, eq(checkinReviews.checkinId, checkins.id))
      .where(and(eq(checkins.recordStatus, "submitted"), eq(coachingRelationships.trainerUserId, rahul.userId), eq(coachingRelationships.status, "active")));
    const { checkin } = rows.find((row) => row.review === null)!;
    const args = { checkinId: checkin.id, outcome: "needs_follow_up", privateNote: "Worried about sleep debt.", confirm: true };
    expect((await tool("review_checkin", { ...args, confirm: false })).text).toBe(CONFIRM_REQUIRED);
    expect((await tool("review_checkin", args, priya.token)).text).toBe("Client not found.");

    const done = await ok<{ result: string }>("review_checkin", args);
    expect(done.result).toBe("Review saved. The client was told. Your note stays private to you.");
    expect((await ok<{ result: string }>("review_checkin", args)).result).toMatch(/already saved today/);
    // The client's app shows a review's own notes, so they must stay empty.
    const reviews = await db.select().from(checkinReviews).where(eq(checkinReviews.checkinId, checkin.id));
    expect(reviews).toEqual([expect.objectContaining({ outcome: "needs_follow_up", notes: null })]);
    const notes = await db.select().from(trainerNotes).where(eq(trainerNotes.body, args.privateNote));
    expect(notes).toEqual([expect.objectContaining({ checkinId: checkin.id, visibility: "private", sharedAt: null })]);
    const second = await tool("review_checkin", { ...args, outcome: "acknowledged" });
    expect(second.isError).toBe(true);
  });
});

describe("invite_client", () => {
  type Invited = { invitation: { invitationId: string }; inviteUrl: string; emailSent: boolean; result: string };
  const byEmail = (email: string) => db.select().from(clientInvitations).where(eq(clientInvitations.recipientEmail, email));

  it("emails by default, once a day per person, and never repeats the address", async () => {
    const args = { email: "Naina.New@example.com", displayName: "Naina", confirm: true };
    expect((await tool("invite_client", { ...args, confirm: undefined })).text).toBe(CONFIRM_REQUIRED);
    const sent = await tool<Invited>("invite_client", args);
    expect(sent.isError, sent.text).toBe(false);
    expect(sent.data).toMatchObject({ emailSent: true, result: "Invite email sent." });
    expect(sent.text.toLowerCase()).not.toContain("naina.new@example.com");
    const again = await ok<Invited>("invite_client", { ...args, email: "naina.new@example.com" });
    expect(again).toMatchObject({ inviteUrl: sent.data.inviteUrl, result: "This invite was already made today. Nothing new was sent." });
    expect(await byEmail("naina.new@example.com")).toHaveLength(1);

    // Replacing it makes a new link and ends the old one; repeating that does not do it again.
    const reissue = { invitationId: sent.data.invitation.invitationId, confirm: true };
    const fresh = await ok<Invited>("invite_client", reissue);
    expect(fresh.inviteUrl).not.toBe(sent.data.inviteUrl);
    expect(fresh.result).toMatch(/old link no longer works/);
    expect((await ok<Invited>("invite_client", reissue)).inviteUrl).toBe(fresh.inviteUrl);
    expect((await tool("invite_client", reissue, priya.token)).text).toBe("Invitation not found.");
  });

  it("does not replace an invite the client already accepted", async () => {
    const { invitation } = await ok<Invited>("invite_client", { email: "accepted@example.com", sendEmail: false, confirm: true });
    await db.update(clientInvitations).set({ status: "accepted" }).where(eq(clientInvitations.id, invitation.invitationId));
    const reply = await tool("invite_client", { invitationId: invitation.invitationId, confirm: true });
    expect(reply.text).toMatch(/Only a pending or expired invite/);
    const repeat = await tool("invite_client", { email: "accepted@example.com", sendEmail: false, confirm: true });
    expect(repeat.text).toMatch(/already accepted the invite/);
    expect((await byEmail("accepted@example.com")).map((row) => row.status)).toEqual(["accepted"]);
  });

  it("says when the email could not be sent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const mailEnv = { ...env, EMAIL_PROVIDER: "zeptomail", ZEPTOMAIL_TOKEN: "test-token", APP_HOST: "app.fitbud.test" } as typeof env;
    const reply = await tool<Invited>("invite_client", { email: "bounce@example.com", confirm: true }, rahul.token, mailEnv);
    expect(reply.isError, reply.text).toBe(false);
    expect(reply.data).toMatchObject({ emailSent: false, result: "Invite made, but the email could not be sent. Share the link instead." });
  });

  it("stops after 10 invites in an hour, without counting repeats", async () => {
    vi.setSystemTime(new Date("2026-12-26T09:00:00.000Z"));
    for (let index = 0; index < 10; index += 1) {
      const args = { email: `cap${index}@example.com`, sendEmail: false, confirm: true };
      await ok("invite_client", args);
      await ok("invite_client", args);
    }
    const over = await tool("invite_client", { email: "cap10@example.com", sendEmail: false, confirm: true });
    expect(over.text).toMatch(/invited several people in the last hour/);
    expect(await byEmail("cap10@example.com")).toHaveLength(0);
    // Another trainer has their own allowance.
    await ok("invite_client", { email: "cap10@example.com", sendEmail: false, confirm: true }, priya.token);
  });
});

describe("onboarding", () => {
  it("marks a submitted form coaching-ready, once", async () => {
    const relationshipId = await relationshipOf("sneha.review");
    expect((await tool("review_onboarding", { relationshipId })).text).toBe(CONFIRM_REQUIRED);
    const done = await ok<{ status: string; result: string }>("review_onboarding", { relationshipId, confirm: true });
    expect(done).toMatchObject({ status: "Ready to coach", result: "Marked coaching-ready." });
    expect((await ok<{ result: string }>("review_onboarding", { relationshipId, confirm: true })).result).toMatch(/already reviewed/);
    const early = await tool("review_onboarding", { relationshipId: await relationshipOf("vikram.onboarding"), confirm: true });
    expect(early.isError).toBe(true);
  });

  it("activates only a setup the trainer gave in full", async () => {
    const relationshipId = await relationshipOf("sneha.review");
    const configs = () => db.select().from(coachingConfigurations).where(eq(coachingConfigurations.coachingRelationshipId, relationshipId));
    const setup = {
      goalShort: "Lose 5 kg by March",
      workout: { sessionsPerWeek: 3, completionWindowHours: 24 },
      nutrition: { mealsPerDay: 4, confirmationWindowHours: 6, photoRequirement: "none" },
      checkin: { cadence: "weekly", dueWindowHours: 48 },
    };
    const partial = await ok<{ status: string; missingSections: string[] }>("activate_client_coaching", { relationshipId, ...setup, confirm: true });
    expect(partial).toMatchObject({ status: "not active", missingSections: ["tracking"] });
    expect(await configs()).toHaveLength(0);

    const full = { relationshipId, ...setup, tracking: { requireBodyWeight: true, requireProgressPhotos: false, requireSessionRpe: false }, confirm: true };
    expect((await tool("activate_client_coaching", { ...full, confirm: undefined })).text).toBe(CONFIRM_REQUIRED);
    expect((await tool("activate_client_coaching", full, priya.token)).text).toBe("Client not found.");
    vi.spyOn(console, "error").mockImplementation(() => {});
    handle.sqlite.exec("CREATE TRIGGER no_activate BEFORE UPDATE ON coaching_configurations WHEN NEW.status = 'active' BEGIN SELECT RAISE(ABORT, 'forced'); END");
    const kept = await ok<{ status: string; recordVersion: number; result: string }>("activate_client_coaching", full);
    handle.sqlite.exec("DROP TRIGGER no_activate");
    vi.restoreAllMocks();
    expect(kept).toMatchObject({ status: "not active", result: expect.stringMatching(/^The setup was saved as a draft/) });
    expect((await configs()).map((row) => row.status)).toEqual(["draft"]);

    const again = { ...full, expectedVersion: kept.recordVersion };
    const done = await ok<{ status: string; recordVersion: number; result: string }>("activate_client_coaching", again);
    expect(done).toMatchObject({ status: "active", result: "Coaching setup is active." });
    expect((await ok<{ result: string }>("activate_client_coaching", again)).result).toMatch(/already activated/);
    expect(await configs()).toHaveLength(1);
    const summary = await ok<{ configuration: Record<string, unknown> }>("get_onboarding_summary", { relationshipId });
    expect(JSON.stringify(summary)).toContain('"goalShort":"Lose 5 kg by March"');
    expect((await ok<{ result: string }>("activate_client_coaching", { relationshipId, confirm: true })).result).toMatch(/already active/);
  });
});

describe("messages to clients", () => {
  const openAsk = async (persona: string) => {
    const relationshipId = await relationshipOf(persona);
    const { asks } = await ok<{ asks: Array<{ coachAskId: string; client: { relationshipId: string } }> }>("list_coach_asks", { limit: 30 });
    return asks.find((ask) => ask.client.relationshipId === relationshipId)!.coachAskId;
  };

  it("answers a question privately unless told to share the note", async () => {
    const coachAskId = await openAsk("ishita.pushoff");
    const args = { coachAskId, note: "Ask about her shifts.", confirm: true };
    expect((await tool("answer_coach_ask", args, noMessaging)).text).toBe(GRANT_DENIED);
    expect((await tool("answer_coach_ask", { ...args, confirm: undefined })).text).toBe(CONFIRM_REQUIRED);
    expect((await tool("answer_coach_ask", args, priya.token)).text).toBe("Client not found.");
    expect((await tool("answer_coach_ask", { coachAskId, visibleToClient: true, confirm: true })).text).toMatch(/needs a note/);
    expect((await db.select().from(coachAsks).where(eq(coachAsks.id, coachAskId)))[0]!.status).toBe("open");

    const done = await ok<{ result: string }>("answer_coach_ask", args);
    expect(done.result).toBe("Answered. The client was told you answered. Your note stays private to you.");
    const [ask] = await db.select().from(coachAsks).where(eq(coachAsks.id, coachAskId));
    const note = async () => (await db.select().from(trainerNotes).where(eq(trainerNotes.id, ask!.trainerNoteId!)))[0]!;
    expect((await note()).visibility).toBe("private");
    expect((await ok<{ result: string }>("answer_coach_ask", args)).result).toMatch(/Nothing new was sent/);
    // A second call cannot turn a private note into a shared one.
    expect((await tool("answer_coach_ask", { ...args, visibleToClient: true })).text).toMatch(/already answered/);
    expect((await note()).visibility).toBe("private");

    const shared = await openAsk("rajesh.senior");
    const sent = await ok<{ result: string }>("answer_coach_ask", { coachAskId: shared, note: "Swap to the lighter band.", visibleToClient: true, confirm: true });
    expect(sent.result).toBe("Answered. The client was told and can read your note.");
  });

  it("sends a reminder about an open activity, twice a day at most, with no links", async () => {
    const relationshipId = await relationshipOf("aarav.ontrack");
    const activities: Array<{ activityType: string; activityId: string }> = [];
    for (const activityType of ["meal", "workout", "checkin"]) {
      const list = await ok<{ items?: Array<{ activityId: string; status: string }>; activity?: Array<{ activityId: string; status: string }> }>("list_client_activity", { relationshipId, type: activityType });
      for (const row of list.items ?? list.activity ?? []) activities.push({ activityType, activityId: row.activityId });
    }
    expect(activities.length).toBeGreaterThan(0);
    const send = (item: object, extra = {}) => tool<{ result: string }>("send_client_nudge", { relationshipId, ...item, confirm: true, ...extra });
    expect((await send(activities[0]!, { confirm: undefined })).text).toBe(CONFIRM_REQUIRED);
    expect((await tool("send_client_nudge", { relationshipId, ...activities[0], confirm: true }, noMessaging)).text).toBe(GRANT_DENIED);
    expect((await send(activities[0]!, { body: "See https://example.com" })).text).toMatch(/link/i);
    expect((await send({ activityType: "meal", activityId: NOBODY })).isError).toBe(true);

    let sent = 0;
    let capped = "";
    for (const activity of activities) {
      const reply = await send(activity);
      if (reply.data.result === "Reminder sent.") {
        sent += 1;
        expect((await send(activity)).data.result).toMatch(/already reminded/);
      } else if (sent === 2) {
        capped = reply.text;
        break;
      }
    }
    expect(sent).toBe(2);
    expect(capped).toMatch(/2/);
  });
});

describe("every client write", () => {
  it("refuses an ended client and another trainer's client, and logs no words", async () => {
    const ended = await relationshipOf("kavya.ended");
    const theirs = await relationshipOf("lakshmi.foods");
    const calls = (relationshipId: string): Array<[string, Record<string, unknown>]> => [
      ["draft_client_plan", { relationshipId, ops: [{ op: "add_day", name: "Secret day" }] }],
      ["edit_plan_draft", { relationshipId, expectedRecordVersion: 1, ops: [{ op: "add_day", name: "Secret day" }] }],
      ["review_onboarding", { relationshipId, confirm: true }],
      ["activate_client_coaching", { relationshipId, goalShort: "Secret goal", confirm: true }],
      ["send_client_nudge", { relationshipId, activityType: "meal", activityId: NOBODY, body: "Secret text", confirm: true }],
    ];
    for (const [name, args] of calls(ended)) expect((await tool(name, args)).text, name).toBe(CLIENT_ENDED);
    for (const [name, args] of calls(theirs)) expect((await tool(name, args)).text, name).toBe("Client not found.");
    const audit = JSON.stringify(await db.select().from(trainerMcpAudit).where(eq(trainerMcpAudit.trainerUserId, rahul.userId)));
    expect(audit).not.toMatch(/Secret|sleep debt|Naina|naina|shifts|lighter band/);
  });

  it("does nothing while the write flag is off", async () => {
    const off = mcpTestEnv();
    const before = (await db.select().from(exerciseLibraryItems)).length;
    const reply = await tool("upsert_library_items", { items: [{ kind: "exercise", name: "Flag off" }] }, rahul.token, off);
    expect(reply.text).toMatch(/switched off in this environment/);
    expect(await db.select().from(exerciseLibraryItems)).toHaveLength(before);
    expect((await tool("list_clients", {}, rahul.token, off)).isError).toBe(false);
  });

  it("keeps notes and noted for a connection made before the write flag existed", async () => {
    const off = mcpTestEnv();
    const { token } = await mintToken(env, rahul.headers, "read_write", "Made in v1");
    const { result } = await mcpCall(off, token, "tools/list");
    const writes = (result as { tools: Array<{ name: string; annotations: { readOnlyHint: boolean } }> }).tools
      .filter((item) => !item.annotations.readOnlyHint)
      .map((item) => item.name);
    expect(writes.sort()).toEqual(["acknowledge_exception", "acknowledge_exceptions", "create_private_note"]);
    const relationshipId = await relationshipOf("rohan.slipping");
    const reply = await tool("create_private_note", { relationshipId, note: "Prefers mornings." }, token, off);
    expect(reply.isError, reply.text).toBe(false);
  });
});
