/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { WelcomePage } from "./WelcomePage";

const refreshMe = vi.fn();
const updateTrainerProfile = vi.fn();
const listOnboardingFormTemplates = vi.fn();
const getOnboardingFormTemplate = vi.fn();
const createInvitation = vi.fn();
const listPlanTemplates = vi.fn();
const listCheckinFormTemplates = vi.fn();

vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({
    me: {
      timezone: "Asia/Kolkata",
      trainerProfile: { displayName: null, whatsappE164: null },
      permittedRoles: ["trainer"],
    },
    refreshMe,
  }),
}));

vi.mock("../hooks/useOnline", () => ({
  useOnline: () => true,
}));

vi.mock("../lib/stage1-api", () => ({
  stage1Api: {
    updateTrainerProfile: (...args: unknown[]) => updateTrainerProfile(...args),
  },
}));

vi.mock("../lib/api", () => ({
  apiClient: {
    listOnboardingFormTemplates: (...args: unknown[]) =>
      listOnboardingFormTemplates(...args),
    getOnboardingFormTemplate: (...args: unknown[]) =>
      getOnboardingFormTemplate(...args),
    createInvitation: (...args: unknown[]) => createInvitation(...args),
    listPlanTemplates: (...args: unknown[]) => listPlanTemplates(...args),
    listCheckinFormTemplates: (...args: unknown[]) =>
      listCheckinFormTemplates(...args),
  },
}));

vi.mock("../lib/idempotency", () => ({
  createIdempotencyKey: () => "idem-test",
}));

