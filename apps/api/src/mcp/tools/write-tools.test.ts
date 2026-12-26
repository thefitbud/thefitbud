import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TrainerNoteListResponse } from "@fitbud/contracts";
import { setTestDbOverride, type Db } from "../../db/client.js";
import {
  checkins,
  coachingRelationships,
  exceptions,
  interventions,
  notifications,
  trainerMcpAudit,
  trainerNotes,
  userIdentities,
} from "../../db/schema.js";
import { api, connectDemoTrainer, mcpTestEnv, mintToken } from "../../test-support/mcp.js";
import { mcpTool } from "../../test-support/mcp-client.js";
import type { MemoryDbHandle } from "../../test-support/memory-db.js";
import { createDemoSeededDb } from "../../test-support/seeded-db.js";
import { CLIENT_ENDED, WRITE_SCOPE_REQUIRED } from "../tool.js";

const NOW = "2026-12-26T06:30:00.000Z";
const env = mcpTestEnv();
let handle: MemoryDbHandle;
let db: Db;
let rahul: Awaited<ReturnType<typeof connectDemoTrainer>>;
let readOnly: string;
const id: Record<"rohan" | "kavya" | "theirs", string> = { rohan: "", kavya: "", theirs: "" };

async function relationshipOf(email: string): Promise<string> {
  const [row] = await db
    .select({ id: coachingRelationships.id })
    .from(coachingRelationships)
    .innerJoin(userIdentities, eq(userIdentities.userId, coachingRelationships.traineeUserId))
    .where(eq(userIdentities.emailNorm, email));
  return row!.id;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  handle = await createDemoSeededDb(NOW);
  db = handle.db;
  setTestDbOverride(db);
  rahul = await connectDemoTrainer(env, "rahul.coach@demo.fitbud.test", "read_write");
  readOnly = (await mintToken(env, rahul.headers, "read", "Read only app")).token;
  id.rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
  id.kavya = await relationshipOf("kavya.ended@demo.fitbud.test");
  id.theirs = await relationshipOf("lakshmi.foods@demo.fitbud.test");
});

afterAll(() => {
  setTestDbOverride(null);
  handle.close();
  vi.useRealTimers();
});

function tool<T = Record<string, unknown>>(name: string, args: Record<string, unknown>, token = rahul.token) {
  vi.setSystemTime(Date.now() + 2_000);
  return mcpTool<T>(env, token, name, args);
}

const notesOf = (relationshipId: string) =>
  db.select().from(trainerNotes).where(eq(trainerNotes.coachingRelationshipId, relationshipId));
const interventionsOf = (relationshipId: string) =>
  db.select().from(interventions).where(eq(interventions.coachingRelationshipId, relationshipId));
const openItem = async (relationshipId: string) =>
  (await db.select().from(exceptions).where(and(eq(exceptions.coachingRelationshipId, relationshipId), eq(exceptions.status, "active"))))[0]!;
const stored = async (exceptionId: string) =>
  (await db.select().from(exceptions).where(eq(exceptions.id, exceptionId)))[0]!;

/** Every row a write tool could add, to show that a refusal adds none. */
async function footprint() {
  const [notes, actions, items] = await Promise.all([
    db.select().from(trainerNotes),
    db.select().from(interventions),
    db.select().from(exceptions).where(eq(exceptions.status, "acknowledged")),
  ]);
  return [notes.length, actions.length, items.length];
}

