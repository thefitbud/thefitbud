import { describe, expect, it, vi } from "vitest";
import { createInvitationRequestSchema } from "@fitbud/contracts";
import {
  intakeFormName,
  inviteErrors,
  inviteRequest,
  inviteState,
  invitedFormName,
  loadIntakeForms,
  phoneText,
  readPhone,
} from "./inviteModel";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("the number a coach types", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["+91 098765 43210", "+919876543210"],
    ["9198765432", "+919198765432"],
    ["+971 50 123 4567", "+971501234567"],
    ["00971501234567", "+971501234567"],
  ])("%s is sent as %s", (typed, sent) => {
    expect(readPhone(typed)).toEqual({ phone: sent });
  });

  it("is left out when empty, and refused when it can't be a number", () => {
    expect(readPhone("  ")).toEqual({ phone: null });
    for (const typed of ["98765", "501234567", "98765432101", "+12", "+91 98765432", "abc"]) {
      expect(readPhone(typed), typed).toEqual({ problem: expect.stringMatching(/10-digit/) });
    }
  });

  it("is refused when the server would turn it into an Indian one", () => {
    expect(readPhone("+65 9123 4567")).toEqual({ problem: expect.stringMatching(/can’t save/) });
  });

  it("reads back in groups", () => {
    expect(phoneText("919876543210")).toBe("+91 98765 43210");
    expect(phoneText("971501234567")).toBe("+971501234567");
  });
});

describe("the invite that is sent", () => {
  const form = { name: " Meera Iyer ", email: " meera@example.com ", phone: "", templateId: null };

  it("needs a name and an email that can be one", () => {
    expect(Object.keys(inviteErrors({ ...form, name: " ", email: "" }))).toEqual(["name", "email"]);
    expect(Object.keys(inviteErrors({ ...form, email: "meera@" }))).toEqual(["email"]);
    expect(inviteErrors(form)).toEqual({});
  });

  it("passes the contract, with only what was filled in", () => {
    const request = inviteRequest(form);
    expect(createInvitationRequestSchema.parse(request)).toEqual({
      recipientDisplayName: "Meera Iyer",
      recipientEmail: "meera@example.com",
      sendEmail: true,
    });
    expect(
      createInvitationRequestSchema.parse(
        inviteRequest({ ...form, phone: "9876543210", templateId: uuid(1) }),
      ),
    ).toMatchObject({ recipientWhatsapp: "+919876543210", onboardingFormTemplateId: uuid(1) });
  });
});

describe("where an invite stands", () => {
  const now = new Date("2026-12-26T10:00:00.000Z");
  const later = "2026-12-30T10:00:00.000Z";
  it("is expired by its date even while the server still says pending", () => {
    expect(inviteState({ status: "pending", expiresAt: later }, now)).toBe("waiting");
    expect(inviteState({ status: "pending", expiresAt: "2026-12-25T10:00:00.000Z" }, now)).toBe("expired");
    expect(inviteState({ status: "expired", expiresAt: later }, now)).toBe("expired");
    expect(inviteState({ status: "accepted", expiresAt: later }, now)).toBe("joined");
    expect(inviteState({ status: "revoked", expiresAt: later }, now)).toBe("closed");
  });
});

describe("intake forms", () => {
  const form = (n: number, over: Record<string, unknown> = {}) => ({
    id: uuid(n),
    ownership: "trainer",
    trainerUserId: uuid(99),
    name: `Form ${n}`,
    description: null,
    latestVersionId: uuid(n + 100),
    latestVersionNumber: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  });
  const fitbud = form(3, { ownership: "global", trainerUserId: null, name: "Default onboarding" });
  const api = () => ({
    listOnboardingFormTemplates: vi.fn(async (query?: { cursor?: string }) =>
      query?.cursor
        ? { items: [fitbud], nextCursor: null }
        : { items: [form(1), form(2)], nextCursor: "next" },
    ),
    getOnboardingFormTemplate: vi.fn(async (id: string) => ({
      versions: id === uuid(2) ? [{ id: uuid(500) }, { id: uuid(102) }] : [],
    })),
  });

  it("reads every page and puts FitBud's own first, under the name the web shows", async () => {
    const forms = await loadIntakeForms(api() as never);
    expect(forms.map(intakeFormName)).toEqual(["FitBud standard intake", "Form 1", "Form 2"]);
  });

  it("names the form of an invite, also when the form changed since", async () => {
    const reads = api();
    expect(await invitedFormName(reads as never, uuid(101))).toBe("Form 1");
    expect(reads.getOnboardingFormTemplate).not.toHaveBeenCalled();
    expect(await invitedFormName(reads as never, uuid(500))).toBe("Form 2");
    expect(await invitedFormName(reads as never, uuid(501))).toBeNull();
  });
});
