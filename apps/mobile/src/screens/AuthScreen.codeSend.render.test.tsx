/**
 * CU21: the Maestro code sign-in types the email on the password screen, then
 * taps "Sign in with a code instead" and "Send code". The 6-digit field is
 * rendered only after `startOtp` resolves. That request uses AuthScreen's
 * identifier, which the password screen used to keep to itself, so Send code
 * bailed with "Enter your mobile number or email." and the field never appeared.
 *
 * The harness is happy-dom plus react-native-web (CU6). It proves the text and
 * labels Maestro matches. It does not drive a device.
 */
import { BackHandler, Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "../test/render";

const QA_EMAIL = "qa+ontrack@thefitbud.com";

const startOtp = vi.fn();

const auth = {
  api: {},
  signInWithToken: vi.fn(),
  errorMessage: null as string | null,
  clearError: vi.fn(),
};

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});

vi.mock("../lib/stage1Api", () => ({
  stage1Api: () => ({
    startOtp,
    login: vi.fn(),
    verifyOtp: vi.fn(),
    resetPassword: vi.fn(),
    setPassword: vi.fn(),
  }),
}));

vi.mock("../providers/ConfigProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../providers/ConfigProvider");
  return {
    ...actual,
    useConfig: () => ({ config: null, loading: false, refresh: async () => undefined }),
  };
});

const { AuthScreen } = await import("./AuthScreen");

function typeEmail(value: string) {
  fireEvent.change(screen.getByLabelText("Mobile number or email"), {
    target: { value },
  });
}

describe("code sign-in after typing on the password screen", () => {
  beforeEach(() => {
    startOtp.mockReset();
    startOtp.mockResolvedValue({ sent: true, channels: ["email"] });
    auth.clearError.mockClear();
  });

  it("sends the typed email and shows the 6-digit field", async () => {
    render(<AuthScreen />);

    typeEmail(QA_EMAIL);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a code instead" }));

    expect(screen.getByLabelText("Mobile number or email")).toHaveProperty("value", QA_EMAIL);
    expect(screen.queryByLabelText("6-digit code")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Send code" }));

    expect(startOtp).toHaveBeenCalledWith({
      identifier: QA_EMAIL,
      purpose: "login",
    });
    await waitFor(() => {
      expect(screen.getByLabelText("6-digit code")).toBeTruthy();
    });
    expect(screen.queryByText("Enter your mobile number or email.")).toBeNull();
  });

  it("does not request a code when the email was never typed", async () => {
    render(<AuthScreen />);

    fireEvent.click(screen.getByRole("button", { name: "Sign in with a code instead" }));
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));

    expect(startOtp).not.toHaveBeenCalled();
    expect(screen.getByText("Enter your mobile number or email.")).toBeTruthy();
    expect(screen.queryByLabelText("6-digit code")).toBeNull();
  });
});

describe("a code asked for with a mobile number (D-MFX1-40)", () => {
  beforeEach(() => {
    startOtp.mockReset();
    startOtp.mockResolvedValue({ sent: true, channels: ["email"] });
  });

  it("says it went to the account's email, to sign in and to reset the password", async () => {
    render(<AuthScreen />);
    typeEmail("+91 98450 11223");
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a code instead" }));
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(
      (await screen.findByText(/^Sent to the email address on your account\./)).textContent,
    ).toBe("Sent to the email address on your account. Check spam if it isn't there.");
    expect(screen.queryByText(/98450/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    fireEvent.click(screen.getByRole("button", { name: "Forgot password" }));
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(
      await screen.findByText(
        "Sent to the email address on your account. Check spam if it isn't there.",
      ),
    ).toBeTruthy();
  });
});

describe("Android's Back on the sign-in pages (D-MFX1-50)", () => {
  const realOS = Platform.OS;
  let listener: (() => boolean | null | undefined) | null = null;
  const pressBack = (): boolean => {
    let handled = false;
    act(() => {
      handled = listener?.() ?? false;
    });
    return handled;
  };
  beforeEach(() => {
    startOtp.mockReset();
    startOtp.mockResolvedValue({ sent: true, channels: ["email"] });
    (Platform as { OS: string }).OS = "android";
    vi.spyOn(BackHandler, "addEventListener").mockImplementation(((
      _event: string,
      next: () => boolean | null | undefined,
    ) => {
      listener = next;
      return { remove: () => (listener = null) };
    }) as never);
  });
  afterEach(() => {
    (Platform as { OS: string }).OS = realOS;
    vi.restoreAllMocks();
  });

  it("goes from the code to the address, then to Sign in, and only then leaves", async () => {
    render(<AuthScreen />);
    expect(pressBack()).toBe(false);
    typeEmail(QA_EMAIL);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a code instead" }));
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    await screen.findByLabelText("6-digit code");
    expect(pressBack()).toBe(true);
    expect(screen.getByRole("button", { name: "Send code" })).toBeTruthy();
    expect(pressBack()).toBe(true);
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(pressBack()).toBe(false);
  });

  it("goes from Reset password to Sign in", () => {
    render(<AuthScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Forgot password" }));
    expect(screen.getByRole("heading", { name: "Reset password" })).toBeTruthy();
    expect(pressBack()).toBe(true);
    expect(screen.getByLabelText("Password")).toBeTruthy();
  });
});