beforeEach(() => {
  sessionStorage.clear();
  updateTrainerProfile.mockResolvedValue({});
  refreshMe.mockResolvedValue(undefined);
  const plan = (title: string, templateType: string, ownership = "global") => ({
    id: title,
    title,
    templateType,
    ownership,
  });
  listPlanTemplates.mockResolvedValue({
    items: [
      plan("Beginner full body", "workout"),
      plan("Home fat-loss circuit", "workout"),
      plan("Upper / lower", "workout"),
      plan("Push, pull, legs", "workout"),
      plan("Vegetarian North Indian", "nutrition"),
    ],
    nextCursor: null,
  });
  listCheckinFormTemplates.mockResolvedValue({
    items: [{ id: "c1", ownership: "global", name: "Weekly check-in" }],
    nextCursor: null,
  });
  listOnboardingFormTemplates.mockResolvedValue({
    items: [
      {
        id: "tmpl-1",
        ownership: "global",
        trainerUserId: null,
        name: "Default onboarding",
        description: null,
        latestVersionId: "ver-1",
        latestVersionNumber: 3,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    nextCursor: null,
  });
  getOnboardingFormTemplate.mockResolvedValue({
    id: "tmpl-1",
    ownership: "global",
    trainerUserId: null,
    name: "FitBud standard intake",
    description: null,
    latestVersionId: "ver-1",
    latestVersionNumber: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    versions: [
      {
        id: "ver-1",
        version: 3,
        fields: [{ id: "f1", label: "Goals", required: true, type: "text" }],
      },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWelcome(path = "/welcome?capture=welcome") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/" element={<div data-testid="home-route">home</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WelcomePage first-run", () => {
  it("shows profile step with stepper, IST label, and helpers", () => {
    renderWelcome();

    expect(screen.getByTestId("screen-TW-02")).toBeTruthy();
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Your coaching profile" })).toBeTruthy();
    expect(screen.getByText("This is what your clients see.")).toBeTruthy();
    expect(
      screen.getByText("Shown to clients in the app and in reminders."),
    ).toBeTruthy();
    expect(
      screen.getByText("Clients use this to reach you on WhatsApp."),
    ).toBeTruthy();
    expect(screen.getByText("+91")).toBeTruthy();
    expect(screen.getByLabelText("Time zone").textContent).toBe(
      "India Standard Time (IST) · detected",
    );
    // Nothing is stored yet, so nothing claims to be.
    expect(document.querySelector(".welcome-draft-note")).toBeNull();
    expect(screen.queryByText("Asia/Kolkata")).toBeNull();
  });

  it("advances to template cards then invite copy", async () => {
    renderWelcome();

    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Nova Coach" },
    });
    fireEvent.change(screen.getByPlaceholderText(/98765/i), {
      target: { value: "9876500999" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Your starting templates" }),
      ).toBeTruthy();
    });
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
    expect(document.querySelector(".welcome-draft-note")?.textContent).toBe(
      "Profile saved · you can do the rest later",
    );
    // The cards name what the library really holds, not a fixed list.
    expect(
      await screen.findByRole("heading", { name: "4 workout plans" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "1 meal plan" })).toBeTruthy();
    expect(screen.getByText("Beginner full body")).toBeTruthy();
    expect(screen.getByText("and 1 more")).toBeTruthy();
    expect(screen.queryByText("Push, pull, legs")).toBeNull();
    expect(screen.getByText("FitBud standard intake")).toBeTruthy();
    expect(screen.getByText("Weekly check-in")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^back$/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Invite your first client" }),
      ).toBeTruthy();
    });
    expect(screen.getByTestId("welcome-invite-form")).toBeTruthy();
    expect(
      screen.getByText("Used to sign in and for sign-in codes."),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Intake form" }).textContent).toBe(
        "FitBud standard intake",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /^back$/i }));
    expect(
      screen.getByRole("heading", { name: "Your starting templates" }),
    ).toBeTruthy();
  });

  it("keeps the template step usable when the library can't load", async () => {
    sessionStorage.setItem(
      "fitbud.welcome.draft",
      JSON.stringify({ step: 2, displayName: "Nova", whatsapp: "", timezone: "Asia/Kolkata" }),
    );
    listPlanTemplates.mockRejectedValue(new Error("offline"));
    renderWelcome();
    expect(await screen.findByText("Weekly check-in")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Workout plans" })).toBeTruthy();
    expect(
      screen.getAllByText("You'll find these under Templates.").length,
    ).toBe(2);
    expect(screen.getByRole("button", { name: /^continue$/i })).toBeTruthy();
  });

  it("ends the first invite with a link to share, then Home", async () => {
    sessionStorage.setItem(
      "fitbud.welcome.draft",
      JSON.stringify({ step: 3, displayName: "Nova", whatsapp: "", timezone: "Asia/Kolkata" }),
    );
    createInvitation.mockResolvedValue({
      id: "inv-1",
      inviteUrl: "https://app.example.test/join/abc",
      recipientEmail: "asha@example.test",
      recipientDisplayName: "Asha Rao",
      recipientWhatsappE164: "+919876500123",
    });
    renderWelcome();
    fireEvent.change(await screen.findByLabelText(/^Client name$/), {
      target: { value: "Asha Rao" },
    });
    fireEvent.change(screen.getByLabelText(/^Email$/), {
      target: { value: "asha@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create invite/i }));

    expect(
      await screen.findByRole("heading", { name: "Invite ready for Asha" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Send the invite" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /copy invite link/i })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /send on whatsapp/i }).getAttribute("href"),
    ).toContain("wa.me");
    fireEvent.click(screen.getByRole("link", { name: /go to home/i }));
    expect(await screen.findByTestId("home-route")).toBeTruthy();
    expect(sessionStorage.getItem("fitbud.welcome.draft")).toBeNull();
  });

  it("skip finishes on the centred You're set screen", async () => {
    sessionStorage.setItem(
      "fitbud.welcome.draft",
      JSON.stringify({
        step: 3,
        displayName: "Nova Coach",
        whatsapp: "9876500999",
        timezone: "Asia/Kolkata",
      }),
    );
    renderWelcome();

    await waitFor(() => {
      expect(screen.getByTestId("welcome-invite-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /skip for now/i }));

    expect(screen.getByTestId("welcome-done")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "You're set" })).toBeTruthy();
    expect(
      screen.getByText("FitBud will show you who needs attention here."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: /go to home/i })).toBeTruthy();
    expect(screen.queryByText(/Step 3 of 3/)).toBeNull();
  });

  it("requires a WhatsApp number before continuing", async () => {
    renderWelcome();
    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Nova Coach" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/WhatsApp number/i);
    });
    expect(updateTrainerProfile).not.toHaveBeenCalled();
  });

  it("shows inline WhatsApp field error on profile", async () => {
    renderWelcome();
    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Nova Coach" },
    });
    fireEvent.change(screen.getByPlaceholderText(/98765/i), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/10-digit/i);
    });
  });
});
