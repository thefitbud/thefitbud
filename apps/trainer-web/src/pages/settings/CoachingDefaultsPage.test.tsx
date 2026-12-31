/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CoachingDefaultsPage } from "./CoachingDefaultsPage";
import { readCoachingDefaults } from "../../lib/coachingDefaults";
import { readHomeUpdates } from "../../lib/homePrefs";
import { vi } from "vitest";

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { userId: "trainer-1" } }),
  useOptionalAuth: () => ({ me: { userId: "trainer-1" } }),
}));

describe("CoachingDefaultsPage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("says it only applies to new clients and starts from the product defaults", () => {
    render(<CoachingDefaultsPage />, { wrapper: MemoryRouter });
    expect(screen.getByText("For new clients only")).toBeTruthy();
    expect(screen.getByText(/already set up keep their own settings/)).toBeTruthy();
    expect((screen.getByLabelText("Check-in frequency") as HTMLSelectElement).value).toBe(
      "weekly",
    );
  });

  it("saves the trainer's defaults for later clients", async () => {
    render(<CoachingDefaultsPage />, { wrapper: MemoryRouter });
    fireEvent.change(screen.getByLabelText("Goal"), { target: { value: " Build strength " } });
    fireEvent.change(screen.getByLabelText("Check-in frequency"), {
      target: { value: "biweekly" },
    });
    fireEvent.change(screen.getByLabelText("Meal photos"), {
      target: { value: "all_meals" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Ask for effort after workouts" }));
    fireEvent.click(screen.getByRole("button", { name: "Save defaults" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Defaults saved."));
    const saved = readCoachingDefaults("trainer-1");
    expect(saved).toMatchObject({
      goalShort: "Build strength",
      cadence: "biweekly",
      photoRequirement: "all_meals",
    });
  });

  it("hides and shows Recent changes on Home for this trainer", () => {
    render(<CoachingDefaultsPage />, { wrapper: MemoryRouter });
    const box = screen.getByRole("checkbox", { name: "Show recent changes on Home" });
    // Off until the trainer asks for it (D-WEB-42).
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box);
    expect(screen.getByText("Recent changes shown on Home.")).toBeTruthy();
    expect(readHomeUpdates("trainer-1")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Show recent changes on Home" }));
    expect(screen.getByText("Recent changes hidden on Home.")).toBeTruthy();
    expect(readHomeUpdates("trainer-1")).toBe(false);
  });

  it("ignores a stored value it no longer understands", () => {
    localStorage.setItem(
      "fitbud.trainer.coaching-defaults.trainer-1",
      JSON.stringify({ cadence: "daily", goalShort: 4, requireBodyWeight: true }),
    );
    expect(readCoachingDefaults("trainer-1")).toEqual({ requireBodyWeight: true });
  });
});
