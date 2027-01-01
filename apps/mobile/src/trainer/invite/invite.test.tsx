/** Add client and the page of an invite that is waiting: behaviour and copy, not layout. */
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import {
  createInvitationResponseSchema,
  invitationSchema,
  onboardingFormTemplateDetailSchema,
  onboardingFormTemplateListResponseSchema,
} from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const INVITE = uuid(1);
const NEXT_INVITE = uuid(2);
const RELATIONSHIP = uuid(3);
const FITBUD_FORM = uuid(4);
const MY_FORM = uuid(5);
const AT = "2026-12-24T06:00:00.000Z";
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const invitation = (over: Record<string, unknown> = {}) =>
  invitationSchema.parse({
    id: INVITE,
    trainerUserId: uuid(9),
    recipientEmail: "meera@example.com",
    recipientDisplayName: "Meera Iyer",
    recipientWhatsappE164: "919876543210",
    status: "pending",
    expiresAt: inDays(5),
    acceptedUserId: null,
    coachingRelationshipId: null,
    onboardingFormTemplateVersionId: uuid(40),
    onboardingStatus: "invited",
    createdAt: AT,
    updatedAt: AT,
    ...over,
  });
const created = (over: Record<string, unknown> = {}) =>
  createInvitationResponseSchema.parse({
    ...invitation(over),
    token: "abc",
    inviteUrl: "https://fitbud.app/i/abc",
  });

const summary = (id: string, name: string, own: boolean) => ({
  id,
  ownership: own ? "trainer" : "global",
  trainerUserId: own ? uuid(9) : null,
  name,
  description: null,
  latestVersionId: uuid(own ? 50 : 40),
  latestVersionNumber: 1,
  createdAt: AT,
  updatedAt: AT,
});
const fitbudForm = summary(FITBUD_FORM, "Default onboarding", false);
const myForm = summary(MY_FORM, "Marathon intake", true);
const templates = (...items: unknown[]) =>
  onboardingFormTemplateListResponseSchema.parse({ items, nextCursor: null });

const api = {
  createInvitation: vi.fn(),
  getInvitation: vi.fn(),
  reissueInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  listOnboardingFormTemplates: vi.fn(),
  getOnboardingFormTemplate: vi.fn(),
};
const auth = mockAuth({ api });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("../../components/Screen", () => ({
  Screen: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => (
    <div>
      {children}
      {footer}
    </div>
  ),
}));
const whatsApp = vi.fn();
vi.mock("../whatsapp", () => ({ openContextualWhatsApp: whatsApp }));
const clipboard = vi.fn();
vi.mock("expo-clipboard", () => ({ setStringAsync: clipboard }));

const { AddClientScreen } = await import("./AddClientScreen");
const { InvitationScreen } = await import("./InvitationScreen");

const refused = (code: string, details?: Record<string, unknown>) =>
  new ApiClientError({ status: 409, code, message: code, requestId: "r", ...(details ? { details } : {}) });

