/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WhatsAppRequiredPage } from "./WhatsAppRequiredPage";

const refreshMe = vi.fn();
const signOut = vi.fn();
const updateTrainerProfile = vi.fn();

vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({
    me: {
      timezone: "Asia/Kolkata",
      trainerProfile: { displayName: "Kiran Rao", whatsappE164: null },
    },
    refreshMe,
    signOut,
  }),
}));

vi.mock("../lib/config", () => ({ useConfig: () => ({ config: null }) }));

vi.mock("../lib/stage1-api", () => ({
  stage1Api: {
    updateTrainerProfile: (...args: unknown[]) => updateTrainerProfile(...args),
  },
}));

describe("WhatsAppRequiredPage", () => {
  beforeEach(() => {
    updateTrainerProfile.mockResolvedValue({});
    refreshMe.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("asks for one number with the client hint and no skip", () => {
    render(<WhatsAppRequiredPage />);
    expect(screen.getByTestId("whatsapp-required")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Add your WhatsApp number" })).toBeTruthy();
    expect(screen.getByText("Clients use this to reach you on WhatsApp.")).toBeTruthy();
    expect(screen.getByLabelText("WhatsApp number").getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /skip/i })).toBeNull();
  });

  it("does not save an empty number", async () => {
    render(<WhatsAppRequiredPage />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Add a WhatsApp number so clients can reach you.",
    );
    expect(updateTrainerProfile).not.toHaveBeenCalled();
  });

  it("saves a valid Indian mobile as E.164", async () => {
    render(<WhatsAppRequiredPage />);
    fireEvent.change(screen.getByPlaceholderText(/98765/i), {
      target: { value: "9876543210" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(updateTrainerProfile).toHaveBeenCalled());
    expect(updateTrainerProfile).toHaveBeenCalledWith({
      displayName: "Kiran Rao",
      whatsappE164: "+919876543210",
      timezone: "Asia/Kolkata",
    });
    expect(refreshMe).toHaveBeenCalled();
  });
});
