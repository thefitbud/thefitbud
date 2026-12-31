/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import type { Invitation } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  getInvitation: vi.fn(),
  listOnboardingFormTemplates: vi.fn(),
  getOnboardingFormTemplate: vi.fn(),
  reissueInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../hooks/useOnline", () => ({ useOnline: () => true }));
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({
    me: {
      timezone: "Asia/Kolkata",
      trainerProfile: { displayName: "Rahul Verma" },
    },
  }),
}));

import { PendingInvitationPage } from "./PendingInvitationPage";

const INVITE_ID = "06b54e81-016c-4220-a9a8-31195324669b";
const TEMPLATE_ID = "11111111-1111-4111-8111-111111111111";
const VERSION_ID = "22222222-2222-4222-8222-222222222222";

const PENDING = {
  id: INVITE_ID,
  trainerUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  recipientEmail: "anita.invite@demo.fitbud.test",
  recipientDisplayName: "Anita Desai",
  recipientWhatsappE164: "919876501111",
  status: "pending" as const,
  expiresAt: "2026-10-29T12:00:00.000Z",
  acceptedUserId: null,
  coachingRelationshipId: null,
  onboardingFormTemplateVersionId: VERSION_ID,
  onboardingStatus: "invited" as const,
  emailSentAt: "2026-10-15T12:40:00.000Z" as string | null,
  createdAt: "2026-10-15T12:40:00.000Z",
  updatedAt: "2026-10-15T12:40:00.000Z",
};

