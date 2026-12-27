import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AttentionGroupsResponse, ClientDirectoryListResponse, Exception } from "@fitbud/contracts";
import { setTestDbOverride, type Db } from "../../db/client.js";
import {
  checkins,
  coachingRelationships,
  onboardingFormResponses,
  onboardingFormVersions,
  traineeProfiles,
  trainerMcpAudit,
  userIdentities,
} from "../../db/schema.js";
import { createId } from "../../lib/crypto.js";
import { api, connectDemoTrainer, mcpTestEnv, mintToken } from "../../test-support/mcp.js";
import { mcpCall, mcpTool } from "../../test-support/mcp-client.js";
import type { MemoryDbHandle } from "../../test-support/memory-db.js";
import { createDemoSeededDb } from "../../test-support/seeded-db.js";
import { MCP_TOOLS } from "./index.js";

const NOW = "2026-12-26T06:30:00.000Z";
const RAHUL = "rahul.coach@demo.fitbud.test";
const PRIYA = "priya.coach@demo.fitbud.test";
const env = mcpTestEnv();

let handle: MemoryDbHandle;
let db: Db;
let rahul: Awaited<ReturnType<typeof connectDemoTrainer>>;
let priya: Awaited<ReturnType<typeof connectDemoTrainer>>;

/** The seeded client's relationship, by the email in the demo spec. */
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
  rahul = await connectDemoTrainer(env, RAHUL);
  priya = await connectDemoTrainer(env, PRIYA);
});

afterAll(() => {
  setTestDbOverride(null);
  handle.close();
  vi.useRealTimers();
});

/** Every call goes a second later, so sixty calls do not meet the rate limit. */
function tool<T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}, token = rahul.token) {
  vi.setSystemTime(Date.now() + 2_000);
  return mcpTool<T>(env, token, name, args);
}

const rest = <T>(path: string, headers = rahul.headers) => api<T>(env, "GET", path, { headers });

type Page = { nextCursor: string | null };
type Ref = { relationshipId: string; name: string };

describe("the tool list", () => {
  it("lists only granted reads for a Look-only-style v1 read token; write tools stay hidden while writes flag is off", async () => {
    const { result } = await mcpCall(env, rahul.token, "tools/list");
    const tools = (result as {
      tools: Array<{ name: string; description: string; annotations: Record<string, unknown>; inputSchema: { additionalProperties?: boolean } }>;
    }).tools;
    const names = tools.map((t) => t.name).sort();
    expect(names).toContain("whoami");
    expect(names).toContain("list_needs_you");
    expect(names).toContain("search_library");
    expect(names).toContain("get_templates");
    expect(names).toContain("get_client_plan");
    expect(names).toContain("list_invitations");
    expect(names).toContain("list_coach_asks"); // v1 read mapping includes messaging read
    expect(names).not.toContain("create_private_note");
    expect(names).not.toContain("upsert_library_items");
    expect(names).not.toContain("publish_client_plan");
    expect(names).not.toContain("invite_client");
    expect(names).not.toContain("answer_coach_ask");
    for (const item of tools) {
      expect(item.annotations.openWorldHint, item.name).toBe(false);
      expect(item.inputSchema.additionalProperties, item.name).toBe(false);
      expect(item.annotations.readOnlyHint, item.name).toBe(true);
    }
  });
});