beforeEach(() => {
  vi.clearAllMocks();
  whatsApp.mockResolvedValue(true);
  clipboard.mockResolvedValue(true);
  api.listOnboardingFormTemplates.mockResolvedValue(templates(fitbudForm, myForm));
  api.createInvitation.mockResolvedValue(created());
  api.getInvitation.mockResolvedValue(invitation());
  api.reissueInvitation.mockResolvedValue(created({ id: NEXT_INVITE, expiresAt: inDays(14) }));
  api.revokeInvitation.mockResolvedValue(invitation({ status: "revoked" }));
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(`add-client-${id}`), { target: { value } });

async function openAdd() {
  const props = { onBack: vi.fn(), onOpenInvitation: vi.fn(), onOpenClient: vi.fn() };
  render(<AddClientScreen {...props} />);
  await screen.findByText("FitBud standard intake");
  return props;
}
function fillIn() {
  type("name", "Meera Iyer");
  type("email", "meera@example.com");
}

describe("Add client", () => {
  it("creates the invite with the chosen form, then sends the link from the coach's own WhatsApp", async () => {
    await openAdd();
    fillIn();
    type("phone", "98765 43210");
    fireEvent.click(screen.getByTestId("add-client-form"));
    fireEvent.click(await screen.findByRole("radio", { name: /Marathon intake/ }));
    press("Create invite");

    expect(await screen.findByText("Invite ready for Meera")).toBeTruthy();
    expect(api.createInvitation.mock.calls[0]?.[0]).toEqual({
      recipientDisplayName: "Meera Iyer",
      recipientEmail: "meera@example.com",
      recipientWhatsapp: "+919876543210",
      onboardingFormTemplateId: MY_FORM,
      sendEmail: true,
    });
    expect(whatsApp).not.toHaveBeenCalled();
    press("Send on WhatsApp");
    await waitFor(() =>
      expect(whatsApp).toHaveBeenCalledWith({
        phoneE164: "919876543210",
        draftText:
          "Hi Meera, I've set up your coaching on FitBud. Join here: https://fitbud.app/i/abc",
      }),
    );
    press("Copy invite link");
    expect(await screen.findByText("Copied")).toBeTruthy();
    expect(clipboard).toHaveBeenCalledWith("https://fitbud.app/i/abc");
  });

  it("says what is wrong next to each field and sends nothing", async () => {
    await openAdd();
    type("phone", "98765");
    press("Create invite");
    expect(screen.getByText("Add your client’s name.")).toBeTruthy();
    expect(screen.getByText(/Add an email/)).toBeTruthy();
    expect(screen.getByText(/10-digit number/)).toBeTruthy();
    expect(api.createInvitation).not.toHaveBeenCalled();
    type("name", "Meera");
    expect(screen.queryByText("Add your client’s name.")).toBeNull();
    expect(screen.getByText(/Add an email/)).toBeTruthy();
  });

  it("retries a lost answer with the same key, and a changed form with a new one", async () => {
    api.createInvitation.mockRejectedValue(new TypeError("Network request failed"));
    await openAdd();
    fillIn();
    press("Create invite");
    expect(await screen.findByText(/You’re offline/)).toBeTruthy();
    press("Create invite");
    await waitFor(() => expect(api.createInvitation).toHaveBeenCalledTimes(2));
    await screen.findByText(/You’re offline/);
    type("name", "Meera I");
    press("Create invite");
    await waitFor(() => expect(api.createInvitation).toHaveBeenCalledTimes(3));
    const keys = api.createInvitation.mock.calls.map((call) => call[1]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("points to the invite or the client that is already there", async () => {
    api.createInvitation.mockRejectedValueOnce(refused("INVITE_PENDING", { invitationId: INVITE }));
    const props = await openAdd();
    fillIn();
    press("Create invite");
    await screen.findByText("Meera already has an invite.");
    press("Open it");
    expect(props.onOpenInvitation).toHaveBeenCalledWith(INVITE, "Meera Iyer");
    // It may be revoked there, so the line is gone on the way back.
    expect(screen.queryByText(/already has an invite/)).toBeNull();

    api.createInvitation.mockRejectedValueOnce(
      refused("CLIENT_ENDED", { relationshipId: RELATIONSHIP }),
    );
    press("Create invite");
    await screen.findByText(/You’ve coached Meera before/);
    press("Open client");
    expect(props.onOpenClient).toHaveBeenCalledWith(RELATIONSHIP);
  });

  it("asks before losing what was typed, and never after the invite is made", async () => {
    const props = await openAdd();
    fillIn();
    press("Back");
    expect(await screen.findByText("Leave without inviting?")).toBeTruthy();
    expect(props.onBack).not.toHaveBeenCalled();
    press("Keep editing");
    press("Create invite");
    await screen.findByText("Invite ready for Meera");
    press("Back");
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it("starts empty for the next client", async () => {
    await openAdd();
    fillIn();
    press("Create invite");
    await screen.findByText("Invite ready for Meera");
    press("Invite another client");
    expect((screen.getByTestId("add-client-name") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("add-client-email") as HTMLInputElement).value).toBe("");
  });

  it("shows the questions, and offers no choice when there is one form", async () => {
    api.listOnboardingFormTemplates.mockResolvedValue(templates(fitbudForm));
    api.getOnboardingFormTemplate.mockResolvedValue(
      onboardingFormTemplateDetailSchema.parse({
        ...fitbudForm,
        versions: [
          {
            id: uuid(40),
            templateId: FITBUD_FORM,
            key: "mvp",
            version: 1,
            scope: "global",
            fields: [
              { id: "goals", type: "textarea", label: "Goals", required: true },
              { id: "limitations", type: "textarea", label: "Limitations", required: false },
            ],
            createdAt: AT,
          },
        ],
      }),
    );
    await openAdd();
    expect(screen.queryByTestId("add-client-form")).toBeNull();
    fireEvent.click(screen.getByTestId("add-client-questions"));
    expect(await screen.findByText("Limitations")).toBeTruthy();
    expect(screen.getByText("2 questions")).toBeTruthy();
    expect(screen.getAllByText("Optional")).toHaveLength(1);
  });

  it("still invites when the forms can't be read, and lets the server pick", async () => {
    api.listOnboardingFormTemplates.mockRejectedValue(new Error("down"));
    render(<AddClientScreen onBack={vi.fn()} onOpenInvitation={vi.fn()} onOpenClient={vi.fn()} />);
    expect(await screen.findByText("Couldn’t load your intake forms.")).toBeTruthy();
    fillIn();
    press("Create invite");
    await screen.findByText("Invite ready for Meera");
    expect(api.createInvitation.mock.calls[0]?.[0]).not.toHaveProperty("onboardingFormTemplateId");
  });
});

describe("an invite that is waiting", () => {
  async function openInvite() {
    const props = { onBack: vi.fn(), onOpenClient: vi.fn() };
    render(<InvitationScreen invitationId={INVITE} displayName="Meera Iyer" {...props} />);
    return props;
  }

  it("reminds on WhatsApp, with the details of the invite", async () => {
    await openInvite();
    expect(await screen.findByText("Waiting for Meera to join")).toBeTruthy();
    expect(screen.getByText("Invited Thu 24 Dec")).toBeTruthy();
    expect(screen.getByText("+91 98765 43210")).toBeTruthy();
    expect(await screen.findByText("FitBud standard intake")).toBeTruthy();
    press("Remind on WhatsApp");
    await waitFor(() =>
      expect(whatsApp).toHaveBeenCalledWith({
        phoneE164: "919876543210",
        draftText: "Hi Meera, please accept your FitBud invitation so we can start onboarding.",
      }),
    );
  });

  it("asks before replacing the link, then shows the new one to send", async () => {
    await openInvite();
    await screen.findByText("Waiting for Meera to join");
    fireEvent.click(screen.getByTestId("invitation-new-link"));
    expect(await screen.findByText("Create a new link?")).toBeTruthy();
    expect(api.reissueInvitation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("invitation-confirm"));
    expect(await screen.findByText("New link for Meera")).toBeTruthy();
    expect(screen.getByText("fitbud.app/i/abc")).toBeTruthy();

    // Revoke now means the new invite, not the one the page was opened with.
    api.getInvitation.mockResolvedValue(invitation({ id: NEXT_INVITE }));
    fireEvent.click(screen.getByTestId("invitation-revoke"));
    fireEvent.click(await screen.findByTestId("invitation-confirm"));
    await waitFor(() => expect(api.revokeInvitation).toHaveBeenCalledWith(NEXT_INVITE));
  });

  it("goes back once the invite is revoked", async () => {
    const props = await openInvite();
    await screen.findByText("Waiting for Meera to join");
    fireEvent.click(screen.getByTestId("invitation-revoke"));
    expect(await screen.findByText("Revoke Meera’s invite?")).toBeTruthy();
    fireEvent.click(screen.getByTestId("invitation-confirm"));
    await waitFor(() => expect(props.onBack).toHaveBeenCalledTimes(1));
    expect(api.revokeInvitation).toHaveBeenCalledWith(INVITE);
  });

  it("never revokes someone who joined in the meantime: it opens their page", async () => {
    const props = await openInvite();
    await screen.findByText("Waiting for Meera to join");
    api.getInvitation.mockResolvedValue(
      invitation({
        status: "accepted",
        coachingRelationshipId: RELATIONSHIP,
        onboardingStatus: "onboarding_pending",
      }),
    );
    fireEvent.click(screen.getByTestId("invitation-revoke"));
    fireEvent.click(await screen.findByTestId("invitation-confirm"));
    expect(await screen.findByText("Meera has joined")).toBeTruthy();
    expect(api.revokeInvitation).not.toHaveBeenCalled();
    press("Open Meera’s page");
    expect(props.onOpenClient).toHaveBeenCalledWith(RELATIONSHIP);
  });

  it("an expired link is replaced without a question", async () => {
    api.getInvitation.mockResolvedValue(invitation({ expiresAt: inDays(-1) }));
    await openInvite();
    expect(await screen.findByText("The link has expired")).toBeTruthy();
    expect(screen.queryByText("Remind on WhatsApp")).toBeNull();
    press("Create a new link");
    expect(await screen.findByText("New link for Meera")).toBeTruthy();
  });

  it("keeps the question open when it fails, and says a replaced invite is closed", async () => {
    await openInvite();
    await screen.findByText("Waiting for Meera to join");
    fireEvent.click(screen.getByTestId("invitation-new-link"));
    api.reissueInvitation.mockRejectedValueOnce(new TypeError("Network request failed"));
    fireEvent.click(await screen.findByTestId("invitation-confirm"));
    expect(await screen.findByText("You’re offline. Try again when you’re back.")).toBeTruthy();
    // The lost answer did replace it.
    api.getInvitation.mockResolvedValue(invitation({ status: "revoked" }));
    fireEvent.click(screen.getByTestId("invitation-confirm"));
    expect(await screen.findByText("This invite is closed")).toBeTruthy();
    expect(api.reissueInvitation).toHaveBeenCalledTimes(1);
  });

  it("offers another try when it can't be read", async () => {
    api.getInvitation.mockRejectedValueOnce(new Error("down"));
    await openInvite();
    expect(await screen.findByText("Couldn’t load the invite")).toBeTruthy();
    press("Try again");
    expect(await screen.findByText("Waiting for Meera to join")).toBeTruthy();
  });
});
