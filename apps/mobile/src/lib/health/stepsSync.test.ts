import { afterEach, describe, expect, it, vi } from "vitest";
import { setErrorReporter } from "../reportError";
import { recentDayWindows, stepsDaysToRead, windowContaining } from "./dayWindows";
import { runStepsSync, type StepsSyncInput } from "./stepsSync";
import { createStepsServer, fakeProvider, memoryFlag, memoryLastSynced, TRAINEE_TOKEN, type FakeProviderScript } from "./testSupport";

// 01:30 on Thu 12 Nov in India, still Wed 11 Nov in UTC.
const NOW = new Date("2026-11-11T20:00:00.000Z");
const IST = "Asia/Kolkata";
const IST_WEEK = ["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12"];

function setup(
  script: FakeProviderScript,
  opts: { asked?: boolean; failDates?: string[]; relationship?: "active" | "ended" | "missing"; trigger?: "auto" | "user"; timeZone?: string; now?: Date; lastSynced?: string } = {},
) {
  const server = createStepsServer({ failDates: opts.failDates, relationship: opts.relationship });
  const fake = fakeProvider(script);
  const memory = memoryFlag(opts.asked ?? false);
  const lastSynced = memoryLastSynced(opts.lastSynced);
  const input: StepsSyncInput = {
    provider: fake.provider,
    api: server.api,
    timeZone: opts.timeZone ?? IST,
    now: () => opts.now ?? NOW,
    memory,
    lastSynced,
    trigger: opts.trigger ?? "auto",
  };
  return { server, fake, memory, lastSynced, run: () => runStepsSync(input) };
}

afterEach(() => {
  setErrorReporter(null);
  vi.restoreAllMocks();
});

describe("runStepsSync permission states", () => {
  it("asks once on the first automatic run, then reads and saves the last 30 days", async () => {
    const days = recentDayWindows(IST, NOW, 30).map((w) => w.localDate);
    expect([days[0], days[29]]).toEqual(["2026-10-14", "2026-11-12"]);
    const totals = Object.fromEntries(days.map((d, i) => [d, 100 * (i + 1)]));
    const { run, fake, memory, server } = setup({ permission: (asked) => (asked ? "denied" : "not_requested"), afterPrompt: "granted", totals });

    const result = await run();

    expect(fake.calls.prompts).toBe(1);
    expect(memory.asked).toBe(true);
    expect(result).toEqual({ kind: "synced", syncedAt: NOW.toISOString(), savedDays: 30 });
    expect([...server.days.keys()].sort()).toEqual(days);
    // Today is still sent first.
    expect(server.requests[0]?.localDate).toBe("2026-11-12");
    expect(server.days.get("2026-11-12")).toEqual({ localDate: "2026-11-12", steps: 3000, source: "health_connect", syncedAt: NOW.toISOString() });
  });

  it("does not ask again after a denial; the run reports denied and saves nothing", async () => {
    const { run, fake, server } = setup({ permission: (asked) => (asked ? "denied" : "not_requested"), afterPrompt: "denied", totals: { "2026-11-12": 500 } });

    expect(await run()).toEqual({ kind: "denied" });
    expect(await run()).toEqual({ kind: "denied" });
    expect(fake.calls.prompts).toBe(1);
    expect(fake.calls.reads).toHaveLength(0);
    // Nothing saved, so GET /me/steps/today stays null and the chip shows "Set up steps".
    expect(server.requests).toHaveLength(0);
  });

  it("an automatic run never prompts when the app already asked", async () => {
    const { run, fake } = setup({ permission: () => "not_requested" }, { asked: true });
    expect(await run()).toEqual({ kind: "not_requested" });
    expect(fake.calls.prompts).toBe(0);
  });

  it("a user-started run (setup screen) asks again after a denial", async () => {
    const { run, fake, server } = setup(
      { permission: (asked) => (asked ? "denied" : "not_requested"), afterPrompt: "granted", totals: { "2026-11-12": 4200 } },
      { asked: true, trigger: "user" },
    );
    expect(await run()).toMatchObject({ kind: "synced", savedDays: 1 });
    expect(fake.calls.prompts).toBe(1);
    expect(server.days.get("2026-11-12")?.steps).toBe(4200);
  });

  it("an already granted permission syncs without a prompt", async () => {
    const { run, fake } = setup({ permission: () => "granted", totals: { "2026-11-12": 10 } });
    expect(await run()).toMatchObject({ kind: "synced" });
    expect(fake.calls.prompts).toBe(0);
  });

  it.each(["unavailable", "not_installed", "needs_update"] as const)(
    "stops before asking when the store is %s",
    async (availability) => {
      const { run, fake, server, memory } = setup({ availability });
      expect(await run()).toEqual({ kind: availability });
      expect(fake.calls.prompts).toBe(0);
      expect(memory.asked).toBe(false);
      expect(server.requests).toHaveLength(0);
    },
  );

  it("HealthKit after a prompt (answer hidden) with no samples saves nothing", async () => {
    const { run, server } = setup({ source: "apple_health", permission: () => "not_requested", afterPrompt: "requested", totals: {} });
    expect(await run()).toEqual({ kind: "no_data" });
    expect(server.requests).toHaveLength(0);
  });

  it("a native failure while checking permission is reported with a code, not a guess", async () => {
    const reports: { where: string; name: string; message: string }[] = [];
    setErrorReporter((where, err) => reports.push({ where, name: err.name, message: err.message }));
    const { run, fake } = setup({});
    fake.provider.permission = async () => {
      throw new Error("module missing");
    };
    expect(await run()).toEqual({ kind: "error", code: "STEPS-NATIVE" });
    expect(reports).toEqual([{ where: "steps.sync.native", name: "Error", message: "module missing" }]);
  });

  it("an automatic run prompts when HealthKit says it should, even with the app's flag set", async () => {
    // The keychain flag survives a reinstall; HealthKit then asks afresh.
    const { run, fake } = setup(
      { source: "apple_health", permission: () => "not_requested", afterPrompt: "requested", totals: { "2026-11-12": 900 } },
      { asked: true },
    );
    expect(await run()).toMatchObject({ kind: "synced", savedDays: 1 });
    expect(fake.calls.prompts).toBe(1);
  });

  it("a read failure returns STEPS-READ and saves nothing", async () => {
    const reports: string[] = [];
    setErrorReporter((where) => reports.push(where));
    const { run, server } = setup({ readError: new Error("read failed") });
    expect(await run()).toEqual({ kind: "error", code: "STEPS-READ" });
    expect(reports).toEqual(["steps.sync.read"]);
    expect(server.requests).toHaveLength(0);
  });
});