describe("needs you (AI-MCP-5)", () => {
  it("returns the same clients and items as Home, in the same order", async () => {
    const [mcp, home] = [
      await tool<{ needsYou: { total: number; clients: Array<Ref & { items: Array<{ exceptionId: string; what: string }> }> }; noted: { clients: Ref[] } }>(
        "list_needs_you", { includeNoted: true, limit: 50 }),
      await rest<AttentionGroupsResponse>("/exceptions/attention?groupBy=relationship"),
    ];
    expect(home.data.needsYou.length).toBeGreaterThan(3);
    expect(mcp.data.needsYou.clients.map((c) => [c.relationshipId, c.items.map((i) => [i.exceptionId, i.what])])).toEqual(
      home.data.needsYou.map((g) => [g.relationshipId, g.items.map((i) => [i.id, i.summary])]),
    );
    expect(mcp.data.noted.clients.map((c) => c.relationshipId)).toEqual(home.data.reviewed.map((g) => g.relationshipId));
    // REST carries the number for a WhatsApp link; the AI app never gets it.
    expect(home.text).toContain("clientWhatsappE164");
    expect(mcp.text).not.toMatch(/whatsapp|\+91|phone/i);

    const few = await tool<{ needsYou: { total: number; more: boolean; clients: Ref[] }; noted?: unknown }>("list_needs_you", { limit: 2 });
    expect(few.data.needsYou).toMatchObject({ total: home.data.needsYou.length, more: true });
    expect(few.data.needsYou.clients).toHaveLength(2);
    expect(few.data.noted).toBeUndefined();
  });

  it("lists one client's open and noted items, and interventions", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const open = await tool<{ client: Ref; items: Array<{ exceptionId: string; status: string }> }>("list_client_exceptions", { relationshipId: rohan });
    const stored = await rest<{ items: Exception[] }>(`/exceptions/relationships/${rohan}`);
    expect(open.data.client).toEqual({ relationshipId: rohan, name: "Rohan" });
    expect(open.data.items.map((i) => i.exceptionId)).toEqual(stored.data.items.map((i) => i.id));
    expect(new Set(open.data.items.map((i) => i.status))).toEqual(new Set(["open"]));

    const meera = await relationshipOf("meera.ack@demo.fitbud.test");
    const noted = await tool<{ items: Array<{ status: string }> }>("list_client_exceptions", { relationshipId: meera, status: "noted" });
    expect(noted.data.items.length).toBeGreaterThan(0);
    expect(noted.data.items.every((i) => i.status === "noted, still open")).toBe(true);
    expect((await tool("list_client_interventions", { relationshipId: meera })).isError).toBe(false);
  });

  it("pages clients' questions with the REST cursor", async () => {
    const all = await rest<{ items: Array<{ relationshipId: string }> }>("/coach-asks?limit=50");
    const first = await tool<{ asks: Array<{ client: Ref; topic: string }> } & Page>("list_coach_asks", { limit: 2 });
    expect(first.data.asks).toHaveLength(2);
    const second = await tool<{ asks: Array<{ client: Ref }> } & Page>("list_coach_asks", { limit: 50, cursor: first.data.nextCursor });
    expect([...first.data.asks, ...second.data.asks].map((a) => a.client.relationshipId)).toEqual(all.data.items.map((i) => i.relationshipId));
    expect(second.data.nextCursor).toBeNull();
    expect(first.data.asks[0]!.topic).not.toContain("_");
  });
});

