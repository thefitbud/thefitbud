/**
 * The last synced date as the app stores it (D-MFX1-27): the app's own
 * controller and keychain record, with the keychain and the phone's step store
 * replaced. Importing the controller again is an app restart.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStepsServer, fakeProvider } from "./testSupport";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

const secure = vi.hoisted(() => ({ map: new Map<string, string>(), fail: false }));
vi.mock("../secureSessionStore", () => ({
  secureGet: async (key: string) => {
    if (secure.fail) throw new Error("keychain unavailable");
    return secure.map.get(key) ?? null;
  },
  secureSet: async (key: string, value: string) => {
    if (secure.fail) throw new Error("keychain unavailable");
    // expo-secure-store refuses any other key.
    if (!/^[\w.-]+$/.test(key)) throw new Error("Invalid key");
    secure.map.set(key, value);
  },
  secureDelete: async (key: string) => {
    secure.map.delete(key);
  },
}));

const reportError = vi.hoisted(() => vi.fn());
vi.mock("../reportError", () => ({ reportError }));

const phone = vi.hoisted(() => ({ provider: null as unknown }));
vi.mock("./provider", () => ({ loadHealthStepsProvider: async () => phone.provider }));

const AARAV = "6f1c2f0e-8f58-4d3a-9d5c-0a4d2f1b7c11";
const PRIYA = "0b8f6a3e-2c1d-4e5f-9a7b-3c2d1e0f9a8b";

let calls: ReturnType<typeof fakeProvider>["calls"];
const server = createStepsServer();

async function launchAndSync(userId: string) {
  vi.resetModules();
  const { stepsSyncController } = await import("./syncController");
  return stepsSyncController.sync({ userId, api: server.api, timeZone: "Asia/Kolkata", trigger: "quiet" });
}

const daysRead = () => calls.reads.map((windows) => windows.length);

beforeEach(() => {
  secure.map.clear();
  secure.fail = false;
  reportError.mockClear();
  // Thu 12 Nov in India, still Wed 11 Nov in UTC.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-11T20:00:00.000Z") });
  const fake = fakeProvider({
    source: "apple_health",
    permission: () => "requested",
    totals: { "2026-11-12": 700, "2026-11-24": 900 },
  });
  phone.provider = fake.provider;
  calls = fake.calls;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the stored last synced date", () => {
  it("survives sign-out and a restart: 12 days later the same trainee reads 13 days", async () => {
    expect(await launchAndSync(AARAV)).toMatchObject({ kind: "synced" });
    const { clearPersistedSession, flushPersistedSession } = await import("../sessionStorage");
    secure.map.set("fitbud.refreshToken", "refresh");
    clearPersistedSession();
    await flushPersistedSession();
    expect(secure.map.has("fitbud.refreshToken")).toBe(false);

    vi.setSystemTime(new Date("2026-11-24T06:00:00.000Z"));
    expect(await launchAndSync(AARAV)).toMatchObject({ kind: "synced" });
    expect(daysRead()).toEqual([30, 13]);
  });

  it("is kept per trainee", async () => {
    await launchAndSync(AARAV);
    await launchAndSync(PRIYA);
    await launchAndSync(AARAV);
    expect(daysRead()).toEqual([30, 30, 7]);
  });

  it("an unreadable or damaged date reads 30 days, and a failed write doesn't fail the sync", async () => {
    await launchAndSync(AARAV);
    for (const key of secure.map.keys()) {
      if (key.includes(AARAV)) secure.map.set(key, "yesterday");
    }
    await launchAndSync(AARAV);
    expect(reportError).not.toHaveBeenCalled();
    secure.fail = true;
    expect(await launchAndSync(AARAV)).toMatchObject({ kind: "synced" });
    expect(daysRead()).toEqual([30, 30, 30]);
    expect(reportError).toHaveBeenCalledWith("steps.lastSynced.save", expect.any(Error));
  });
});