describe("runStepsSync upserts", () => {
  it("saves one PUT per day with data, today first, all with the same syncedAt and source", async () => {
    const { run, server } = setup({ source: "apple_health", permission: () => "requested", totals: { "2026-11-08": 6500, "2026-11-10": 0, "2026-11-12": 1200 } });

    expect(await run()).toEqual({ kind: "synced", syncedAt: NOW.toISOString(), savedDays: 3 });
    expect(server.requests.map((r) => r.localDate)).toEqual(["2026-11-12", "2026-11-10", "2026-11-08"]);
    for (const request of server.requests) {
      expect(request.auth).toBe(`Bearer ${TRAINEE_TOKEN}`);
      expect(request.body).toEqual(expect.objectContaining({ source: "apple_health", syncedAt: NOW.toISOString() }));
    }
  });

  it("days without data are skipped; today is saved as 0 only when access is certain", async () => {
    const granted = setup({ permission: () => "granted", totals: { "2026-11-09": 3000 } });
    await granted.run();
    expect(granted.server.requests.map((r) => [r.localDate, (r.body as { steps: number }).steps])).toEqual([
      ["2026-11-12", 0],
      ["2026-11-09", 3000],
    ]);

    const hidden = setup({ source: "apple_health", permission: () => "requested", totals: { "2026-11-09": 3000 } });
    await hidden.run();
    // HealthKit hides the answer, but steps on another day prove access.
    expect(hidden.server.requests.map((r) => [r.localDate, (r.body as { steps: number }).steps])).toEqual([
      ["2026-11-12", 0],
      ["2026-11-09", 3000],
    ]);
  });

  it("a total the server would reject (over the daily maximum) is skipped, not clamped", async () => {
    const { run, server } = setup({ permission: () => "granted", totals: { "2026-11-11": 250000, "2026-11-12": 900 } });
    expect(await run()).toMatchObject({ kind: "synced", savedDays: 1 });
    expect(server.requests.map((r) => r.localDate)).toEqual(["2026-11-12"]);
  });

  it("a failed day does not stop the others, and the run reports STEPS-SAVE", async () => {
    const reports: string[] = [];
    setErrorReporter((where) => reports.push(where));
    const { run, server } = setup({ permission: () => "granted", totals: { "2026-11-10": 100, "2026-11-11": 200, "2026-11-12": 300 } }, { failDates: ["2026-11-11"] });
    expect(await run()).toEqual({ kind: "error", code: "STEPS-SAVE" });
    expect(reports).toEqual(["steps.sync.save"]);
    expect([...server.days.keys()].sort()).toEqual(["2026-11-10", "2026-11-12"]);
  });

  it.each([
    { relationship: "ended" as const, status: 409 },
    { relationship: "missing" as const, status: 404 },
  ])("a $relationship relationship ($status) stops at the first PUT, is not an error and is not reported", async ({ relationship }) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const reports: string[] = [];
    setErrorReporter((where) => reports.push(where));
    const { run, server } = setup(
      { permission: () => "granted", totals: { "2026-11-10": 100, "2026-11-11": 200, "2026-11-12": 300 } },
      { relationship },
    );
    expect(await run()).toEqual({ kind: "ended" });
    expect(server.requests.map((r) => r.localDate)).toEqual(["2026-11-12"]);
    expect(server.days.size).toBe(0);
    expect(warn).not.toHaveBeenCalled();
    expect(reports).toEqual([]);
  });

  it("a repeated sync is idempotent and a later reading replaces the stored total", async () => {
    const server = createStepsServer();
    const totals: Record<string, number> = { "2026-11-12": 1000 };
    const fake = fakeProvider({ permission: () => "granted", totals });
    let now = NOW;
    const input: StepsSyncInput = { provider: fake.provider, api: server.api, timeZone: IST, now: () => now, memory: memoryFlag(true), lastSynced: memoryLastSynced(), trigger: "auto" };

    await runStepsSync(input);
    await runStepsSync(input);
    expect(server.days.get("2026-11-12")?.steps).toBe(1000);

    totals["2026-11-12"] = 2500;
    now = new Date(NOW.getTime() + 60 * 60 * 1000);
    await runStepsSync(input);
    expect(server.days.get("2026-11-12")).toMatchObject({ steps: 2500, syncedAt: now.toISOString() });
  });
});

