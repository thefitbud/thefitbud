import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Linking } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import type { LegalAgreementDue } from "@fitbud/contracts";
import { LEGAL_AGREEMENT_COPY, legalAgreementsDue } from "@fitbud/core";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

let auth: Record<string, unknown>;
vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});
vi.mock("../lib/stage1Api", () => ({
  stage1Api: () => ({
    getInvitationPreview: async () => ({ trainerDisplayName: "Rahul Verma", status: "pending" }),
    startOtp,
  }),
}));

const startOtp = vi.fn(async () => undefined);
const { AgreementScreen } = await import("./AgreementScreen");
const { AcceptInviteScreen } = await import("./AcceptInviteScreen");

const dueFor = (role: "trainer" | "trainee", agreed: Array<{ document: string; version: string }> = []) =>
  legalAgreementsDue(role, agreed).map((item): LegalAgreementDue => ({ role, ...item }));
const refs = (due: LegalAgreementDue[]) => due.map(({ document, version }) => ({ document, version }));
const tick = (key: "terms" | "privacy") => screen.getByTestId(`agreement-tick-${key}`);
const failure = (status: number, code: string, message: string) =>
  new ApiClientError({ status, code, message, requestId: "r1" });
const OUT_OF_DATE = "These documents have changed. Read the new version, then agree again.";

const agreeToLegal = vi.fn();
const acceptInvitation = vi.fn();

beforeEach(() => {
  agreeToLegal.mockResolvedValue({ agreementsDue: [] });
  acceptInvitation.mockResolvedValue({ relationship: {}, invitation: {} });
  auth = mockAuth({
    api: { agreeToLegal, acceptInvitation },
    accessToken: "tok",
    applyAgreementsDue: vi.fn(),
    reloadMe: vi.fn(async () => undefined),
  });
});
afterEach(() => {
  agreeToLegal.mockReset();
  acceptInvitation.mockReset();
  startOtp.mockClear();
  vi.restoreAllMocks();
});

