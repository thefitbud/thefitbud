/** Add client from the Clients tab, and what back does on top of it. */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackHandler, Platform } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import { clientDirectoryListResponseSchema, invitationSchema } from "@fitbud/contracts";
import { act, fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const INVITE = uuid(1);
const ENDED = uuid(2);
const AT = "2026-12-24T06:00:00.000Z";

const invited = {
  relationshipId: null,
  invitationId: INVITE,
  traineeDisplayName: "Anita Desai",
  status: "invited",
  goalShort: null,
  nextCheckin: null,
  effectivePlan: null,
  adherenceState: "not_available",
  renewalState: null,
  renewsOn: null,
  startedAt: null,
  updatedAt: AT,
};
const roster = (...items: unknown[]) =>
  clientDirectoryListResponseSchema.parse({
    items,
    nextCursor: null,
    facets: { status: items.length ? { invited: items.length } : {}, adherence: {}, renewal: {} },
  });
const api = {
  listClients: vi.fn(),
  getInvitation: vi.fn(async () =>
    invitationSchema.parse({
      id: INVITE,
      trainerUserId: uuid(9),
      recipientEmail: "anita@example.com",
      recipientDisplayName: "Anita Desai",
      recipientWhatsappE164: null,
      status: "pending",
      expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      acceptedUserId: null,
      coachingRelationshipId: null,
      onboardingFormTemplateVersionId: uuid(40),
      onboardingStatus: "invited",
      createdAt: AT,
      updatedAt: AT,
    }),
  ),
  listOnboardingFormTemplates: vi.fn(async () => ({ items: [], nextCursor: null })),
  createInvitation: vi.fn(async () => {
    throw new ApiClientError({
      status: 409,
      code: "CLIENT_ENDED",
      message: "x",
      requestId: "r",
      details: { relationshipId: ENDED },
    });
  }),
  getClientWorkspace: vi.fn(async () => {
    throw new Error("not needed here");
  }),
};
const auth = mockAuth({ api, relationships: [], me: { timezone: "Asia/Kolkata" } });
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("../components/Screen", () => ({
  Screen: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => (
    <div>
      {children}
      {footer}
    </div>
  ),
}));
vi.mock("./AttentionTab", () => ({ AttentionTab: () => <div /> }));
vi.mock("./CheckinsTab", () => ({ CheckinsTab: () => <div /> }));
vi.mock("./MoreScreen", () => ({ TrainerMoreScreen: () => <div /> }));
vi.mock("./ClientStatusScreen", () => ({
  ClientStatusScreen: () => <div data-testid="client-page" />,
}));

const { TrainerShell } = await import("./TrainerShell");
const { clearTrainerCache } = await import("./cache");

let listener: (() => boolean) | null = null;
const realOS = Platform.OS;
beforeEach(() => {
  clearTrainerCache();
  api.listClients.mockReset().mockResolvedValue(roster(invited));
  (Platform as { OS: string }).OS = "android";
  vi.spyOn(BackHandler, "addEventListener").mockImplementation(((
    _event: string,
    handler: () => boolean,
  ) => {
    listener = handler;
    return { remove: () => undefined };
  }) as never);
});
afterEach(() => {
  (Platform as { OS: string }).OS = realOS;
  vi.restoreAllMocks();
});
const phoneBack = () => act(() => void listener?.());

async function openClients() {
  render(<TrainerShell />);
  fireEvent.click(screen.getByTestId("tab-clients"));
}

describe("Add client", () => {
  it("opens an invited client's invite, and refreshes the list on the way back", async () => {
    await openClients();
    fireEvent.click(await screen.findByTestId("client-row-anita-desai"));
    expect(await screen.findByText("Waiting for Anita to join")).toBeTruthy();
    const before = api.listClients.mock.calls.length;
    phoneBack();
    await waitFor(() => expect(screen.queryByText("Waiting for Anita to join")).toBeNull());
    await waitFor(() => expect(api.listClients.mock.calls.length).toBeGreaterThan(before));
  });

  it("is what an empty roster offers", async () => {
    api.listClients.mockResolvedValue(roster());
    await openClients();
    fireEvent.click(await screen.findByRole("button", { name: "Add your first client" }));
    expect(await screen.findByTestId("add-client-name")).toBeTruthy();
  });

  it("phone back closes the page on top first, then asks before losing the form", async () => {
    await openClients();
    fireEvent.click(await screen.findByTestId("clients-add"));
    fireEvent.change(await screen.findByTestId("add-client-name"), { target: { value: "Kavya" } });
    fireEvent.change(screen.getByTestId("add-client-email"), { target: { value: "k@example.com" } });
    fireEvent.click(screen.getByTestId("add-client-create"));
    fireEvent.click(await screen.findByRole("button", { name: "Open client" }));
    await screen.findByTestId("client-page");

    phoneBack();
    await waitFor(() => expect(screen.queryByTestId("client-page")).toBeNull());
    expect(screen.queryByText("Leave without inviting?")).toBeNull();

    phoneBack();
    expect(await screen.findByText("Leave without inviting?")).toBeTruthy();
    expect(screen.getByTestId("add-client-name")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(screen.queryByTestId("add-client-name")).toBeNull());
  });
});