describe("clients and activity (AI-MCP-6)", () => {
  it("matches the Clients page, with names cut to first names", async () => {
    const mcp = await tool<{ clients: Array<{ relationshipId: string | null; name: string; status: string }> } & Page>("list_clients", { limit: 50 });
    const page = await rest<ClientDirectoryListResponse>("/clients?limit=50");
    expect(mcp.data.clients.map((c) => c.relationshipId)).toEqual(page.data.items.map((i) => i.relationshipId));
    const names = mcp.data.clients.map((c) => c.name);
    expect(names).toContain("Rohan");
    expect(names.join(" ")).not.toMatch(/Mehta|Iyer|Qureshi|Banerjee/);
    expect(new Set(names).size).toBe(names.length);
    expect(mcp.data.clients.find((c) => c.status === "Invited")).toMatchObject({ relationshipId: null, name: "Anita" });
    const found = await tool<{ clients: Ref[] }>("list_clients", { search: "rohan", status: "active" });
    expect(found.data.clients.map((c) => c.name)).toEqual(["Rohan"]);
  });

  it("calls an invited client by no email address", async () => {
    const created = await api(env, "POST", "/invitations", {
      headers: { ...rahul.headers, "Idempotency-Key": createId() },
      body: { recipientEmail: "no.name.given@example.com", sendEmail: false },
    });
    expect(created.status).toBeLessThan(300);
    const page = await tool<{ clients: Array<{ name: string }> }>("list_clients", { status: "invited" });
    expect(page.data.clients.map((c) => c.name).sort()).toEqual(["Anita", "Invited client"]);
    expect(page.text).not.toContain("example.com");
  });

  it("uses the trainer's own name for a client", async () => {
    const id = await relationshipOf("aarav.ontrack@demo.fitbud.test");
    const set = (clientDisplayName: string | null) =>
      db.update(coachingRelationships).set({ clientDisplayName }).where(eq(coachingRelationships.id, id));
    await set("Aarav (marathon)");
    const page = await tool<{ client: Ref }>("get_client_week", { relationshipId: id });
    expect(page.data.client.name).toBe("Aarav (marathon)");
    await set(null);
  });

  it("gives a workspace, a week and activity without contact or profile details", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const workspace = await tool<{ client: Ref & { ageBand: string }; goal: string; mostPressingItem: { exceptionId: string }; coachingSetup: object }>(
      "get_client_workspace", { relationshipId: rohan });
    expect(workspace.data).toMatchObject({ client: { name: "Rohan" }, goal: "Lose 6 kg", mostPressingItem: { exceptionId: expect.any(String) } });
    expect(workspace.data.client.ageBand).toMatch(/^\d0-\d9$|^18-29$/);
    // Measurements are health data: the progress tool has them, this one does not.
    expect(workspace.text).not.toMatch(/gender|whatsapp|"age"|waist|86\.4/i);

    const week = await tool<{ days: Array<{ day: string }>; meals: object; workouts: object }>("get_client_week", { relationshipId: rohan });
    const restWeek = await rest<{ workouts: object; meals: object }>(`/workspaces/relationships/${rohan}/week`);
    expect(week.data).toMatchObject({ workouts: restWeek.data.workouts, meals: restWeek.data.meals });
    expect(week.data.days.map((d) => d.day.slice(0, 3))).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);

    const meals = await tool<{ items: Array<{ day: string }> } & Page>("list_client_activity", { relationshipId: rohan, type: "meal", limit: 5 });
    expect(meals.data.items).toHaveLength(5);
    // Today and back, not the meals still to come.
    expect(meals.data.items.every((i) => i.day.slice(4) <= "2026-12-26")).toBe(true);
    const next = await tool<{ items: Array<{ day: string }> }>("list_client_activity", { relationshipId: rohan, type: "meal", limit: 5, cursor: meals.data.nextCursor });
    expect(next.data.items).toHaveLength(5);
    expect(next.data.items[0]!.day.slice(4) <= meals.data.items[4]!.day.slice(4)).toBe(true);
  });

  it("filters the feed to one client and pages history", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const everyone = await tool<{ events: Array<{ client: Ref }> }>("list_activity_feed", { limit: 50 });
    expect(new Set(everyone.data.events.map((e) => e.client.name)).size).toBeGreaterThan(2);
    const one = await tool<{ events: Array<{ client: Ref }> }>("list_activity_feed", { relationshipId: rohan });
    expect(new Set(one.data.events.map((e) => e.client.name))).toEqual(new Set(["Rohan"]));

    const first = await tool<{ items: Array<{ title: string; at: string }> } & Page>("list_client_history", { relationshipId: rohan, limit: 3 });
    const second = await tool<{ items: Array<{ title: string; at: string }> } & Page>("list_client_history", { relationshipId: rohan, limit: 3, cursor: first.data.nextCursor });
    const all = await rest<{ items: Array<{ title: string }> }>(`/history/relationships/${rohan}?limit=6`);
    expect([...first.data.items, ...second.data.items].map((i) => i.title)).toEqual(all.data.items.map((i) => i.title));

    const day = await tool<{ items: Array<{ kind: string; at: string }> }>("list_client_history", {
      relationshipId: rohan, kinds: ["meal_compliance"], from: "2026-12-20", to: "2026-12-20", limit: 50 });
    expect(day.data.items.length).toBeGreaterThan(0);
    expect(day.data.items.every((i) => i.kind === "Meal log" && i.at.startsWith("Sun 2026-12-20"))).toBe(true);
  });

  it("explains reminders as counts", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const reply = await tool("get_client_responsiveness", { relationshipId: rohan });
    expect(reply.isError).toBe(false);
    expect(reply.text).not.toContain("%");
  });
});

