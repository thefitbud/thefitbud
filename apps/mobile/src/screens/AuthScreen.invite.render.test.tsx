/**
 * A signed-out native open of fitbud://invite/<token> must show Join, not Sign in.
 * Harness: happy-dom plus react-native-web. Linking is the render mock.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const TOKEN = "fitbud-demo-anita-invite-pending";
const EMAIL = "anita.invite@demo.fitbud.test";

const getInvitationPreview = vi.fn();

let auth: Record<string, unknown>;

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});

vi.mock("../lib/stage1Api", () => ({
  stage1Api: () => ({
    startOtp: vi.fn(),
    login: vi.fn(),
    verifyOtp: vi.fn(),
    resetPassword: vi.fn(),
    setPassword: vi.fn(),
    getInvitationPreview,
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

beforeEach(() => {
  auth = mockAuth();
  getInvitationPreview.mockReset();
  getInvitationPreview.mockResolvedValue({
    trainerDisplayName: "Rahul Verma",
    status: "pending",
  });
  vi.mocked(Linking.getInitialURL).mockReset();
  vi.mocked(Linking.getInitialURL).mockResolvedValue(null);
  vi.mocked(Linking.addEventListener).mockReset();
  vi.mocked(Linking.addEventListener).mockReturnValue({ remove: vi.fn() } as never);
});

describe("AuthScreen invite deep links", () => {
  it("enters invite mode from a native invite URL on cold start", async () => {
    vi.mocked(Linking.getInitialURL).mockResolvedValue(
      `fitbud://invite/${TOKEN}?email=${encodeURIComponent(EMAIL)}`,
    );

    render(<AuthScreen />);

    expect(await screen.findByRole("button", { name: "Join Rahul" })).toBeTruthy();
    expect(screen.queryByText("Sign in with a code instead")).toBeNull();
    expect(screen.getByText(EMAIL)).toBeTruthy();
  });

  it("enters invite mode from a warm url event and Back to sign in still works", async () => {
    let onUrl: ((event: { url: string }) => void) | undefined;
    vi.mocked(Linking.addEventListener).mockImplementation((_event, handler) => {
      onUrl = handler as (event: { url: string }) => void;
      return { remove: vi.fn() } as never;
    });

    render(<AuthScreen />);
    expect(screen.getByText("Sign in with a code instead")).toBeTruthy();

    onUrl?.({ url: `fitbud://invite/${TOKEN}?email=${encodeURIComponent(EMAIL)}` });

    expect(await screen.findByRole("button", { name: "Join Rahul" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    await waitFor(() => {
      expect(screen.getByText("Sign in with a code instead")).toBeTruthy();
    });
  });
});
