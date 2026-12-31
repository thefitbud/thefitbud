import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { app } from "../index.js";
import { suggestedExerciseRank } from "./libraries.js";
import { setTestDbOverride } from "../db/client.js";
import type { Env } from "../types.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import {
  DEMO_TRAINER,
  DEMO_TRAINEE,
  describeTrips,
  installRoundTripCounter,
  loginHeaders,
  queryCountTestEnv,
} from "../test-support/query-count.js";
import { exerciseLibraryDetailResponseSchema } from "@fitbud/contracts";
import { encodeKeysetCursor } from "../lib/cursor.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import { DEMO_PASSWORD_PLAINTEXT } from "../seed/demo/spec.js";

function testEnv(): Env {
  return {
    DB: {
      prepare() {
        throw new Error("D1 should not be used when test DB override is set");
      },
      dump: async () => new ArrayBuffer(0),
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
    } as unknown as D1Database,
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    ENVIRONMENT: "local",
  };
}

async function trainerHeaders(email: string) {
  const login = await app.request(
    "/auth/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: email, password: DEMO_PASSWORD_PLAINTEXT }),
    },
    testEnv(),
  );
  expect(login.status).toBe(200);
  const body = (await login.json()) as { data: { token: string } };
  return {
    Authorization: `Bearer ${body.data.token}`,
    "x-fitbud-role": "trainer",
  };
}