describe("check-ins, plans and onboarding (AI-MCP-7)", () => {
  it("shows the inbox, and answers only in the review tool", async () => {
    const inbox = await tool<{ checkins: Array<{ checkinId: string; client: Ref; status: string }> } & Page>("list_checkin_inbox", { segment: "reviewed", limit: 5 });
    expect(inbox.data.checkins.length).toBeGreaterThan(0);
    expect(inbox.data.checkins.every((c) => c.status === "Reviewed")).toBe(true);

    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const list = await tool<{ checkins: Array<{ checkinId: string; submittedAt: string | null }> }>("list_client_checkins", { relationshipId: rohan });
    expect(list.text).not.toMatch(/protein|wellbeing|sleep/i);
    const submitted = list.data.checkins.find((c) => c.submittedAt)!;
    const review = await tool<{ client: Ref; answers: Array<{ question: string; answer: string }>; measurements: unknown[]; earlierNotes: unknown[] }>(
      "get_checkin_review_context", { checkinId: submitted.checkinId });
    expect(review.data.client.name).toBe("Rohan");
    expect(review.data.answers).toContainEqual({ question: "Wellbeing", answer: expect.stringContaining("protein") });
    expect(review.data.measurements.length).toBeGreaterThan(0);
    expect(review.data.earlierNotes.length).toBeGreaterThan(0);
  });

  it("keeps a client's unsent answers to themselves", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const [draft] = await db
      .select()
      .from(checkins)
      .where(and(eq(checkins.coachingRelationshipId, rohan), eq(checkins.recordStatus, "draft")));
    await db.update(checkins).set({ answersJson: JSON.stringify({ wellbeing: "half typed worry" }) }).where(eq(checkins.id, draft!.id));
    const review = await tool("get_checkin_review_context", { checkinId: draft!.id });
    expect(review.isError).toBe(false);
    expect(review.data.answers).toBe("The client has not submitted this check-in yet.");
    expect(review.text).not.toContain("half typed worry");

    const vikram = await relationshipOf("vikram.onboarding@demo.fitbud.test");
    const onboarding = await tool("get_onboarding_summary", { relationshipId: vikram });
    expect(onboarding.data.answers).toBe("The client has not submitted their onboarding form yet.");
  });

  it("gives measurements, and dated values when asked", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const plain = await tool<{ measurements: unknown[]; metrics?: unknown }>("get_client_progress", { relationshipId: rohan });
    expect(plain.data.measurements.length).toBeGreaterThan(5);
    expect(plain.data.metrics).toBeUndefined();
    const series = await tool<{ metrics: Array<{ metric: string; unit: string; values: Array<{ day: string; value: number }> }> }>(
      "get_client_progress", { relationshipId: rohan, metrics: ["weight", "waist"] });
    expect(series.data.metrics.map((m) => [m.metric, m.unit])).toEqual([["weight", "kg"], ["waist", "cm"]]);
    expect(series.data.metrics[0]!.values.length).toBeGreaterThan(2);
  });

  it("reads the plan as sets, meals and numbers", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const reply = await tool<{ plan: { version: number; workoutDays: Array<{ weekday: string; exercises: Array<{ name: string; sets: Array<{ sets: number; reps: number; load: string }> }> }>; meals: Array<{ foods: Array<{ kcal: number; serving: string }> }> } }>(
      "get_active_plans", { relationshipId: rohan });
    const { plan } = reply.data;
    expect(plan.workoutDays[0]).toMatchObject({ weekday: "Mon", exercises: expect.arrayContaining([expect.objectContaining({ name: "Bench press (barbell)" })]) });
    expect(plan.workoutDays[0]!.exercises[0]!.sets).toEqual([
      { sets: 3, reps: 8, load: "40 kg", rpe: null, restSeconds: 90, note: null },
    ]);
    expect(plan.meals[0]!.foods[0]).toMatchObject({ kcal: 218 });
    expect(reply.text).not.toMatch(/Scaled|sourceFood|sourceExercise/);

    const kavya = await relationshipOf("kavya.ended@demo.fitbud.test");
    expect((await tool("get_active_plans", { relationshipId: kavya })).isError).toBe(false);
  });

  it("returns onboarding under the pinned form's questions, without contact answers", async () => {
    const sneha = await relationshipOf("sneha.review@demo.fitbud.test");
    const [response] = await db.select().from(onboardingFormResponses).where(eq(onboardingFormResponses.coachingRelationshipId, sneha));
    const [pinned] = await db.select().from(onboardingFormVersions).where(eq(onboardingFormVersions.id, response!.onboardingFormVersionId));
    // The trainer's own form asks for contact details, and then the form moves on.
    const fields = [
      { id: "injuries", label: "Injuries or pain", required: false, type: "long_text" },
      { id: "days", label: "Days you can train", required: false, type: "multiple_choice", options: [{ id: "d1", label: "Mon" }, { id: "d2", label: "Wed" }] },
      { id: "wa", label: "WhatsApp number", required: false, type: "short_text" },
      { id: "home", label: "Home address", required: false, type: "short_text" },
    ];
    const answered = createId();
    await db.insert(onboardingFormVersions).values([
      { ...pinned!, id: answered, version: 98, createdAt: NOW, schemaJson: JSON.stringify({ fields }) },
      { ...pinned!, id: createId(), version: 99, createdAt: NOW, schemaJson: JSON.stringify({ fields: [{ ...fields[0], label: "Newer wording" }] }) },
    ]);
    await db.update(onboardingFormResponses)
      .set({ onboardingFormVersionId: answered, answersJson: JSON.stringify({ injuries: "Left knee. Physio is on 98765 43210", days: ["d1", "d2"], wa: "+919000000099", home: "14 MG Road, Pune" }) })
      .where(eq(onboardingFormResponses.id, response!.id));

    const reply = await tool("get_onboarding_summary", { relationshipId: sneha });
    expect(reply.data).toMatchObject({
      client: { name: "Sneha" },
      answers: [
        { question: "Injuries or pain", answer: "Left knee. Physio is on [phone hidden]" },
        { question: "Days you can train", answer: "Mon, Wed" },
      ],
      contactAnswersLeftOut: 2,
    });
    expect(reply.text).not.toMatch(/MG Road|9000000099|Newer wording/);
  });

  it("lists the trainer's notes, private ones marked", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const notes = await tool<{ notes: Array<{ visibility: string; note: string }> }>("list_client_notes", { relationshipId: rohan });
    expect(new Set(notes.data.notes.map((n) => n.visibility))).toEqual(new Set(["Private", "Visible to client"]));
  });
});