describe("create_private_note", () => {
  it("saves a note only the trainer sees, once, however often the app retries", async () => {
    const before = (await notesOf(id.rohan)).length;
    const sharedBefore = (await db.select().from(notifications)).length;
    const args = { relationshipId: id.rohan, note: "  Sleep is the blocker this week. Ask about Thursday shifts. " };
    const first = await tool<{ noteId: string; result: string }>("create_private_note", args);
    expect(first.data).toMatchObject({ client: { name: "Rohan" }, result: "Saved as a private note." });

    const again = await tool<{ noteId: string; result: string }>("create_private_note", args);
    expect(again.data.noteId).toBe(first.data.noteId);
    expect(again.data.result).toMatch(/already saved today/);
    const rows = await notesOf(id.rohan);
    expect(rows).toHaveLength(before + 1);
    expect(rows.find((row) => row.id === first.data.noteId)).toMatchObject({
      visibility: "private",
      sharedAt: null,
      body: "Sleep is the blocker this week. Ask about Thursday shifts.",
      trainerUserId: rahul.userId,
    });
    // The client is told nothing.
    expect(await db.select().from(notifications)).toHaveLength(sharedBefore);
    // And the trainer finds it in the app.
    const inApp = await api<TrainerNoteListResponse>(env, "GET", `/checkins/relationships/${id.rohan}/notes`, { headers: rahul.headers });
    expect(inApp.data.items.map((note) => note.id)).toContain(first.data.noteId);
  });

  it("has no way to share: asking for it is refused and saves nothing", async () => {
    const before = await footprint();
    const reply = await tool("create_private_note", { relationshipId: id.rohan, note: "Share this", visibility: "client" });
    expect(reply.isError).toBe(true);
    expect(await footprint()).toEqual(before);
  });

  it("saves again when the trainer deleted the first copy", async () => {
    const args = { relationshipId: id.rohan, note: "Try morning sessions." };
    const first = await tool<{ noteId: string }>("create_private_note", args);
    const removed = await api(env, "DELETE", `/checkins/relationships/${id.rohan}/notes/${first.data.noteId}`, {
      headers: { ...rahul.headers, "Idempotency-Key": "delete-1" },
    });
    expect(removed.status).toBe(200);
    const second = await tool<{ noteId: string; result: string }>("create_private_note", args);
    expect(second.data.result).toBe("Saved as a private note.");
    expect(second.data.noteId).not.toBe(first.data.noteId);
    const third = await tool<{ noteId: string; result: string }>("create_private_note", args);
    expect(third.data).toMatchObject({ noteId: second.data.noteId, result: expect.stringMatching(/already saved/) });
  });

  it("links a check-in only when it is this client's", async () => {
    const [own] = await db.select().from(checkins).where(eq(checkins.coachingRelationshipId, id.rohan));
    const [other] = await db.select().from(checkins).where(eq(checkins.coachingRelationshipId, id.theirs));
    const linked = await tool<{ noteId: string }>("create_private_note", { relationshipId: id.rohan, note: "About this check-in", checkinId: own!.id });
    expect((await notesOf(id.rohan)).find((row) => row.id === linked.data.noteId)?.checkinId).toBe(own!.id);
    const refused = await tool("create_private_note", { relationshipId: id.rohan, note: "Wrong link", checkinId: other!.id });
    expect(refused.text).toBe("Nothing was saved. That check-in was not found for this client.");
  });
});

describe("record_intervention_note", () => {
  it("records what the trainer did once, as a note, and leaves the item open", async () => {
    const item = await openItem(id.rohan);
    const before = (await interventionsOf(id.rohan)).length;
    const args = { relationshipId: id.rohan, summary: "Called about the missed sessions. Moving Friday to Saturday.", exceptionId: item.id };
    const first = await tool<{ interventionId: string }>("record_intervention_note", args);
    const again = await tool<{ interventionId: string; result: string }>("record_intervention_note", args);
    expect(again.data).toMatchObject({ interventionId: first.data.interventionId, result: expect.stringMatching(/already recorded/) });
    const rows = await interventionsOf(id.rohan);
    expect(rows).toHaveLength(before + 1);
    expect(rows.find((row) => row.id === first.data.interventionId)).toMatchObject({
      kind: "note", exceptionId: item.id, summary: args.summary, resultingPlanVersionId: null });
    expect((await stored(item.id)).status).toBe("active");

    // What the tool promises about where to find it.
    const back = await tool<{ interventions: Array<{ interventionId: string }> }>("list_client_interventions", { relationshipId: id.rohan });
    expect(back.data.interventions.map((i) => i.interventionId)).toContain(first.data.interventionId);
    const inApp = await api(env, "GET", `/history/relationships/${id.rohan}?limit=50`, { headers: rahul.headers });
    expect(inApp.text).not.toContain(first.data.interventionId);
    expect((await tool("record_intervention_note", { ...args, summary: "Sent a new warm-up." })).text).toContain("FitBud's screens do not show it");
  });

  it("takes no other kind, and no one else's item", async () => {
    const before = await footprint();
    for (const kind of ["resolve", "plan_adjustment", "note"]) {
      expect((await tool("record_intervention_note", { relationshipId: id.rohan, summary: "x", kind })).isError, kind).toBe(true);
    }
    const theirs = await openItem(id.theirs);
    expect((await tool("record_intervention_note", { relationshipId: id.rohan, summary: "x", exceptionId: theirs.id })).text).toBe(
      "Nothing was saved. That item was not found for this client.");
    expect(await footprint()).toEqual(before);
  });
});