describe("library search API (T08)", () => {
  let close: () => void = () => {};
  // Seeded once per file "as of now"; each test still gets its own copy.
  const referenceInstant = new Date().toISOString();

  beforeAll(async () => {
    await prepareDemoSeededDb(referenceInstant);
  }, 120_000);

  beforeEach(async () => {
    const handle = await createDemoSeededDb(referenceInstant);
    setTestDbOverride(handle.db);
    close = handle.close;
  }, 120_000);

  afterEach(() => {
    setTestDbOverride(null);
    close();
  });

  it("finds roti via FTS and Hindi alias; protein query does not match roti", async () => {
    const headers = await trainerHeaders("rahul.coach@demo.fitbud.test");
    const roti = await app.request(
      "/libraries/foods?q=roti",
      { headers },
      testEnv(),
    );
    expect(roti.status).toBe(200);
    const rotiBody = (await roti.json()) as {
      data: { items: Array<{ name: string }> };
    };
    expect(
      rotiBody.data.items.some((i) => /chapati|roti/i.test(i.name)),
    ).toBe(true);

    const hindi = await app.request(
      "/libraries/foods?q=" + encodeURIComponent("रोटी"),
      { headers },
      testEnv(),
    );
    expect(hindi.status).toBe(200);
    const hindiBody = (await hindi.json()) as {
      data: { items: Array<{ name: string }> };
    };
    expect(hindiBody.data.items.length).toBeGreaterThan(0);

    const protein = await app.request(
      "/libraries/foods?q=" + encodeURIComponent("प्रोटीन"),
      { headers },
      testEnv(),
    );
    const proteinBody = (await protein.json()) as {
      data: { items: Array<{ name: string }> };
    };
    expect(
      proteinBody.data.items.some((i) => /chapati|roti/i.test(i.name)),
    ).toBe(false);
  });

  it("a food search goes on page by page, best matches first, with no row twice", async () => {
    const headers = await trainerHeaders("rahul.coach@demo.fitbud.test");
    type Page = { data: { items: Array<{ id: string; name: string }>; nextCursor: string | null } };
    const read = async (query: string) => {
      const response = await app.request(`/libraries/foods?q=rice${query}`, { headers }, testEnv());
      expect(response.status).toBe(200);
      return ((await response.json()) as Page).data;
    };
    const whole = await read("&limit=100");
    expect(whole.items.length).toBeGreaterThan(20);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: Page["data"] = await read(
        `&limit=8${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      expect(page.items.length).toBeGreaterThan(0);
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && seen.length < whole.items.length);
    expect(pages).toBeGreaterThan(2);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.slice(0, whole.items.length)).toEqual(
      whole.items.slice(0, seen.length).map((item) => item.id),
    );
  });

  it("a food search ends: past the last match there is nothing more", async () => {
    const headers = await trainerHeaders("rahul.coach@demo.fitbud.test");
    const query = `/libraries/foods?q=roti&limit=100`;
    const first = await app.request(query, { headers }, testEnv());
    const { data } = (await first.json()) as { data: { items: unknown[]; nextCursor: null } };
    expect(data.items.length).toBeLessThan(100);
    expect(data.nextCursor).toBeNull();
    const past = encodeKeysetCursor(["match", String(data.items.length)], crypto.randomUUID());
    const after = await app.request(`${query}&cursor=${past}`, { headers }, testEnv());
    expect(after.status).toBe(200);
    expect(await after.json()).toMatchObject({ data: { items: [], nextCursor: null } });
  });

  it("binds the used exercises as one parameter (D1 allows 100 per statement)", () => {
    const ids = Array.from({ length: 50 }, (_, n) => `id-${n}`);
    const { params } = new SQLiteSyncDialect().sqlToQuery(suggestedExerciseRank(ids.join(",")));
    expect(params).toEqual([JSON.stringify(ids)]);
  });

  it("sort=suggested lists own, then used, then lettered names, across pages; search keeps name order", async () => {
    const headers = await trainerHeaders("rahul.coach@demo.fitbud.test");
    type Item = { id: string; name: string; ownership: string };
    const list = async (query: string) => {
      const response = await app.request(`/libraries/exercises${query}`, { headers }, testEnv());
      expect(response.status).toBe(200);
      return (await response.json()) as {
        data: { items: Item[]; nextCursor: string | null };
      };
    };
    const created = await app.request(
      "/libraries/exercises",
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Zz own carry" }),
      },
      testEnv(),
    );
    expect(created.status).toBe(201);

    const everything: Item[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(`?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      everything.push(...page.data.items);
      cursor = page.data.nextCursor;
    } while (cursor);
    const lastGlobal = everything.filter((item) => item.ownership === "global").at(-1)!;

    const suggested: Item[] = [];
    do {
      const page = await list(
        `?sort=suggested&used=${lastGlobal.id}&limit=7${
          cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""
        }`,
      );
      suggested.push(...page.data.items);
      cursor = page.data.nextCursor;
    } while (cursor);

    // Every exercise exactly once, however small the page.
    expect(suggested.map((item) => item.id).sort()).toEqual(
      everything.map((item) => item.id).sort(),
    );
    const own = suggested.filter((item) => item.ownership === "trainer");
    expect(suggested.slice(0, own.length)).toEqual(own);
    expect(suggested[own.length]!.id).toBe(lastGlobal.id);
    const rest = suggested.slice(own.length + 1);
    const firstOdd = rest.findIndex((item) => !/^[A-Za-z]/.test(item.name));
    expect(firstOdd).toBeGreaterThan(0);
    expect(rest.slice(firstOdd).every((item) => !/^[A-Za-z]/.test(item.name))).toBe(true);
    expect(everything[0]!.name).toMatch(/^[^A-Za-z]/);

    const searched = await list("?q=press&sort=suggested&limit=100");
    expect(searched.data.items).toEqual((await list("?q=press&limit=100")).data.items);
  });

  it("returns 403 for trainee creating trainer foods", async () => {
    const login = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "aarav.ontrack@demo.fitbud.test",
          password: DEMO_PASSWORD_PLAINTEXT,
        }),
      },
      testEnv(),
    );
    const token = ((await login.json()) as { data: { token: string } }).data.token;
    const response = await app.request(
      "/libraries/foods",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "Test",
          classification: "ingredient",
          basis: "per_100g",
          energyKcal: 100,
          servings: [{ label: "1 cup", unit: "cup", conversion: 1 }],
        }),
      },
      testEnv(),
    );
    expect(response.status).toBe(403);
  });
});