describe("how far back a sync reads (D-MFX1-27)", () => {
  // Today is Thu 12 Nov in India.
  it.each([
    { name: "no date remembered", last: undefined, days: 30, from: "2026-10-14" },
    { name: "synced earlier today", last: "2026-11-12", days: 7, from: "2026-11-06" },
    { name: "synced yesterday", last: "2026-11-11", days: 7, from: "2026-11-06" },
    { name: "synced 6 days ago", last: "2026-11-06", days: 7, from: "2026-11-06" },
    { name: "synced 7 days ago", last: "2026-11-05", days: 8, from: "2026-11-05" },
    { name: "synced 12 days ago", last: "2026-10-31", days: 13, from: "2026-10-31" },
    { name: "synced 60 days ago", last: "2026-09-13", days: 30, from: "2026-10-14" },
  ])("$name: reads $days days", async ({ last, days, from }) => {
    const { run, fake, lastSynced } = setup({ permission: () => "granted", totals: { "2026-11-12": 50 } }, { lastSynced: last });
    expect(await run()).toMatchObject({ kind: "synced" });
    const windows = fake.calls.reads[0]!;
    expect(windows).toHaveLength(days);
    expect(windows[0]!.localDate).toBe(from);
    expect(windows.at(-1)!.localDate).toBe("2026-11-12");
    // Local date, not the UTC one.
    expect(lastSynced.date).toBe("2026-11-12");
  });

  it("a date ahead of today (the trainee moved time zone) still reads seven days", () => {
    expect(stepsDaysToRead("2026-11-13", "2026-11-12")).toBe(7);
  });

  it("a day that fails to save keeps the old date, and the next run fills the gap", async () => {
    setErrorReporter(() => undefined);
    const totals = { "2026-11-02": 6100, "2026-11-12": 300 };
    const failed = setup({ permission: () => "granted", totals }, { lastSynced: "2026-10-31", failDates: ["2026-11-02"] });
    expect(await failed.run()).toEqual({ kind: "error", code: "STEPS-SAVE" });
    expect(failed.lastSynced.date).toBe("2026-10-31");

    const next = setup({ permission: () => "granted", totals }, { lastSynced: failed.lastSynced.date! });
    expect(await next.run()).toMatchObject({ kind: "synced", savedDays: 2 });
    expect(next.server.days.get("2026-11-02")?.steps).toBe(6100);
    expect(next.lastSynced.date).toBe("2026-11-12");
  });

  it.each<[string, FakeProviderScript, "active" | "ended"]>([
    ["a failed read", { readError: new Error("read failed") }, "active"],
    ["a denial", { permission: () => "denied" }, "active"],
    ["ended coaching", { totals: { "2026-11-12": 300 } }, "ended"],
    ["Apple Health with no steps", { source: "apple_health", permission: () => "requested" }, "active"],
  ])("%s keeps the old date", async (_name, script, relationship) => {
    setErrorReporter(() => undefined);
    const { run, lastSynced } = setup(script, { lastSynced: "2026-10-31", relationship });
    expect((await run()).kind).not.toBe("synced");
    expect(lastSynced.date).toBe("2026-10-31");
  });

  it("an empty Health Connect saves today as 0 but sets no date, so 30 days are read once it has steps", async () => {
    const totals: Record<string, number> = {};
    const { run, fake, server, lastSynced } = setup({ permission: () => "granted", totals });
    expect(await run()).toMatchObject({ kind: "synced", savedDays: 1 });
    expect(server.days.get("2026-11-12")?.steps).toBe(0);
    expect(lastSynced.date).toBeNull();

    totals["2026-10-20"] = 5000;
    await run();
    expect(fake.calls.reads[1]).toHaveLength(30);
    expect(server.days.get("2026-10-20")?.steps).toBe(5000);
    expect(lastSynced.date).toBe("2026-11-12");
  });
});

