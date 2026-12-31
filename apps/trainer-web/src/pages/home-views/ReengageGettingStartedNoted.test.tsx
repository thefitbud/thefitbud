/**
 * @vitest-environment happy-dom
 *
 * The three full lists behind Home's side cards (D-WEB-42).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const ROHAN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
const MEERA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02";
const ITEM = "11111111-1111-4111-8111-111111111101";

const api = vi.hoisted(() => ({
  getAttentionGroups: vi.fn(),
  getReengagementCandidates: vi.fn(),
  listClients: vi.fn(),
  listInvitations: vi.fn(),
}));

vi.mock("../../lib/stage1-api", () => ({
  stage1Api: {
    getAttentionGroups: api.getAttentionGroups,
    getReengagementCandidates: api.getReengagementCandidates,
  },
}));
vi.mock("../../lib/api", () => ({
  apiClient: { listClients: api.listClients, listInvitations: api.listInvitations },
}));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }),
}));
vi.mock("../../components/OfflineBanner", () => ({ useOnlineStatus: () => true }));
vi.mock("../../realtime/useRealtimeHints", () => ({ useRealtimeHints: () => undefined }));
vi.mock("../../components/ExceptionDrawer", () => ({
  ExceptionDrawer: (props: { onClose: () => void }) => (
    <div role="dialog" aria-label="Exception">
      <button type="button" onClick={props.onClose}>
        Close
      </button>
    </div>
  ),
}));

import { GettingStartedViewPage } from "./GettingStartedViewPage";
import { NotedViewPage } from "./NotedViewPage";
import { ReengageViewPage } from "./ReengageViewPage";

function Probe() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

function renderPage(page: React.ReactElement) {
  render(
    <MemoryRouter>
      {page}
      <Probe />
    </MemoryRouter>,
  );
}

const never = () => new Promise<never>(() => undefined);
const failed = () => Promise.reject(new Error("offline"));
const title = () => screen.getByRole("heading", { level: 1 }).textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-10T06:00:00.000Z"));
  api.listClients.mockResolvedValue({
    items: [
      {
        relationshipId: ROHAN,
        traineeDisplayName: "Rohan Mehta",
        status: "active",
        lastLoggedOn: "2026-11-01",
      },
      { relationshipId: MEERA, traineeDisplayName: "Meera Iyer", status: "onboarding_submitted" },
    ],
  });
  api.listInvitations.mockResolvedValue({
    items: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        status: "pending",
        recipientDisplayName: "Sneha Kulkarni",
        createdAt: "2026-11-05T04:00:00.000Z",
      },
    ],
  });
  api.getReengagementCandidates.mockResolvedValue({
    items: [
      {
        relationshipId: ROHAN,
        traineeDisplayName: "Rohan Mehta",
        waMeUrl: "https://wa.me/919800000001?text=Hi",
      },
    ],
  });
  api.getAttentionGroups.mockResolvedValue({
    groups: [
      {
        relationshipId: ROHAN,
        traineeDisplayName: "Rohan Mehta",
        clientWhatsappE164: null,
        items: [
          {
            id: ITEM,
            type: "overdue_meal",
            severity: "attention",
            status: "acknowledged",
            ageMinutes: 2 * 24 * 60,
            summary: "Lunch not logged",
            details: { localDate: "2026-11-08" },
            acknowledgedAt: "2026-11-09T05:00:00.000Z",
          },
        ],
      },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("GettingStartedViewPage", () => {
  it("lists intakes and invites with how far each is, and the next action", async () => {
    renderPage(<GettingStartedViewPage />);
    const rows = within(await screen.findByRole("list", { name: "Getting started" }));
    expect(title()).toBe("Getting started2");
    expect(rows.getByText("Intake submitted, awaiting review")).toBeTruthy();
    expect(rows.getByText("Invite sent Thu 5 Nov, not accepted yet")).toBeTruthy();
    expect(rows.getByRole("list", { name: "3 of 4 steps done" })).toBeTruthy();
    expect(rows.getByRole("list", { name: "1 of 4 steps done" })).toBeTruthy();
    expect(
      rows.getByRole("link", { name: "Review intake, Meera Iyer" }).getAttribute("href"),
    ).toBe(`/clients/${MEERA}/onboarding`);
    expect(
      rows.getByRole("link", { name: "Resend invite, Sneha Kulkarni" }).getAttribute("href"),
    ).toBe("/invitations/22222222-2222-4222-8222-222222222222");
  });

  it("shows loading, then neither an empty nor an error claim", () => {
    api.listClients.mockReturnValue(never());
    renderPage(<GettingStartedViewPage />);
    expect(screen.getByRole("status").textContent).toBe("Loading invites and intakes");
  });

  it("shows the error when neither list can be read, and Try again reads them", async () => {
    api.listClients.mockImplementationOnce(failed);
    api.listInvitations.mockImplementationOnce(failed);
    renderPage(<GettingStartedViewPage />);
    await screen.findByRole("heading", { name: "Couldn't load invites and intakes" });
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    expect(await screen.findByRole("list", { name: "Getting started" })).toBeTruthy();
  });

  it("says when nobody is waiting", async () => {
    api.listClients.mockResolvedValue({ items: [] });
    api.listInvitations.mockResolvedValue({ items: [] });
    renderPage(<GettingStartedViewPage />);
    expect(
      await screen.findByRole("heading", { name: "No invites or intakes are waiting" }),
    ).toBeTruthy();
  });
});

describe("ReengageViewPage", () => {
  it("lists who went quiet, why, and a WhatsApp link the trainer sends", async () => {
    renderPage(<ReengageViewPage />);
    const rows = within(await screen.findByRole("list", { name: "Re-engage on WhatsApp" }));
    expect(title()).toBe("Re-engage on WhatsApp1");
    expect(rows.getByRole("link", { name: "Rohan Mehta" }).getAttribute("href")).toBe(
      `/clients/${ROHAN}`,
    );
    expect(await rows.findByText("No logs for 9 days, reminders unanswered")).toBeTruthy();
    expect(rows.getByText("Last logged Sun 1 Nov")).toBeTruthy();
    const wa = rows.getByRole("link", { name: "Open WhatsApp, Rohan Mehta" });
    expect(wa.getAttribute("href")).toBe("https://wa.me/919800000001?text=Hi");
    expect(wa.getAttribute("target")).toBe("_blank");
    expect(screen.getByText(/you press Send/)).toBeTruthy();
  });

  it("shows loading", () => {
    api.getReengagementCandidates.mockReturnValue(never());
    renderPage(<ReengageViewPage />);
    expect(screen.getByRole("status").textContent).toBe("Loading clients to re-engage");
  });

  it("shows the error", async () => {
    api.getReengagementCandidates.mockImplementation(failed);
    renderPage(<ReengageViewPage />);
    expect(
      await screen.findByRole("heading", { name: "Couldn't load who to re-engage" }),
    ).toBeTruthy();
  });

  it("says when nobody has gone quiet", async () => {
    api.getReengagementCandidates.mockResolvedValue({ items: [] });
    renderPage(<ReengageViewPage />);
    expect(await screen.findByRole("heading", { name: "Nobody has gone quiet" })).toBeTruthy();
  });
});

describe("NotedViewPage", () => {
  it("lists noted items by client, and Resolve opens the panel on that item", async () => {
    renderPage(<NotedViewPage />);
    const rows = within(await screen.findByRole("list", { name: "Noted, still open" }));
    expect(title()).toBe("Noted, still open1");
    expect(rows.getByText("Rohan Mehta")).toBeTruthy();
    expect(rows.getByText("Lunch not logged, Sun 8 Nov")).toBeTruthy();
    expect(rows.getByText("Noted Mon 9 Nov")).toBeTruthy();
    expect(rows.getByText("Open for 2 days")).toBeTruthy();
    const resolve = rows.getByRole("button", { name: "Resolve, Rohan Mehta" });
    fireEvent.click(resolve);
    expect(screen.getByTestId("loc").textContent).toBe(`/?client=${ROHAN}&exception=${ITEM}`);
    expect(screen.getByRole("dialog", { name: "Exception" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(resolve);
  });

  it("shows loading", () => {
    api.getAttentionGroups.mockReturnValue(never());
    renderPage(<NotedViewPage />);
    expect(screen.getByRole("status").textContent).toBe("Loading noted items");
  });

  it("shows the error", async () => {
    api.getAttentionGroups.mockImplementation(failed);
    renderPage(<NotedViewPage />);
    expect(
      await screen.findByRole("heading", { name: "Couldn't load noted items" }),
    ).toBeTruthy();
  });

  it("says when nothing is noted", async () => {
    api.getAttentionGroups.mockResolvedValue({ groups: [] });
    renderPage(<NotedViewPage />);
    expect(await screen.findByRole("heading", { name: "Nothing noted" })).toBeTruthy();
  });
});
