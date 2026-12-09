/**
 * MFX-1: the workout preview follows the system scheme (`<Screen v3>`), so it is
 * not a light island under system Dark Mode (D-W12-12).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Appearance } from "react-native";
import { themes } from "@fitbud/ui-mobile";
import { mockAuth, render, screen } from "../test/render";
import { ThemeProvider } from "../providers/ThemeProvider";
import { WorkoutOverviewScreen } from "./WorkoutOverviewScreen";

const auth = mockAuth({
  me: { timezone: "Asia/Kolkata" },
  api: { getWorkoutAssignment: vi.fn(() => new Promise(() => undefined)) },
});

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});

afterEach(() => vi.restoreAllMocks());

function backLabelColor(system: "light" | "dark"): string {
  vi.spyOn(Appearance, "getColorScheme").mockReturnValue(system);
  render(
    <ThemeProvider>
      <WorkoutOverviewScreen assignmentId="a1" onBack={() => undefined} />
    </ThemeProvider>,
  );
  const label = screen.getByText("Workout");
  return getComputedStyle(label).color;
}

function toRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 1.00)`;
}

describe("WorkoutOverviewScreen theme", () => {
  it("uses dark tokens under system dark", () => {
    expect(backLabelColor("dark")).toBe(toRgb(themes.dark.colors.coach));
  });

  it("uses light tokens under system light", () => {
    expect(backLabelColor("light")).toBe(toRgb(themes.light.colors.coach));
  });
});