describe("whose clients", () => {
  /** Every tool that names a client, with valid other arguments. */
  const clientTools = MCP_TOOLS.filter((t) => "relationshipId" in t.input.shape).map((t) => t.name);
  const extra: Record<string, Record<string, unknown>> = {
    list_client_activity: { type: "workout" },
    get_client_progress: { metrics: ["weight"] },
  };

  it("answers the same for another trainer's client and one that does not exist", async () => {
    const theirs = await relationshipOf("lakshmi.foods@demo.fitbud.test");
    const reads = clientTools.filter((name) => MCP_TOOLS.find((t) => t.name === name)!.access === "read");
    expect(reads.length).toBeGreaterThanOrEqual(13);
    for (const name of reads) {
      const foreign = await tool(name, { relationshipId: theirs, ...extra[name] });
      const unknown = await tool(name, { relationshipId: "00000000-0000-4000-8000-000000000000", ...extra[name] });
      expect([foreign.isError, foreign.text], name).toEqual([true, "Client not found."]);
      expect(unknown.text, name).toBe(foreign.text);
      // The same call works for the trainer who owns the client.
      expect((await tool(name, { relationshipId: theirs, ...extra[name] }, priya.token)).isError, name).toBe(false);
    }
    const [theirCheckin] = await db.select().from(checkins).where(eq(checkins.coachingRelationshipId, theirs));
    const foreignCheckin = await tool("get_checkin_review_context", { checkinId: theirCheckin!.id });
    const unknownCheckin = await tool("get_checkin_review_context", { checkinId: "00000000-0000-4000-8000-000000000000" });
    expect(foreignCheckin.text).toBe("Check-in not found.");
    expect(unknownCheckin.text).toBe(foreignCheckin.text);

    const audit = await db.select().from(trainerMcpAudit).where(and(eq(trainerMcpAudit.trainerUserId, rahul.userId), eq(trainerMcpAudit.outcome, "denied")));
    expect(audit.length).toBe(reads.length * 2 + 2);
    // Someone else's client id is not written into this trainer's log.
    expect(audit.every((row) => row.relationshipId === null)).toBe(true);
  });

  it("keeps a coach who is also a client on their coaching side", async () => {
    // Karan is Priya's client and a trainer too: his connection must not reach his own client record.
    const karan = await connectDemoTrainer(env, "karan.dual@demo.fitbud.test");
    const own = await relationshipOf("karan.dual@demo.fitbud.test");
    expect((await tool("get_client_workspace", { relationshipId: own }, karan.token)).text).toBe("Client not found.");
  });

  it("still reads an ended client", async () => {
    const kavya = await relationshipOf("kavya.ended@demo.fitbud.test");
    for (const name of ["get_client_workspace", "list_client_history", "list_client_notes", "list_client_checkins"]) {
      expect((await tool(name, { relationshipId: kavya })).isError, name).toBe(false);
    }
  });
});

