/** Delete account from the coach's More tab, and its way to Clients (D-MFX1-30). */
import { expect, it, vi } from "vitest";
import { clientDirectoryListResponseSchema } from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const api = {
  listClients: vi.fn(async () =>
    clientDirectoryListResponseSchema.parse({
      items: [],
      nextCursor: null,
      facets: { status: { active: 2 }, adherence: {}, renewal: {} },
    }),
  ),
};
const auth = mockAuth({ api, relationships: [], me: { timezone: "Asia/Kolkata", permittedRoles: ["trainer"] } });
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("./AttentionTab", () => ({ AttentionTab: () => <div /> }));
vi.mock("./CheckinsTab", () => ({ CheckinsTab: () => <div /> }));
vi.mock("./ClientsTab", () => ({ ClientsTab: () => <div data-testid="clients-tab" /> }));
vi.mock("./ClientStatusScreen", () => ({ ClientStatusScreen: () => <div /> }));
vi.mock("./MoreScreen", () => ({
  TrainerMoreScreen: (p: { onDeleteAccount: () => void }) => (
    <button onClick={p.onDeleteAccount}>open-delete-account</button>
  ),
}));

const { TrainerShell } = await import("./TrainerShell");

it("Go to Clients closes Delete account and lands on the Clients tab", async () => {
  render(<TrainerShell />);
  fireEvent.click(screen.getByTestId("tab-more"));
  fireEvent.click(await screen.findByText("open-delete-account"));
  await screen.findByText("End coaching with your active clients first. You have 2 active clients.");
  fireEvent.click(screen.getByRole("button", { name: "Go to Clients" }));
  await waitFor(() => expect(screen.queryByTestId("delete-account")).toBeNull());
  expect(screen.getByTestId("clients-tab")).toBeTruthy();
  expect(screen.getByTestId("tab-clients").getAttribute("aria-selected")).toBe("true");
});
