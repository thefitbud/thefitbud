/**
 * Progress tab fetch count (BT15, D-W4-16).
 *
 * `load` writes the progress cache, and `setCached` notifies that key's
 * subscribers. Refetching from the subscriber made every successful load
 * start the next one. This harness is react-native-web (D-W4-17): it counts
 * fetches, and it does not exercise the native branch.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  coachingRelationshipSchema,
  type CoachingRelationship,
} from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => null,
  NativeModulesProxy: {},
  EventEmitter: class {},
}));

const relationship: CoachingRelationship = coachingRelationshipSchema.parse({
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

let progressCalls = 0;

const api = {
  getProgressSummary: vi.fn(async () => {
    progressCalls += 1;
    return { measurements: [], entries: [], media: [] };
  }),
  listCheckins: vi.fn(async () => ({ items: [], nextCursor: null })),
};

const auth = mockAuth({
  api,
  me: {
    id: relationship.traineeUserId,
    email: "aarav.ontrack@demo.fitbud.test",
    timezone: "Asia/Kolkata",
  },
});

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../auth/AuthProvider",
  );
  return { ...actual, useAuth: () => auth };
});

let outboxRows: Array<{ operation: string; recordId: string }> = [];
let localRows: Array<Record<string, unknown>> = [];
let pushGate: Promise<unknown> = Promise.resolve([]);
const enqueued: Array<{ payloadJson: string }> = [];

const syncEngine = {
  pullAndApply: async () => undefined,
  pushPending: () => pushGate,
  store: {
    upsertLocal: async (row: Record<string, unknown>) => {
      localRows.push(row);
    },
    listLocal: async () => localRows,
    listOutbox: async () => outboxRows,
    getMeta: async () => ({ cursor: null, lastSyncedAt: null }),
  },
  enqueue: async (entry: {
    mutationId: string;
    idempotencyKey?: string;
    payloadJson: string;
    recordId: string;
    operation: string;
  }) => {
    enqueued.push(entry);
    outboxRows.push({ operation: entry.operation, recordId: entry.recordId });
    // Like the engine: the queued row, so callers can follow its id.
    return { ...entry, idempotencyKey: entry.idempotencyKey ?? entry.mutationId };
  },
};

vi.mock("../sync/SyncProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../sync/SyncProvider",
  );
  return {
    ...actual,
    useSyncEngine: () => syncEngine,
  };
});

const { ProgressTab } = await import("./ProgressTab");

beforeEach(() => {
  progressCalls = 0;
  outboxRows = [];
  localRows = [];
  enqueued.length = 0;
  pushGate = Promise.resolve([]);
});

describe("ProgressTab without its history", () => {
  // Its own relationship: nothing cached from another test.
  const other = { ...relationship, id: "1b65e3ad-84cf-4fe1-a546-0d62656c2c70" };

  it("still logs a weight when the load failed", async () => {
    api.getProgressSummary.mockRejectedValueOnce(new TypeError("Network request failed"));
    render(<ProgressTab relationship={other} />);
    await screen.findByText("Couldn't load your progress");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Log weight" }));
    expect(await screen.findByLabelText("Log weight, kg")).toBeTruthy();
  });

  it("is read-only once coaching has ended", async () => {
    render(<ProgressTab relationship={{ ...other, status: "ended", endedAt: "2026-12-14T06:30:00.000Z" }} />);
    await screen.findByText("No measurements were logged.");
    expect(screen.queryByRole("button", { name: /^Log / })).toBeNull();
  });
});

describe("ProgressTab fetch count", () => {
  it("fetches the summary once per mount", async () => {
    render(
      <ProgressTab relationship={relationship} />,
    );

    await waitFor(() => {
      expect(progressCalls).toBe(1);
    });

    // The load writes the cache, which notifies the subscriber. A subscriber
    // that called `load` would increment this again before the wait below.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(progressCalls).toBe(1);
    expect(screen.queryByText("Could not load progress.")).toBeNull();
  });
});

/*
 * Z11b-6: Aarav's seed has two weigh-ins on the same civil day (08:12 and
 * 21:00 IST). Keys built from the date collided, which React reports through
 * console.error ("two children with the same key") and LogBox shows as the red
 * toast on a dev build.
 */