describe("what leaves FitBud", () => {
  it("puts no name or email in a page marker, which anyone can decode", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const roster = await db
      .select({ name: traineeProfiles.displayName })
      .from(coachingRelationships)
      .innerJoin(traineeProfiles, eq(traineeProfiles.userId, coachingRelationships.traineeUserId))
      .where(eq(coachingRelationships.trainerUserId, rahul.userId));
    const words = roster.flatMap(({ name }) => name!.toLowerCase().split(" ")).filter((word) => word.length > 2);
    expect(words).toContain("mehta");
    const paged = MCP_TOOLS.filter((t) => "cursor" in t.input.shape);
    expect(paged.length).toBeGreaterThanOrEqual(7);
    for (const { name, input } of paged) {
      let cursor: string | null = null;
      for (let page = 0; page < 12; page += 1) {
        const args = { limit: 1, ...("relationshipId" in input.shape ? { relationshipId: rohan } : {}), ...(name === "list_client_activity" ? { type: "meal" } : {}) };
        const reply: { data: Page } = await tool<Page>(name, cursor ? { ...args, cursor } : args);
        cursor = reply.data.nextCursor;
        if (!cursor) break;
        const plain = Buffer.from(cursor, "base64url").toString().toLowerCase();
        expect(plain, name).not.toContain("@");
        for (const word of words) expect(plain, name).not.toContain(word);
      }
    }
  });

  it("has no contact detail, account id, photo or raw timestamp in any read, for any client", async () => {
    const roster = await db
      .select({ id: coachingRelationships.id, userId: coachingRelationships.traineeUserId })
      .from(coachingRelationships)
      .where(eq(coachingRelationships.trainerUserId, rahul.userId));
    const replies: string[] = [];
    for (const name of ["whoami", "list_needs_you", "list_clients", "list_activity_feed", "list_coach_asks", "list_checkin_inbox"]) {
      replies.push((await tool(name, name === "list_needs_you" ? { includeNoted: true, limit: 50 } : {})).text);
    }
    for (const { id } of roster) {
      for (const item of MCP_TOOLS) {
        if (item.access !== "read" || !("relationshipId" in item.input.shape)) continue;
        const args =
          item.name === "list_client_activity" ? { type: "meal" }
          : item.name === "get_client_progress" ? { metrics: ["weight", "waist"], range: "all" }
          : {};
        const reply = await tool(item.name, { relationshipId: id, ...args });
        expect(reply.isError, `${item.name}: ${reply.text.slice(0, 80)}`).toBe(false);
        replies.push(reply.text);
      }
      const inbox = await db.select({ id: checkins.id }).from(checkins).where(eq(checkins.coachingRelationshipId, id)).limit(1);
      if (inbox[0]) replies.push((await tool("get_checkin_review_context", { checkinId: inbox[0].id })).text);
    }
    const everything = replies.join("\n");
    expect(everything.length).toBeGreaterThan(100_000);
    expect(everything).not.toMatch(/demo\.fitbud\.test|@[a-z]+\.[a-z]/i);
    expect(everything).not.toMatch(/\+91|\+971|90000000\d\d/);
    expect(everything).not.toMatch(/whatsapp|dateOfBirth|gender|mediaAsset|objectKey|uploadUrl|downloadUrl|\/files\//i);
    expect(everything).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);
    for (const { userId } of roster) expect(everything).not.toContain(userId);
    expect(everything).not.toContain(rahul.userId);
  }, 60_000);
});