describe("AgreementScreen", () => {
  const agree = () => screen.getByRole("button", { name: "Agree and continue" });

  it.each(["trainer", "trainee"] as const)("asks a %s for both boxes, none ticked", async (role) => {
    const due = dueFor(role);
    render(<AgreementScreen role={role} due={due} />);
    expect(screen.getByRole("heading", { name: "Before you start" })).toBeTruthy();
    const boxes = LEGAL_AGREEMENT_COPY.boxes[role];
    expect(screen.getAllByRole("checkbox").map((el) => el.getAttribute("aria-label"))).toEqual([
      boxes.terms,
      boxes.privacy,
    ]);
    expect(tick("terms").getAttribute("aria-checked")).toBe("false");
    expect(tick("privacy").getAttribute("aria-checked")).toBe("false");

    fireEvent.click(tick("terms"));
    fireEvent.click(agree());
    expect(agreeToLegal).not.toHaveBeenCalled();
    fireEvent.click(tick("privacy"));
    expect(tick("privacy").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(agree());
    await waitFor(() => expect(auth.applyAgreementsDue).toHaveBeenCalledWith([]));
    expect(agreeToLegal).toHaveBeenCalledWith({ role, agreements: refs(due) });
  });

  it("opens each document in the app and keeps the ticks", () => {
    const openURL = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
    render(<AgreementScreen role="trainee" due={dueFor("trainee")} />);
    fireEvent.click(tick("terms"));
    for (const { title } of dueFor("trainee")) {
      fireEvent.click(screen.getByLabelText(`${title}, opens in the app`));
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
    }
    expect(openURL).not.toHaveBeenCalled();
    expect(tick("terms").getAttribute("aria-checked")).toBe("true");
  });

  it("opens the public page when this build has an older text, or no text", () => {
    const openURL = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
    const privacy = dueFor("trainee").find((item) => item.document === "privacy")!;
    render(
      <AgreementScreen
        role="trainee"
        due={[
          { ...privacy, version: "2099-01-01", changed: true },
          { role: "trainee", document: "cookies", version: "1", title: "Cookie Policy", path: "/cookies", changed: false },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Our terms have changed" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Privacy Policy, opens in your browser"));
    fireEvent.click(screen.getByLabelText("Cookie Policy, opens in your browser"));
    expect(openURL.mock.calls.map(([url]) => url)).toEqual([
      "https://app.thefitbud.com/privacy",
      "https://app.thefitbud.com/cookies",
    ]);
  });

  it("keeps the ticks when the save fails, and says nothing technical", async () => {
    agreeToLegal.mockRejectedValue(failure(503, "D1_ERROR", "D1_ERROR"));
    render(<AgreementScreen role="trainer" due={dueFor("trainer")} />);
    fireEvent.click(tick("terms"));
    fireEvent.click(tick("privacy"));
    fireEvent.click(agree());
    const error = await screen.findByTestId("agreement-error");
    expect(error.textContent).not.toMatch(/D1|503/);
    expect(tick("terms").getAttribute("aria-checked")).toBe("true");
    expect(auth.applyAgreementsDue).not.toHaveBeenCalled();
    expect(auth.reloadMe).not.toHaveBeenCalled();
  });

  it("loads the newer documents and clears the ticks when these are out of date", async () => {
    agreeToLegal.mockRejectedValue(failure(409, "AGREEMENT_OUT_OF_DATE", OUT_OF_DATE));
    render(<AgreementScreen role="trainer" due={dueFor("trainer")} />);
    fireEvent.click(tick("terms"));
    fireEvent.click(tick("privacy"));
    fireEvent.click(agree());
    expect((await screen.findByTestId("agreement-error")).textContent).toBe(OUT_OF_DATE);
    await waitFor(() => expect(auth.reloadMe).toHaveBeenCalledTimes(1));
    expect(tick("terms").getAttribute("aria-checked")).toBe("false");
  });

  it("lets a person who does not agree sign out, without dropping unsent logs", () => {
    render(<AgreementScreen role="trainee" due={dueFor("trainee")} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.signOutKeepingLogs).toHaveBeenCalledTimes(1);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(agreeToLegal).not.toHaveBeenCalled();
  });
});

describe("Accept invite", () => {
  const join = () => screen.getByRole("button", { name: /^Join/ });
  const due = dueFor("trainee");

  it("does not join, or email a code, before both boxes are ticked", async () => {
    auth.accessToken = null;
    render(<AcceptInviteScreen initialToken="invite-token-for-test" />);
    fireEvent.click(join());
    expect(screen.getByTestId("agreement-missing").textContent).toBe("To join, read these and tick to agree.");
    fireEvent.click(tick("terms"));
    expect(screen.queryByTestId("agreement-missing")).toBeNull();
    fireEvent.click(join());
    expect(screen.getByTestId("agreement-missing")).toBeTruthy();
    expect(startOtp).not.toHaveBeenCalled();
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it("sends what the client agreed to with the invitation", async () => {
    render(<AcceptInviteScreen initialToken="invite-token-for-test" />);
    fireEvent.click(tick("terms"));
    fireEvent.click(tick("privacy"));
    fireEvent.click(join());
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(1));
    expect(acceptInvitation.mock.calls[0]![0]).toMatchObject({
      token: "invite-token-for-test",
      agreements: refs(due),
    });
    await waitFor(() => expect(auth.refreshSession).toHaveBeenCalled());
  });

  it("does not ask a client again who already agreed", async () => {
    auth.me = { permittedRoles: ["trainee"], agreementsDue: [] };
    render(<AcceptInviteScreen initialToken="invite-token-for-test" />);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(join());
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(1));
  });

  it("asks a trainer who joins as a client for the client documents", () => {
    auth.me = { permittedRoles: ["trainer"], agreementsDue: [] };
    render(<AcceptInviteScreen initialToken="invite-token-for-test" />);
    expect(tick("privacy").getAttribute("aria-label")).toBe(LEGAL_AGREEMENT_COPY.boxes.trainee.privacy);
  });
});
