/**
 * Joining from an invite (TR-02a, TR-02b, TR-01c), step by step, against the
 * API's own error codes. Harness: happy-dom plus react-native-web.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import { ApiClientError } from "@fitbud/api-client";
import { act, fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const TOKEN = "invite-token-for-test";
const EMAIL = "meera@example.com";

let auth: Record<string, unknown>;
const getInvitationPreview = vi.fn();
const startOtp = vi.fn();
const verifyOtp = vi.fn();
const acceptInvitation = vi.fn();

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});
const s1 = { getInvitationPreview, startOtp, verifyOtp };
vi.mock("../lib/stage1Api", () => ({ stage1Api: () => s1 }));

const { AcceptInviteScreen } = await import("./AcceptInviteScreen");

const refused = (status: number, code: string, message = "Refused.") =>
  new ApiClientError({ status, code, message, requestId: "r1" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const enterCode = (value: string) => type("6-digit code", value);

const onBackToSignIn = vi.fn();
function open(props: Partial<Parameters<typeof AcceptInviteScreen>[0]> = {}) {
  return render(
    <AcceptInviteScreen
      initialToken={TOKEN}
      initialEmail={EMAIL}
      onBackToSignIn={onBackToSignIn}
      {...props}
    />,
  );
}

function fill(mobile = "98765 43210") {
  type("Your name", "Meera Iyer");
  type("Mobile number", mobile);
  type("Create a password", "Str0ng-enough");
  fireEvent.click(screen.getByTestId("agreement-tick-terms"));
  fireEvent.click(screen.getByTestId("agreement-tick-privacy"));
}

async function toCode(mobile?: string) {
  open();
  await screen.findByRole("button", { name: "Join Rahul" });
  fill(mobile);
  press("Join Rahul");
  await screen.findByRole("heading", { name: "Enter your code" });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(Linking.getInitialURL).mockResolvedValue(null);
  vi.mocked(Linking.addEventListener).mockReturnValue({ remove: vi.fn() } as never);
  getInvitationPreview.mockResolvedValue({ trainerDisplayName: "Rahul Verma", status: "pending" });
  startOtp.mockResolvedValue({ sent: true });
  verifyOtp.mockResolvedValue({ purpose: "invite", otpProof: "proof-1" });
  acceptInvitation.mockResolvedValue({ token: "session", tokenKind: "test" });
  auth = mockAuth({ api: { acceptInvitation } });
});

describe("an invite that is over says so at once", () => {
  it.each([
    ["expired", "This invite has expired"],
    ["revoked", "This invite is no longer active"],
    ["accepted", "This invite was already used"],
  ])("%s", async (status, title) => {
    getInvitationPreview.mockResolvedValue({ trainerDisplayName: "Rahul Verma", status });
    open();
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(document.body.textContent).toContain("Rahul");
    expect(screen.queryByLabelText("Create a password")).toBeNull();
    press("Sign in");
    expect(onBackToSignIn).toHaveBeenCalledTimes(1);
  });

  it("an unknown link can be pasted again, whole or as its code", async () => {
    getInvitationPreview.mockRejectedValueOnce(refused(404, "INVITATION_NOT_FOUND"));
    open();
    await screen.findByRole("heading", { name: "We can't find this invite" });
    press("Paste the link");
    type("Invite link or code", "https://app.example.com/invite/second-token?email=other%40example.com");
    press("Continue");
    expect(await screen.findByRole("button", { name: "Join Rahul" })).toBeTruthy();
    expect(getInvitationPreview).toHaveBeenLastCalledWith("second-token");
    expect(screen.getByText("other@example.com")).toBeTruthy();
  });

  it("a failed read is not an expired invite: the form stays", async () => {
    getInvitationPreview.mockRejectedValue(new TypeError("Network request failed"));
    open();
    expect(await screen.findByText("Your coach invited you to coaching on FitBud")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join" })).toBeTruthy();
  });
});

describe("details", () => {
  it("says what is missing next to each field and sends nothing", async () => {
    open();
    await screen.findByRole("button", { name: "Join Rahul" });
    type("Mobile number", "98765");
    press("Join Rahul");
    for (const text of [
      "Enter your name.",
      "Enter all 10 digits, or leave this empty.",
      "Use at least 8 characters.",
      "Check the details marked above.",
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(startOtp).not.toHaveBeenCalled();
    type("Your name", "Meera");
    expect(screen.queryByText("Enter your name.")).toBeNull();
  });

  it("a code that could not be sent stays on the form with the reason", async () => {
    startOtp.mockRejectedValue(new TypeError("Network request failed"));
    open();
    await screen.findByRole("button", { name: "Join Rahul" });
    fill();
    press("Join Rahul");
    expect(
      await screen.findByText("Couldn't reach FitBud. Check your connection and try again."),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Enter your code" })).toBeNull();
  });

  it("an invite without an email asks for it", async () => {
    open({ initialEmail: null });
    await screen.findByRole("button", { name: "Join Rahul" });
    fill();
    press("Join Rahul");
    expect(screen.getByText("Enter the email your coach invited.")).toBeTruthy();
    type("Email", EMAIL);
    press("Join Rahul");
    await waitFor(() => expect(startOtp).toHaveBeenCalledWith({ identifier: EMAIL, purpose: "invite" }));
  });
});

describe("the emailed code", () => {
  it("six digits confirm the email and join, with everything the client gave", async () => {
    await toCode();
    enterCode("482913");
    await screen.findByRole("heading", { name: "Email confirmed" });
    expect(screen.getByText("Setting things up with Rahul…")).toBeTruthy();
    expect(verifyOtp).toHaveBeenCalledWith({ identifier: EMAIL, purpose: "invite", code: "482913" });
    await waitFor(() => expect(auth.signInWithToken).toHaveBeenCalledTimes(1));
    // Joined: the invite must not open again once this sign-in is through.
    expect(auth.keepInvite).toHaveBeenLastCalledWith(null);
    expect(acceptInvitation.mock.calls[0]![0]).toMatchObject({
      token: TOKEN,
      displayName: "Meera Iyer",
      password: "Str0ng-enough",
      otpProof: "proof-1",
      mobileE164: "+919876543210",
    });
  });

  it("a wrong code keeps the page; the next one can be typed at once", async () => {
    verifyOtp.mockRejectedValueOnce(refused(401, "OTP_INVALID"));
    await toCode();
    enterCode("000000");
    expect(
      await screen.findByText("That code didn't work. Check the latest email or resend."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    // The boxes are full of the refused code: the next digit starts a new one.
    enterCode("0000004");
    expect((screen.getByLabelText("6-digit code") as HTMLInputElement).value).toBe("4");
    expect(screen.queryByTestId("invite-verify-error")).toBeNull();
    enterCode("482913");
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(1));
  });

  it("no answer is not a wrong code: the same digits can be tried again", async () => {
    verifyOtp.mockRejectedValueOnce(new TypeError("Network request failed"));
    await toCode();
    enterCode("482913");
    expect(
      await screen.findByText("Couldn't reach FitBud. Check your connection and try again."),
    ).toBeTruthy();
    press("Try again");
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(1));
  });

  it("back to the form and on again keeps the code that was just sent", async () => {
    await toCode();
    press("Back");
    press("Join Rahul");
    await screen.findByRole("heading", { name: "Enter your code" });
    expect(startOtp).toHaveBeenCalledTimes(1);
  });

  it("a wrong code is gone after going back and on again", async () => {
    verifyOtp.mockRejectedValueOnce(refused(401, "OTP_INVALID"));
    await toCode();
    enterCode("000000");
    await screen.findByTestId("invite-verify-error");
    press("Back");
    press("Join Rahul");
    await screen.findByRole("heading", { name: "Enter your code" });
    expect((screen.getByLabelText("6-digit code") as HTMLInputElement).value).toBe("");
    expect(startOtp).toHaveBeenCalledTimes(1);
  });

  it("back while the code is checked stops there; Join then uses what was changed", async () => {
    let answer: ((result: { purpose: string; otpProof: string }) => void) | undefined;
    verifyOtp.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await toCode();
    enterCode("482913");
    press("Back");
    await act(async () => answer?.({ purpose: "invite", otpProof: "proof-1" }));
    expect(acceptInvitation).not.toHaveBeenCalled();
    type("Your name", "Meera I");
    press("Join Rahul");
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(1));
    expect(acceptInvitation.mock.calls[0]![0]).toMatchObject({ displayName: "Meera I", otpProof: "proof-1" });
    expect(startOtp).toHaveBeenCalledTimes(1);
  });

  it("an answer for one invite never lands on another opened meanwhile", async () => {
    let onUrl: ((event: { url: string }) => void) | undefined;
    vi.mocked(Linking.addEventListener).mockImplementation((_event, handler) => {
      onUrl = handler as (event: { url: string }) => void;
      return { remove: vi.fn() } as never;
    });
    let refuse: ((error: unknown) => void) | undefined;
    acceptInvitation.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    await toCode();
    enterCode("482913");
    await screen.findByTestId("invite-joining");
    getInvitationPreview.mockResolvedValue({ trainerDisplayName: "Priya Shah", status: "pending" });
    act(() => onUrl?.({ url: "fitbud://invite/priya-token?email=meera%40example.com" }));
    await screen.findByRole("button", { name: "Join Priya" });
    await act(async () => refuse?.(refused(409, "INVITATION_EXPIRED")));
    expect(screen.queryByText("This invite has expired")).toBeNull();
    expect(screen.getByRole("button", { name: "Join Priya" })).toBeTruthy();
  });

  it("a number another account uses is said at the field, and needs no second code", async () => {
    acceptInvitation.mockRejectedValueOnce(refused(409, "MOBILE_IN_USE"));
    await toCode();
    enterCode("482913");
    expect(
      await screen.findByText(
        "Another FitBud account already uses this number. Use a different one, or leave it empty.",
      ),
    ).toBeTruthy();
    type("Mobile number", "98765 00000");
    press("Join Rahul");
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(2));
    expect(acceptInvitation.mock.calls[1]![0]).toMatchObject({
      mobileE164: "+919876500000",
      otpProof: "proof-1",
    });
    expect(startOtp).toHaveBeenCalledTimes(1);
  });

  it("an email that has an account says so, and Sign in keeps the invite", async () => {
    acceptInvitation.mockRejectedValueOnce(refused(409, "ACCOUNT_EXISTS"));
    await toCode();
    enterCode("482913");
    expect(await screen.findByRole("heading", { name: "You already have an account" })).toBeTruthy();
    expect(
      screen.getByText("This email already has a FitBud account. Sign in to join your coach."),
    ).toBeTruthy();
    expect(auth.keepInvite).not.toHaveBeenCalled();
    press("Sign in");
    expect(auth.keepInvite).toHaveBeenCalledWith({ token: TOKEN, email: EMAIL });
    expect(onBackToSignIn).toHaveBeenCalledWith(EMAIL);
  });

  it("a proof the API no longer takes asks for a new code", async () => {
    acceptInvitation.mockRejectedValueOnce(refused(401, "OTP_PROOF_INVALID"));
    await toCode();
    enterCode("482913");
    await screen.findByText(/We couldn't match this email to the invite/);
    press("Join Rahul");
    expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeTruthy();
    expect(startOtp).toHaveBeenCalledTimes(2);
    expect(acceptInvitation).toHaveBeenCalledTimes(1);
  });

  it.each([
    [409, "INVITATION_EXPIRED", "This invite has expired"],
    [410, "INVITATION_REVOKED", "This invite is no longer active"],
    [401, "UNAUTHENTICATED", "This invite was already used"],
  ])("%s %s at the last step ends on its page", async (status, code, title) => {
    acceptInvitation.mockRejectedValueOnce(refused(status, code));
    await toCode();
    enterCode("482913");
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
  });
});

describe("signed in without a coach", () => {
  beforeEach(() => {
    auth = mockAuth({ api: { acceptInvitation }, accessToken: "tok" });
  });

  it("asks for the invite, and offers a way out", async () => {
    render(<AcceptInviteScreen />);
    expect(await screen.findByRole("heading", { name: "Join your coach" })).toBeTruthy();
    press("Sign out");
    expect(auth.signOutKeepingLogs).toHaveBeenCalledTimes(1);
  });

  it("a new link opened meanwhile replaces the one on screen", async () => {
    let onUrl: ((event: { url: string }) => void) | undefined;
    vi.mocked(Linking.addEventListener).mockImplementation((_event, handler) => {
      onUrl = handler as (event: { url: string }) => void;
      return { remove: vi.fn() } as never;
    });
    open({ onBackToSignIn: undefined as never });
    await screen.findByRole("button", { name: "Join Rahul" });
    getInvitationPreview.mockResolvedValue({ trainerDisplayName: "Priya Shah", status: "pending" });
    act(() => onUrl?.({ url: "fitbud://invite/priya-token" }));
    expect(await screen.findByRole("button", { name: "Join Priya" })).toBeTruthy();
    // Signed in, the account's own email and password are not asked again.
    expect(screen.queryByLabelText("Create a password")).toBeNull();
  });
});