describe("compact reads (AI-MCP-V2-5)", () => {
  it("searches libraries, lists templates and invitations without contact fields", async () => {
    const library = await tool<{
      exercises?: Array<{ id: string; name: string; ownership: string }>;
      foods?: Array<{ id: string; name: string }>;
    }>("search_library", { kind: "both", query: "bench", limit: 10 });
    expect(library.isError).toBe(false);
    expect(library.text).not.toMatch(/mediaAsset|downloadUrl|uploadUrl|objectKey/i);

    const templates = await tool<{
      templates: Array<{ id: string; title: string; templateType: string }>;
    }>("get_templates", { limit: 10 });
    expect(templates.isError).toBe(false);
    expect(templates.data.templates.length).toBeGreaterThan(0);

    const invites = await tool<{
      invitations: Array<{ invitationId: string; displayName: string; status: string }>;
    }>("list_invitations", { status: "pending", limit: 20 });
    expect(invites.isError).toBe(false);
    expect(invites.text).not.toMatch(/@|whatsapp|\+91|token/i);
    for (const row of invites.data.invitations) {
      expect(row).not.toHaveProperty("recipientEmail");
      expect(row).not.toHaveProperty("inviteUrl");
    }
  });

  it("returns a smaller plan summary than detail=full", async () => {
    const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
    const summary = await tool("get_client_plan", { relationshipId: rohan, detail: "summary" });
    const full = await tool("get_client_plan", { relationshipId: rohan, detail: "full" });
    expect(summary.isError).toBe(false);
    expect(full.isError).toBe(false);
    expect(summary.text.length).toBeLessThan(full.text.length);
  });

  it("hides search_library when libraries is off", async () => {
    const { MCP_CAPABILITIES_LOOK_ONLY } = await import("@fitbud/contracts");
    const token = (
      await mintToken(env, rahul.headers, "read", "No libraries", {
        ...MCP_CAPABILITIES_LOOK_ONLY,
        libraries: "off",
      })
    ).token;
    const { result } = await mcpCall(env, token, "tools/list");
    const names = (
      result as { tools: Array<{ name: string }> }
    ).tools.map((t) => t.name);
    expect(names).not.toContain("search_library");
    expect((await tool("search_library", { kind: "exercise" }, token)).text).toBe(
      "This connection cannot use that tool. Change its access in FitBud under Settings, AI connections.",
    );
  });
});

it("adds a fixed cost to the REST read behind it", async () => {
  const { installRoundTripCounter } = await import("../../test-support/query-count.js");
  const rohan = await relationshipOf("rohan.slipping@demo.fitbud.test");
  const counter = installRoundTripCounter(handle);
  try {
    // Warm the once-a-minute "last used" write, so it does not count below.
    await mcpTool(env, rahul.token, "whoami");
    counter.reset();
    await mcpTool(env, rahul.token, "whoami");
    const overhead = counter.trips.length;
    counter.reset();
    await mcpTool(env, rahul.token, "list_client_notes", { relationshipId: rohan });
    const mcpTrips = counter.trips.length;
    counter.reset();
    await rest(`/checkins/relationships/${rohan}/notes?limit=20`);
    const restTrips = counter.trips.length;
    // Token and switch in one, the two counters in one, and the audit row.
    expect(overhead).toBe(3);
    // The client roster on top; the session lookup REST needs is not repeated.
    expect(mcpTrips).toBeLessThanOrEqual(overhead + 1 + restTrips);
  } finally {
    setTestDbOverride(db);
  }
});
