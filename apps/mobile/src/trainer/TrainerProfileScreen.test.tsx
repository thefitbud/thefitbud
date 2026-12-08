import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Appearance } from "react-native";
import { themes } from "@fitbud/ui-mobile";
import { ThemeProvider } from "../providers/ThemeProvider";
import { ApiClientError, USER_FACING_OFFLINE } from "@fitbud/api-client";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const setPassword = vi.fn();
const auth = mockAuth({
  api: { setPassword },
  me: {
    email: "rahul.coach@demo.fitbud.test",
    timezone: "Asia/Kolkata",
    trainerProfile: {
      displayName: "Rahul Verma",
      whatsappE164: "+919820041736",
    },
  },
});
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));

import { TrainerProfileScreen } from "./TrainerProfileScreen";

function openPasswordForm() {
  const onBack = vi.fn();
  render(<TrainerProfileScreen onBack={onBack} />);
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  fireEvent.change(screen.getByLabelText("Current password"), {
    target: { value: "OldPassword-1" },
  });
  fireEvent.change(screen.getByLabelText("New password"), {
    target: { value: "NewPassword-2" },
  });
  return onBack;
}

describe("trainer profile change password (frame 55)", () => {
  beforeEach(() => setPassword.mockReset());

  it("shows the current-password copy when INVALID_CREDENTIALS proves it", async () => {
    setPassword.mockRejectedValueOnce(
      new ApiClientError({
        code: "INVALID_CREDENTIALS",
        message: "Current password is incorrect.",
        requestId: "r1",
        status: 401,
      }),
    );
    openPasswordForm();
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await screen.findByText("That isn't your current password.");
    expect(setPassword).toHaveBeenCalledWith({
      currentPassword: "OldPassword-1",
      newPassword: "NewPassword-2",
    });
  });

  it("shows offline copy, not a raw code, for network failures", async () => {
    setPassword.mockRejectedValueOnce(new Error("network down"));
    openPasswordForm();
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await screen.findByText(USER_FACING_OFFLINE);
  });

  it("returns to Profile after success", async () => {
    setPassword.mockResolvedValue(undefined);
    openPasswordForm();
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await screen.findByText("Password updated.");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => screen.getByText("Mobile / WhatsApp"));
  });
});

describe("trainer profile layout (D-MFX1-17)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("edits name and mobile, and keeps email and timezone read-only", () => {
    render(<TrainerProfileScreen onBack={vi.fn()} />);
    expect(screen.getByLabelText("Name").hasAttribute("readonly")).toBe(false);
    expect(screen.getByLabelText("Mobile / WhatsApp").hasAttribute("readonly")).toBe(false);
    expect(screen.getByLabelText("Email").hasAttribute("readonly")).toBe(true);
    expect(screen.getByLabelText("Timezone").hasAttribute("readonly")).toBe(true);
    expect((screen.getByLabelText("Timezone") as HTMLInputElement).value).toBe("India (IST)");
  });

  it("keeps Cancel and Save as header actions; Save waits for a change", () => {
    const onBack = vi.fn();
    render(<TrainerProfileScreen onBack={onBack} />);
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rahul V" } });
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("uses no input text larger than the body size", () => {
    render(<TrainerProfileScreen onBack={vi.fn()} />);
    const size = window.getComputedStyle(screen.getByLabelText("Name")).fontSize;
    expect(Number.parseFloat(size)).toBeLessThanOrEqual(17);
  });

  it("renders with dark tokens when the system scheme is dark", () => {
    vi.spyOn(Appearance, "getColorScheme").mockReturnValue("dark");
    render(
      <ThemeProvider>
        <TrainerProfileScreen onBack={vi.fn()} />
      </ThemeProvider>,
    );
    const n = (hex: string, i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
    const ink = themes.dark.colors.ink;
    const expected = `rgba(${n(ink, 1)}, ${n(ink, 3)}, ${n(ink, 5)}, 1.00)`;
    expect(window.getComputedStyle(screen.getByLabelText("Name")).color).toBe(expected);
  });

  describe.each(["light", "dark"] as const)("header actions in %s", (scheme) => {
    const hex = (c: string) => {
      const n = (i: number) => Number.parseInt(c.slice(i, i + 2), 16);
      return `rgba(${n(1)}, ${n(3)}, ${n(5)}, 1.00)`;
    };
    function renderScheme() {
      vi.spyOn(Appearance, "getColorScheme").mockReturnValue(scheme);
      render(
        <ThemeProvider>
          <TrainerProfileScreen onBack={vi.fn()} />
        </ThemeProvider>,
      );
    }
    const colorOf = (label: string) =>
      window.getComputedStyle(screen.getByText(label)).color;

    it("paints Cancel and Save with the brand token", () => {
      renderScheme();
      const brand = hex(themes[scheme].colors.brand);
      expect(colorOf("Cancel")).toBe(brand);
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rahul V" } });
      expect(colorOf("Save")).toBe(brand);
    });

    it("dims a disabled Save brand at 0.4 opacity, not ink4", () => {
      renderScheme();
      const save = screen.getByText("Save");
      expect(colorOf("Save")).toBe(hex(themes[scheme].colors.brand));
      expect(colorOf("Save")).not.toBe(hex(themes[scheme].colors.ink4));
      expect(window.getComputedStyle(save).opacity).toBe("0.4");
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rahul V" } });
      expect(window.getComputedStyle(screen.getByText("Save")).opacity).not.toBe("0.4");
    });
  });
});
