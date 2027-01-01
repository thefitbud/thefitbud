import { describe, expect, it, vi } from "vitest";
import { fireEvent, mockAuth, render, screen, waitFor } from "../test/render";

const updateTrainerProfile = vi.fn();
const reloadMe = vi.fn();
const auth = mockAuth({
  api: { updateTrainerProfile },
  reloadMe,
  me: {
    timezone: "Asia/Kolkata",
    trainerProfile: { displayName: "Kiran Rao", whatsappE164: null },
  },
});
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../lib/stage1Api", () => ({
  stage1Api: () => ({ updateTrainerProfile }),
}));

import { WhatsAppRequiredScreen } from "./WhatsAppRequiredScreen";

describe("WhatsAppRequiredScreen", () => {
  it("asks for the number and does not offer a skip", () => {
    render(<WhatsAppRequiredScreen />);
    expect(screen.getByTestId("whatsapp-required")).toBeTruthy();
    expect(screen.getByText("Add your WhatsApp number")).toBeTruthy();
    expect(screen.getAllByText("Clients use this to reach you on WhatsApp.").length).toBeGreaterThan(0);
    expect(screen.queryByText("Name")).toBeNull();
    expect(screen.queryByRole("button", { name: /skip/i })).toBeNull();
  });

  it("does not save an empty number", async () => {
    render(<WhatsAppRequiredScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Add a WhatsApp number so clients can reach you.")).toBeTruthy();
    expect(updateTrainerProfile).not.toHaveBeenCalled();
  });

  it("saves a valid number and reloads the account", async () => {
    updateTrainerProfile.mockResolvedValue({
      displayName: "Kiran Rao",
      whatsappE164: "+919876543210",
    });
    reloadMe.mockResolvedValue(undefined);
    render(<WhatsAppRequiredScreen />);
    fireEvent.change(screen.getByLabelText("WhatsApp number"), {
      target: { value: "9876543210" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(updateTrainerProfile).toHaveBeenCalled());
    expect(updateTrainerProfile).toHaveBeenCalledWith({
      displayName: "Kiran Rao",
      whatsappE164: "+919876543210",
      timezone: "Asia/Kolkata",
    });
    expect(reloadMe).toHaveBeenCalled();
  });
});