function renderPage(id = INVITE_ID) {
  render(
    <MemoryRouter initialEntries={[`/invitations/${id}`]}>
      <Routes>
        <Route
          path="/invitations/:invitationId"
          element={<PendingInvitationPage />}
        />
        <Route path="/clients/:rid" element={<div>workspace</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-18T06:00:00.000Z") });
  api.getInvitation.mockResolvedValue(PENDING);
  api.listOnboardingFormTemplates.mockResolvedValue({
    items: [
      {
        id: TEMPLATE_ID,
        ownership: "global",
        trainerUserId: null,
        name: "Default onboarding",
        description: null,
        latestVersionId: VERSION_ID,
        latestVersionNumber: 3,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    nextCursor: null,
  });
  api.getOnboardingFormTemplate.mockResolvedValue({
    id: TEMPLATE_ID,
    ownership: "global",
    trainerUserId: null,
    name: "Default onboarding",
    description: null,
    latestVersionId: VERSION_ID,
    latestVersionNumber: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    versions: [
      {
        id: VERSION_ID,
        templateId: TEMPLATE_ID,
        key: "default",
        version: 3,
        scope: "global",
        fields: [
          {
            id: "goals",
            type: "textarea",
            label: "Goals",
            required: true,
          },
        ],
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("PendingInvitationPage (Z12-5 / frames 144–145)", () => {
  it("shows where the client stands, the invite and what they are asked", async () => {
    renderPage();
    const root = within(await screen.findByTestId("screen-TW-08"));
    expect(root.getByRole("heading", { level: 1, name: "Anita Desai" })).toBeTruthy();
    expect(root.getByText(/^Not joined yet · Link works until Thu 29 Oct/)).toBeTruthy();
    expect(root.getByRole("heading", { name: "Waiting for Anita to join" })).toBeTruthy();

    const steps = within(root.getByRole("list", { name: "Onboarding progress" }));
    expect(steps.getAllByRole("listitem")).toHaveLength(6);
    expect(steps.getByText(/^Invite emailed/)).toBeTruthy();
    expect(steps.getByText("Thu 15 Oct, 6:10 pm")).toBeTruthy();
    expect(steps.getByText("Anita joins").closest("li")?.getAttribute("aria-current")).toBe("step");

    expect(root.getByText("FitBud emailed the link")).toBeTruthy();
    expect(root.getByText("+91 98765 01111")).toBeTruthy();
    expect(root.getByText(/Sent Thu 15 Oct · expires Thu 29 Oct/)).toBeTruthy();
    expect(
      root.getByText("Copy new link replaces the old one. The old link will stop working."),
    ).toBeTruthy();
    expect(root.getByRole("link", { name: /Remind on WhatsApp/i })).toBeTruthy();
    expect(await root.findByRole("button", { name: "Try it" })).toBeTruthy();
    expect(root.getByRole("heading", { name: "What Anita is asked" })).toBeTruthy();
    expect(root.getByText("Goals")).toBeTruthy();
  });

  it("asks the trainer to send the link when FitBud did not email it", async () => {
    api.getInvitation.mockResolvedValue({ ...PENDING, emailSentAt: null });
    renderPage();
    expect(
      await screen.findByText("FitBud did not email this link. Send it yourself."),
    ).toBeTruthy();
  });

  it("offers a new link once the old one has run out, though nobody tried it", async () => {
    vi.setSystemTime(new Date("2026-11-02T06:00:00.000Z"));
    renderPage();
    expect(await screen.findByText(/^The link expired on Thu 29 Oct/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Anita hasn't joined" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Remind on WhatsApp/i })).toBeNull();
    expect(screen.getByRole("button", { name: /More actions/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy new link" })).toBeTruthy();
  });

  it("keeps the invite on screen when its questions don't load", async () => {
    api.listOnboardingFormTemplates.mockRejectedValue(new Error("offline"));
    renderPage();
    expect(await screen.findByText("The questions didn't load.")).toBeTruthy();
    expect(screen.getByText("anita.invite@demo.fitbud.test")).toBeTruthy();
  });

  it("opens a revoke modal with Anita possessive title", async () => {
    renderPage();
    await screen.findByTestId("screen-TW-08");
    fireEvent.click(screen.getByRole("button", { name: /More actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Revoke invite/i }));
    const dialog = await screen.findByRole("dialog", {
      name: /Revoke Anita's invite\?/i,
    });
    expect(
      within(dialog).getByText(/stops working right away/i),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", { name: /^Revoke invite$/i }),
    ).toBeTruthy();
  });

  it("revokes and shows read-only revoked state", async () => {
    api.revokeInvitation.mockResolvedValue({
      ...PENDING,
      status: "revoked",
      updatedAt: "2026-10-17T10:00:00.000Z",
    });
    renderPage();
    await screen.findByTestId("screen-TW-08");
    fireEvent.click(screen.getByRole("button", { name: /More actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Revoke invite/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Revoke invite$/i }),
    );
    await waitFor(() => {
      expect(api.revokeInvitation).toHaveBeenCalledWith(INVITE_ID);
    });
    expect(await screen.findByText(/Revoked on /i)).toBeTruthy();
    expect(
      screen.getByText("Revoked", { selector: ".pending-invite-pill span" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: /Remind on WhatsApp/i }),
    ).toBeNull();
    expect(screen.getByRole("link", { name: "Invite again" }).getAttribute("href")).toBe(
      "/clients/add",
    );
  });

  it("confirms reissue before creating a new link", async () => {
    const nextId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    api.reissueInvitation.mockResolvedValue({
      ...PENDING,
      id: nextId,
      inviteUrl: "https://app.example.test/i/new-token",
      token: "new-token",
    });
    renderPage();
    await screen.findByTestId("screen-TW-08");
    fireEvent.click(screen.getByRole("button", { name: /Copy new link/i }));
    expect(
      screen.getByText(/Create a new link\? The old link will stop working\./i),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Create new link/i }),
    );
    await waitFor(() => {
      expect(api.reissueInvitation).toHaveBeenCalledWith(INVITE_ID);
    });
  });

  it("keeps nothing of one invite when another opens from search", async () => {
    const otherId = "aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff";
    const other: Invitation = {
      ...PENDING,
      id: otherId,
      recipientDisplayName: "Kabir Malhotra",
      recipientEmail: "kabir@example.com",
      recipientWhatsappE164: "+919000000077",
    };
    // Same invite, new link: only then does the link stay on the page.
    api.reissueInvitation.mockResolvedValue({
      ...PENDING,
      inviteUrl: "https://app.example.test/i/first-persons-link",
      token: "first-persons-link",
    });
    let answer: (invite: Invitation) => void = () => {};
    api.getInvitation.mockImplementation((id: string) =>
      id === otherId ? new Promise((done) => (answer = done)) : Promise.resolve(PENDING),
    );
    render(
      <MemoryRouter initialEntries={[`/invitations/${INVITE_ID}`]}>
        <Link to={`/invitations/${otherId}`}>next person</Link>
        <Routes>
          <Route path="/invitations/:invitationId" element={<PendingInvitationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByTestId("screen-TW-08");
    fireEvent.click(screen.getByRole("button", { name: /Copy new link/i }));
    fireEvent.click(screen.getByRole("button", { name: /Create new link/i }));
    await waitFor(() =>
      expect(
        decodeURIComponent(
          screen.getByRole("link", { name: /Remind on WhatsApp/i }).getAttribute("href")!,
        ),
      ).toContain("first-persons-link"),
    );

    fireEvent.click(screen.getByRole("link", { name: "next person" }));
    // The first person's page goes at once, not when the second has loaded.
    expect(screen.queryByTestId("screen-TW-08")).toBeNull();
    answer(other);
    const remind = await screen.findByRole("link", { name: /Remind on WhatsApp/i });
    expect(remind.getAttribute("href")).toContain("919000000077");
    expect(remind.getAttribute("href")).not.toContain("first-persons-link");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Kabir Malhotra");
  });

  it("can still revoke an invite whose link has run out", async () => {
    api.getInvitation.mockResolvedValue({ ...PENDING, expiresAt: "2026-10-10T06:00:00.000Z" });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Revoke invite" }));
    expect(screen.getByRole("dialog").textContent).toContain("off your client list");
  });

  it("redirects accepted invites to the workspace", async () => {
    api.getInvitation.mockResolvedValue({
      ...PENDING,
      status: "accepted",
      coachingRelationshipId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    });
    renderPage();
    expect(await screen.findByText("workspace")).toBeTruthy();
  });
});
