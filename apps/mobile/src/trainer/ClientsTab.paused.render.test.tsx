/**
 * A client the trainer paused shows a "Paused" chip on the roster, so a quiet
 * client is not mistaken for one with nothing to report.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientDirectoryListResponseSchema } from "@fitbud/contracts";
import { mockAuth, render, screen, waitFor } from "../test/render";

vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("react-native-gesture-handler", () => ({
  Swipeable: ({ children }: { children: unknown }) => children,
}));
vi.mock("../components/ListScreen", async () => {
  const actual = await vi.importActual<typeof import("../components/ListScreen")>(
    "../components/ListScreen",
  );
  const { ListScreenDouble } = await import("../test/listScreenDouble");
  return { ...actual, ListScreen: ListScreenDouble };
});

const api = { listClients: vi.fn() };
const auth = mockAuth({ api, relationships: [], selectedRole: "trainer", me: { timezone: "Asia/Kolkata" } });
vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});

const { ClientsTab } = await import("./ClientsTab");
const { clearTrainerCache, setTrainerCacheOwner } = await import("./cache");

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, pausedAt: string | null) {
  return {
    relationshipId: uuid(n),
    invitationId: null,
    traineeDisplayName: `Client ${String(n).padStart(3, "0")}`,
    status: "active",
    goalShort: null,
    nextCheckin: null,
    effectivePlan: null,
    adherenceState: "on_track",
    renewalState: null,
    renewsOn: null,
    startedAt: "2026-07-06T04:00:00.000Z",
    endedAt: null,
    pausedAt,
    updatedAt: "2026-11-20T04:00:00.000Z",
  };
}

beforeEach(() => {
  clearTrainerCache();
  setTrainerCacheOwner(null);
  setTrainerCacheOwner("6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f");
  api.listClients.mockReset();
});

describe("ClientsTab paused clients", () => {
  it("marks only the paused client", async () => {
    api.listClients.mockResolvedValue(
      clientDirectoryListResponseSchema.parse({
        items: [row(1, "2026-11-18T04:00:00.000Z"), row(2, null)],
        nextCursor: null,
        facets: { status: { active: 2 }, adherence: { on_track: 2 }, renewal: {} },
      }),
    );
    render(<ClientsTab onOpenClient={vi.fn()} onAddClient={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByText(/^Client 00\d$/)).toHaveLength(2));
    expect(screen.getAllByText("Paused")).toHaveLength(1);
  });
});