describe("timezone day boundaries", () => {
  it("days are the trainee's local days, not UTC days", async () => {
    const { run, fake, server } = setup({ permission: () => "granted", totals: { "2026-11-12": 50 } }, { lastSynced: "2026-11-11" });
    await run();
    const windows = fake.calls.reads[0]!;
    expect(windows.map((w) => w.localDate)).toEqual(IST_WEEK);
    // Thu 12 Nov in India starts at 18:30 UTC on Wed 11 Nov.
    expect(windows[6]!.start.toISOString()).toBe("2026-11-11T18:30:00.000Z");
    expect(windows[6]!.end.toISOString()).toBe("2026-11-12T18:30:00.000Z");
    expect(server.days.has("2026-11-12")).toBe(true);
  });

  it("the same instant in UTC is still Wed 11 Nov", () => {
    const windows = recentDayWindows("UTC", NOW);
    expect(windows[6]).toEqual({
      localDate: "2026-11-11",
      start: new Date("2026-11-11T00:00:00.000Z"),
      end: new Date("2026-11-12T00:00:00.000Z"),
    });
  });

  it("windows are contiguous and a DST change gives a 25-hour day", () => {
    // US clocks went back on Sun 1 Nov 2026.
    const windows = recentDayWindows("America/New_York", new Date("2026-11-04T15:00:00.000Z"));
    expect(windows.map((w) => w.localDate)).toEqual(["2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"]);
    for (let i = 1; i < windows.length; i += 1) {
      expect(windows[i]!.start.getTime()).toBe(windows[i - 1]!.end.getTime());
    }
    const hours = windows.map((w) => (w.end.getTime() - w.start.getTime()) / 3_600_000);
    expect(hours).toEqual([24, 24, 24, 25, 24, 24, 24]);
  });

  it("an instant exactly at local midnight belongs to the new day", () => {
    const windows = recentDayWindows(IST, NOW);
    expect(windowContaining(windows, new Date("2026-11-11T18:30:00.000Z"))?.localDate).toBe("2026-11-12");
    expect(windowContaining(windows, new Date("2026-11-11T18:29:59.999Z"))?.localDate).toBe("2026-11-11");
    expect(windowContaining(windows, new Date("2026-11-12T18:30:00.000Z"))).toBeUndefined();
  });
});