describe("exercise detail API (Z14-51)", () => {
  let handle: MemoryDbHandle;
  let env: Env;
  const referenceInstant = new Date().toISOString();
  const OTHER_TRAINER = "priya.coach@demo.fitbud.test";

  beforeAll(async () => {
    await prepareDemoSeededDb(referenceInstant);
  }, 120_000);

  beforeEach(async () => {
    handle = await createDemoSeededDb(referenceInstant);
    setTestDbOverride(handle.db);
    env = queryCountTestEnv();
  }, 120_000);

  afterEach(() => {
    setTestDbOverride(null);
    handle.close();
  });

  type Rel = { id: string; name: string; thumbnailUrl: string | null };
  type Detail = {
    item: { id: string; name: string };
    description: string | null;
    steps: string[];
    cues: string[];
    mistakes: string[];
    related: { easier: Rel[]; harder: Rel[]; swapFor: Rel[] };
  };

  async function createOwn(email: string, name: string): Promise<string> {
    const headers = await loginHeaders(email, "trainer", env);
    const res = await app.request(
      "/libraries/exercises",
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          instructions: null,
          primaryMuscles: ["quads"],
          secondaryMuscles: [],
          equipment: [],
          difficulty: "beginner",
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { id: string } }).data.id;
  }

  async function detail(email: string, id: string) {
    const headers = await loginHeaders(email, "trainer", env);
    return app.request(`/libraries/exercises/${id}`, { headers }, env);
  }

  const globalId = (name: string) =>
    String(
      handle.sqlite.exec(
        `SELECT id FROM exercise_library_items WHERE ownership = 'global' AND name = '${name}'`,
      )[0]!.values[0]![0],
    );

  function addInstruction(id: string, kind: string, position: number, text: string, lang = "en") {
    handle.sqlite.exec(
      `INSERT INTO exercise_library_instructions (id, exercise_library_item_id, kind, position, text, lang, provenance)
       VALUES ('${crypto.randomUUID()}', '${id}', '${kind}', ${position}, '${text}', '${lang}', 'test')`,
    );
  }

  function addRelation(id: string, related: string, kind: string) {
    handle.sqlite.exec(
      `INSERT INTO exercise_library_relations (exercise_library_item_id, related_exercise_id, kind, method, confidence)
       VALUES ('${id}', '${related}', '${kind}', 'test', 'high')`,
    );
  }

  /** A seeded global squat with hand-written coaching content and relations. */
  function prepareGlobalSquat(): string {
    const id = globalId("Back squat (barbell)");
    handle.sqlite.exec(`DELETE FROM exercise_library_instructions WHERE exercise_library_item_id = '${id}'`);
    handle.sqlite.exec(`DELETE FROM exercise_library_relations WHERE exercise_library_item_id = '${id}'`);
    ["Set the bar on your upper back.", "Brace and unrack.", "Sit down between your hips.", "Drive back up."].forEach(
      (t, i) => addInstruction(id, "step", i + 1, t),
    );
    ["Chest up", "Knees track toes", "Whole foot on the floor"].forEach((t, i) =>
      addInstruction(id, "cue", i + 1, t),
    );
    ["Heels lift", "Knees cave in", "Back rounds"].forEach((t, i) =>
      addInstruction(id, "mistake", i + 1, t),
    );
    addRelation(id, globalId("Box squat"), "regression");
    addRelation(id, globalId("Front squat (barbell)"), "progression");
    addRelation(id, globalId("Leg press"), "alternative");
    addRelation(id, globalId("Hack squat"), "gym_alternative");
    return id;
  }

  it("returns a seeded global exercise with steps, cues, mistakes and grouped related exercises", async () => {
    const id = prepareGlobalSquat();
    const res = await detail(DEMO_TRAINER, id);
    expect(res.status).toBe(200);
    const body = ((await res.json()) as { data: Detail }).data;
    exerciseLibraryDetailResponseSchema.parse(body);
    expect(body.item.id).toBe(id);
    expect(body.steps).toHaveLength(4);
    expect(body.cues).toHaveLength(3);
    expect(body.mistakes).toHaveLength(3);
    expect(body.related.easier.map((r) => r.name)).toEqual(["Box squat"]);
    expect(body.related.harder.map((r) => r.name)).toEqual(["Front squat (barbell)"]);
    expect(body.related.swapFor.map((r) => r.name)).toEqual(["Hack squat", "Leg press"]);
    for (const rel of [...body.related.easier, ...body.related.harder, ...body.related.swapFor]) {
      if (rel.thumbnailUrl) {
        expect(rel.thumbnailUrl).toMatch(
          /^\/library\/exercise-media\/[0-9a-f-]{36}\?exp=\d+&sig=[0-9a-f]+&k=[^&]+$/,
        );
      }
    }
    expect(JSON.stringify(body)).not.toContain("storage");
  });

  it("lists an exercise with 14 muscles and a food with 14 servings, cut to the contract's 12", async () => {
    // As in the full starter library: "Tire Flip" names 14 muscles, a honeydew has 14 servings.
    const exerciseId = globalId("Back squat (barbell)");
    const muscles = Array.from({ length: 14 }, (_, n) => `muscle ${n + 1}`);
    handle.sqlite.exec(
      `UPDATE exercise_library_items SET secondary_muscles_json = '${JSON.stringify(muscles)}' WHERE id = '${exerciseId}'`,
    );
    const [food] = handle.sqlite.exec(
      "SELECT id, name FROM food_library_items WHERE ownership = 'global' AND status = 'active' ORDER BY name LIMIT 1",
    );
    const [foodId, foodName] = food!.values[0]!.map(String) as [string, string];
    const usual = crypto.randomUUID();
    handle.sqlite.exec(`DELETE FROM food_library_servings WHERE food_library_item_id = '${foodId}'`);
    for (let n = 1; n <= 14; n += 1) {
      handle.sqlite.exec(
        `INSERT INTO food_library_servings (id, food_library_item_id, label, unit, conversion_scaled, sort_order, created_at, updated_at)
         VALUES ('${n === 14 ? usual : crypto.randomUUID()}', '${foodId}', 'Size ${n}', 'piece', ${n * 1000}, ${n}, '${referenceInstant}', '${referenceInstant}')`,
      );
    }
    handle.sqlite.exec(
      `UPDATE food_library_items SET default_serving_id = '${usual}' WHERE id = '${foodId}'`,
    );

    const headers = await loginHeaders(DEMO_TRAINER, "trainer", env);
    const exercises = await app.request(
      `/libraries/exercises?q=${encodeURIComponent("Back squat (barbell)")}`,
      { headers },
      env,
    );
    expect(exercises.status).toBe(200);
    const listed = (await exercises.json()) as {
      data: { items: Array<{ id: string; secondaryMuscles: string[] }> };
    };
    expect(listed.data.items.find((item) => item.id === exerciseId)?.secondaryMuscles).toEqual(
      muscles.slice(0, 12),
    );

    const foods = await app.request(
      `/libraries/foods?limit=100&q=${encodeURIComponent(foodName)}`,
      { headers },
      env,
    );
    expect(foods.status).toBe(200);
    const { data } = (await foods.json()) as {
      data: { items: Array<{ id: string; servings: Array<{ id: string; label: string }> }> };
    };
    const servings = data.items.find((item) => item.id === foodId)!.servings;
    expect(servings).toHaveLength(12);
    // The usual serving stays, though it came last.
    expect(servings.at(-1)?.id).toBe(usual);
  });

  async function alternatives(email: string, id: string) {
    const headers = await loginHeaders(email, "trainer", env);
    return app.request(`/libraries/exercises/${id}/alternatives`, { headers }, env);
  }

  type Alt = { id: string; name: string; equipment: string[]; ownership: string };

  it("lists other exercises with the same movement pattern, with equipment, never itself", async () => {
    const id = globalId("Back squat (barbell)");
    const code = String(
      handle.sqlite.exec(`SELECT movement_pattern_code FROM exercise_library_items WHERE id = '${id}'`)[0]!
        .values[0]![0],
    );
    expect(code).not.toBe("null");
    const res = await alternatives(DEMO_TRAINER, id);
    expect(res.status).toBe(200);
    const body = ((await res.json()) as { data: { items: Alt[] } }).data;
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.map((i) => i.id)).not.toContain(id);
    const samePattern = new Set(
      (
        handle.sqlite.exec(
          `SELECT id FROM exercise_library_items WHERE movement_pattern_code = '${code}'`,
        )[0]?.values ?? []
      ).map((row) => String(row[0])),
    );
    for (const item of body.items) {
      expect(samePattern.has(item.id), item.name).toBe(true);
      expect(Array.isArray(item.equipment)).toBe(true);
    }
    // Same equipment as the exercise first, then by name within each group.
    const own = (
      handle.sqlite.exec(`SELECT equipment_json FROM exercise_library_items WHERE id = '${id}'`)[0]!
        .values[0]![0] as string
    ).toString();
    const ownKit = [...(JSON.parse(own) as string[])].sort().join("|");
    const kit = (i: Alt) => [...i.equipment].sort().join("|") === ownKit;
    const flags = body.items.map(kit);
    expect(flags).toEqual([...flags].sort((a, b) => Number(b) - Number(a)));
    for (const same of [true, false]) {
      const names = body.items.filter((i) => kit(i) === same).map((i) => i.name);
      expect(names).toEqual([...names].sort());
    }
  });

  it("is empty for an exercise with no movement pattern, and 404s someone else's or an unknown exercise", async () => {
    const own = await createOwn(DEMO_TRAINER, "Sled drag (own)");
    const none = await alternatives(DEMO_TRAINER, own);
    expect(none.status).toBe(200);
    expect(((await none.json()) as { data: { items: Alt[] } }).data.items).toEqual([]);

    const theirs = await createOwn(OTHER_TRAINER, "Priya private press");
    const other = await alternatives(DEMO_TRAINER, theirs);
    expect(other.status).toBe(404);
    const text = await other.text();
    expect(text).not.toContain("Priya");
    expect((await alternatives(DEMO_TRAINER, "00000000-0000-4000-8000-0000000000ff")).status).toBe(404);
  });

  it("leaves out archived exercises and other trainers' own exercises", async () => {
    const id = globalId("Back squat (barbell)");
    const code = String(
      handle.sqlite.exec(`SELECT movement_pattern_code FROM exercise_library_items WHERE id = '${id}'`)[0]!
        .values[0]![0],
    );
    const theirs = await createOwn(OTHER_TRAINER, "Priya private squat");
    handle.sqlite.exec(
      `UPDATE exercise_library_items SET movement_pattern_code = '${code}' WHERE id = '${theirs}'`,
    );
    const archived = globalId("Box squat");
    handle.sqlite.exec(
      `UPDATE exercise_library_items SET status = 'archived' WHERE id = '${archived}'`,
    );
    const res = await alternatives(DEMO_TRAINER, id);
    const ids = ((await res.json()) as { data: { items: Alt[] } }).data.items.map((i) => i.id);
    expect(ids).not.toContain(theirs);
    expect(ids).not.toContain(archived);
  });

  it("returns empty arrays for an own exercise with no instructions or relations", async () => {
    const id = await createOwn(DEMO_TRAINER, "Sled drag (own)");
    const res = await detail(DEMO_TRAINER, id);
    expect(res.status).toBe(200);
    const body = ((await res.json()) as { data: Detail }).data;
    expect(body.item.name).toBe("Sled drag (own)");
    expect(body.steps).toEqual([]);
    expect(body.cues).toEqual([]);
    expect(body.mistakes).toEqual([]);
    expect(body.related).toEqual({ easier: [], harder: [], swapFor: [] });
  });

  it("404s another trainer's exercise, an unknown id and an archived own exercise with static text", async () => {
    const theirs = await createOwn(OTHER_TRAINER, "Priya private press");
    const res = await detail(DEMO_TRAINER, theirs);
    expect(res.status).toBe(404);
    const text = await res.text();
    const parsed = JSON.parse(text) as { error: { code: string; message: string } };
    expect(parsed.error.code).toBe("EXERCISE_LIBRARY_ITEM_NOT_FOUND");
    expect(parsed.error.message).toBe("Exercise library item not found.");
    expect(text).not.toContain(theirs);
    expect(text).not.toContain("Priya");

    const unknown = await detail(DEMO_TRAINER, "00000000-0000-4000-8000-0000000000ff");
    expect(unknown.status).toBe(404);

    const mine = await createOwn(DEMO_TRAINER, "Archived own");
    const headers = await loginHeaders(DEMO_TRAINER, "trainer", env);
    await app.request(`/libraries/exercises/${mine}`, { method: "DELETE", headers }, env);
    expect((await detail(DEMO_TRAINER, mine)).status).toBe(404);
  });

  it("401 when unauthenticated and 403 for a trainee", async () => {
    const id = globalId("Back squat (barbell)");
    expect((await app.request(`/libraries/exercises/${id}`, {}, env)).status).toBe(401);
    const trainee = await loginHeaders(DEMO_TRAINEE, "trainee", env);
    expect(
      (await app.request(`/libraries/exercises/${id}`, { headers: trainee }, env)).status,
    ).toBe(403);
  });

  it("orders by position, ignores other languages, groups, dedupes and leaves out private and archived related", async () => {
    const main = await createOwn(DEMO_TRAINER, "Main lift");
    const zeta = await createOwn(DEMO_TRAINER, "Zeta regression");
    const bravo = await createOwn(DEMO_TRAINER, "Bravo progression");
    const charlie = await createOwn(DEMO_TRAINER, "Charlie swap");
    const alpha = await createOwn(DEMO_TRAINER, "Alpha swap");
    const gone = await createOwn(DEMO_TRAINER, "Archived progression");
    const priyas = await createOwn(OTHER_TRAINER, "Priya private swap");
    const headers = await loginHeaders(DEMO_TRAINER, "trainer", env);
    await app.request(`/libraries/exercises/${gone}`, { method: "DELETE", headers }, env);
    const globalBarbell = globalId("Leg press");

    addInstruction(main, "step", 2, "Second step");
    addInstruction(main, "step", 1, "First step");
    addInstruction(main, "step", 1, "Pehla kadam", "hi");
    addInstruction(main, "cue", 1, "Chest up");
    addInstruction(main, "mistake", 1, "Knees cave in");
    addRelation(main, zeta, "regression");
    addRelation(main, bravo, "progression");
    addRelation(main, gone, "progression");
    addRelation(main, charlie, "alternative");
    addRelation(main, charlie, "home_alternative");
    addRelation(main, alpha, "gym_alternative");
    addRelation(main, priyas, "alternative");
    addRelation(main, globalBarbell, "alternative");

    const res = await detail(DEMO_TRAINER, main);
    expect(res.status).toBe(200);
    const body = ((await res.json()) as { data: Detail }).data;
    expect(body.steps).toEqual(["First step", "Second step"]);
    expect(body.cues).toEqual(["Chest up"]);
    expect(body.mistakes).toEqual(["Knees cave in"]);
    expect(body.related.easier.map((r) => r.name)).toEqual(["Zeta regression"]);
    expect(body.related.harder.map((r) => r.name)).toEqual(["Bravo progression"]);
    expect(body.related.swapFor.map((r) => r.name)).toEqual([
      "Alpha swap",
      "Charlie swap",
      "Leg press",
    ]);
    expect(JSON.stringify(body)).not.toContain("Priya private swap");
    expect(JSON.stringify(body)).not.toContain("Archived progression");
  });

  it("returns the description of a global exercise, trimmed, and null when blank", async () => {
    const id = globalId("Back squat (barbell)");
    handle.sqlite.exec(
      `UPDATE exercise_library_items SET description = '  A compound strength exercise using a barbell.  ' WHERE id = '${id}'`,
    );
    const body = ((await (await detail(DEMO_TRAINER, id)).json()) as { data: Detail }).data;
    exerciseLibraryDetailResponseSchema.parse(body);
    expect(body.description).toBe("A compound strength exercise using a barbell.");
    expect(body.item.id).toBe(id);

    handle.sqlite.exec(`UPDATE exercise_library_items SET description = '   ' WHERE id = '${id}'`);
    const blank = ((await (await detail(DEMO_TRAINER, id)).json()) as { data: Detail }).data;
    expect(blank.description).toBeNull();
  });

  it("returns a null description for a trainer-owned exercise", async () => {
    const id = await createOwn(DEMO_TRAINER, "Own no description");
    const body = ((await (await detail(DEMO_TRAINER, id)).json()) as { data: Detail }).data;
    expect(body.description).toBeNull();
  });

  it("uses one query per table however many related exercises there are", async () => {
    const counter = installRoundTripCounter(handle);
    const run = async (id: string) => {
      const headers = await loginHeaders(DEMO_TRAINER, "trainer", env);
      counter.reset();
      const res = await app.request(`/libraries/exercises/${id}`, { headers }, env);
      expect(res.status).toBe(200);
      return [...counter.trips];
    };
    const bare = await run(await createOwn(DEMO_TRAINER, "Bare own"));
    const rich = await run(prepareGlobalSquat());
    const count = (trips: typeof rich, table: string) =>
      trips.filter((t) => t.sql.some((s) => s.includes(table))).length;
    expect(count(rich, "exercise_library_instructions"), describeTrips(rich)).toBe(1);
    expect(count(rich, "exercise_library_relations"), describeTrips(rich)).toBe(1);
    expect(count(rich, "exercise_library_media"), describeTrips(rich)).toBe(1);
    const itemSelects = (trips: typeof rich) =>
      trips.filter((t) => t.sql.some((q) => /^select .* from "exercise_library_items"/i.test(q))).length;
    expect(itemSelects(rich), describeTrips(rich)).toBe(1);
    expect(rich.length, describeTrips(rich)).toBe(bare.length);
  });
});
