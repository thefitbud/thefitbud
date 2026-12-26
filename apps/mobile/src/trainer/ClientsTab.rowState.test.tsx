import { describe, expect, it, vi } from "vitest";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import { mockAuth } from "../test/render";

const auth = mockAuth({ api: {} });
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));

const { rowState } = await import("./ClientsTab");

const client = (over: Partial<ClientDirectoryItem>) =>
  ({ status: "active", effectivePlan: null, ...over }) as ClientDirectoryItem;
const next = (over: Partial<ClientDirectoryItem>) =>
  rowState(client(over)).signals.map((signal) => [signal.label, signal.tab]);

describe("what a client card says comes next", () => {
  it("goes intake, setup, plan", () => {
    expect(next({ status: "onboarding_submitted" })).toEqual([["Intake to review", "overview"]]);
    expect(next({ status: "coaching_ready" })).toEqual([["Coaching to set up", "overview"]]);
    expect(next({ status: "active" })).toEqual([["No plan running yet", "plan"]]);
  });
});