describe("ProgressTab chart with two weigh-ins on one day", () => {
  it("renders without a duplicate-key error and one point per day", async () => {
    const day = (iso: string, value: number, n: number) => ({
      id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`,
      type: "body_weight_kg",
      value,
      unit: "kg",
      observedAt: iso,
      source: "trainee_logged",
    });
    const recent = (daysAgo: number, hhmmUtc: string) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - daysAgo);
      return `${d.toISOString().slice(0, 10)}T${hhmmUtc}:00.000Z`;
    };
    api.getProgressSummary.mockResolvedValueOnce({
      measurements: [
        day(recent(14, "02:42"), 82.4, 1),
        day(recent(14, "15:30"), 82.0, 2),
        day(recent(7, "02:42"), 81.6, 3),
        day(recent(7, "15:30"), 81.2, 4),
        day(recent(1, "02:42"), 80.8, 5),
      ],
      entries: [],
      media: [],
    } as never);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const view = render(<ProgressTab relationship={relationship} />);
      await waitFor(() => {
        // Five weigh-ins on three days: one dot a day.
        expect(view.container.querySelectorAll("svg-circle")).toHaveLength(3);
      });
      const sameKey = errorSpy.mock.calls.filter((c) =>
        c.some((a) => typeof a === "string" && /same key/.test(a)),
      );
      expect(sameKey).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

/*
 * MFX-3 (D-MFX1-6, D-MFX1-7): the log sheet paints at once and refuses
 * unusual-but-impossible weights.
 */
const weighIn = {
  id: "00000000-0000-4000-8000-000000000101",
  coachingRelationshipId: relationship.id,
  traineeUserId: relationship.traineeUserId,
  type: "body_weight_kg",
  value: 80,
  unit: "kg",
  observedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  source: "trainee_entry",
  checkinId: null,
  mediaAssetId: null,
  recordVersion: 1,
  createdAt: "2026-11-20T06:30:00.000Z",
  updatedAt: "2026-11-20T06:30:00.000Z",
};

async function openWeightSheet() {
  api.getProgressSummary.mockResolvedValue({
    measurements: [weighIn],
    entries: [],
    media: [],
  } as never);
  render(<ProgressTab relationship={relationship} />);
  await screen.findByText(/Last weigh-in/);
  const open = await screen.findAllByLabelText("Log weight");
  fireEvent.click(open[0]!);
  return (await screen.findByDisplayValue("80")) as HTMLInputElement;
}

describe("ProgressTab logging", () => {
  it("rejects 19 and 301 kg inline and never stores them, even on a second Save", async () => {
    const input = await openWeightSheet();
    for (const bad of ["19", "301"]) {
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.click(screen.getByText("Save weight"));
      fireEvent.click(screen.getByText("Save weight"));
      await screen.findByText("Enter a value between 20 and 300 kg.");
    }
    expect(enqueued).toHaveLength(0);
  });

  it("asks to confirm a +20 kg jump, then stores it on the second Save", async () => {
    const input = await openWeightSheet();
    fireEvent.change(input, { target: { value: "100" } });
    fireEvent.click(screen.getByText("Save weight"));
    await screen.findByText("100 kg looks unusual. Tap Save again to confirm.");
    expect(enqueued).toHaveLength(0);
    fireEvent.click(screen.getByText("Save weight"));
    await waitFor(() => expect(enqueued).toHaveLength(1));
  });

  it("paints the new point before the push resolves and keeps it through a stale refresh", async () => {
    const input = await openWeightSheet();
    pushGate = new Promise(() => undefined); // push never finishes
    fireEvent.change(input, { target: { value: "79" } });
    fireEvent.click(screen.getByText("Save weight"));
    await waitFor(() => expect(enqueued).toHaveLength(1));
    const id = JSON.parse(enqueued[0]!.payloadJson).id as string;
    // The refresh after Save returns a server payload without the new id.
    await waitFor(() => {
      expect(screen.getAllByText(/79/).length).toBeGreaterThan(0);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getAllByText(/79/).length).toBeGreaterThan(0);
    expect(outboxRows.some((r) => r.recordId === id)).toBe(true);
  });
});