describe("acknowledge_exception", () => {
  it("notes an item, keeps it open, and can note it again after an undo", async () => {
    const item = await openItem(id.rohan);
    const reply = await tool<{ status: string }>("acknowledge_exception", { exceptionId: item.id });
    expect(reply.data).toMatchObject({ client: { name: "Rohan" }, status: "noted, still open" });
    expect(await stored(item.id)).toMatchObject({ status: "acknowledged", resolvedAt: null, closedReason: null });

    const actions = (await interventionsOf(id.rohan)).length;
    const again = await tool<{ result: string }>("acknowledge_exception", { exceptionId: item.id });
    expect(again.data.result).toBe("This item was already noted. It is still open.");
    expect(await interventionsOf(id.rohan)).toHaveLength(actions);

    const undone = await api(env, "POST", `/exceptions/${item.id}/undo`, {
      headers: { ...rahul.headers, "Idempotency-Key": "undo-1" }, body: {} });
    expect(undone.status).toBe(200);
    expect((await stored(item.id)).status).not.toBe("acknowledged");
    expect((await tool("acknowledge_exception", { exceptionId: item.id })).isError).toBe(false);
    expect((await stored(item.id)).status).toBe("acknowledged");

    // The trainer can still resolve it in the app.
    const resolved = await api(env, "POST", `/exceptions/${item.id}/resolve`, {
      headers: { ...rahul.headers, "Idempotency-Key": "resolve-1" }, body: { outcome: "talked" } });
    expect(resolved.status).toBe(200);
    expect((await tool("acknowledge_exception", { exceptionId: item.id })).text).toBe(
      "Nothing was changed. This item is already resolved in FitBud.");
  });
});

describe("what every write refuses", () => {
  const calls = (relationshipId: string, exceptionId: string): Array<[string, Record<string, unknown>]> => [
    ["create_private_note", { relationshipId, note: "Knee pain on lunges" }],
    ["record_intervention_note", { relationshipId, summary: "Knee pain on lunges" }],
    ["acknowledge_exception", { exceptionId }],
  ];
  const audit = (tokenScoped: { outcome: string }) =>
    db.select().from(trainerMcpAudit).where(and(eq(trainerMcpAudit.trainerUserId, rahul.userId), eq(trainerMcpAudit.outcome, tokenScoped.outcome as "denied")));

  it("refuses a read-only connection, another trainer's client and an ended client", async () => {
    const mine = await openItem(id.rohan);
    const theirs = await openItem(id.theirs);
    const before = await footprint();
    const deniedBefore = (await audit({ outcome: "denied" })).length;

    for (const [name, args] of calls(id.rohan, mine.id)) {
      expect((await tool(name, args, readOnly)).text, name).toBe(WRITE_SCOPE_REQUIRED);
    }
    for (const [name, args] of calls(id.theirs, theirs.id)) {
      expect((await tool(name, args)).text, name).toBe("Client not found.");
    }
    for (const [name, args] of calls(id.kavya, "").slice(0, 2)) {
      expect((await tool(name, args)).text, name).toBe(CLIENT_ENDED);
    }
    expect(await footprint()).toEqual(before);
    expect(await audit({ outcome: "denied" })).toHaveLength(deniedBefore + 8);
  });

  it("keeps an ended client's open item as it was", async () => {
    const item = await openItem(id.rohan);
    await db.update(coachingRelationships).set({ status: "ended", endedAt: NOW }).where(eq(coachingRelationships.id, id.rohan));
    expect((await tool("acknowledge_exception", { exceptionId: item.id })).text).toBe(CLIENT_ENDED);
    expect((await stored(item.id)).status).toBe("active");
    await db.update(coachingRelationships).set({ status: "active", endedAt: null }).where(eq(coachingRelationships.id, id.rohan));
  });

  it("logs the tool and the client, never the words", async () => {
    await tool("create_private_note", { relationshipId: id.rohan, note: "Torn meniscus suspected" });
    const rows = await db.select().from(trainerMcpAudit).where(eq(trainerMcpAudit.trainerUserId, rahul.userId));
    expect(rows).toContainEqual(expect.objectContaining({ toolName: "create_private_note", relationshipId: id.rohan, outcome: "ok" }));
    expect(JSON.stringify(rows)).not.toMatch(/meniscus|Knee|Sleep/);
  });
});
