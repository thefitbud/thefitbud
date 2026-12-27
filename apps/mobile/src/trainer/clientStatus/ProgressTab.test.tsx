/** The coach's Progress tab keeps its own cards after sharing them with the client's (F-MFX1-7 C). */
import { expect, it, vi } from "vitest";
import { stepsRangeResponseSchema, strengthReadModelSchema } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { addDays, localDateInTimezone, startOfWeekMonday } from "../../lib/dates";
import { fireEvent, mockAuth, render, screen } from "../../test/render";

const RID = "1b65e3ad-84cf-4fe1-a546-0d62656c2c79";
const ZONE = "Asia/Kolkata";
const today = localDateInTimezone(ZONE);
const monday = startOfWeekMonday(today);

const api = {
  getStrength: vi.fn(async () =>
    strengthReadModelSchema.parse({
      exercises: [
        {
          exerciseId: "squat",
          name: "Squat",
          chartBy: "load_kg",
          sessions: 1,
          plannedSessions: 1,
          points: [{ localDate: today, topLoadKg: 60, reps: 5, totalReps: 15, volumeKg: 900 }],
        },
      ],
      workoutsPerWeek: [-21, -14, -7, 0].map((back, i) => ({
        weekStart: addDays(monday, back),
        count: i,
        planned: 4,
      })),
      notCharted: { sets: 0, items: [] },
    }),
  ),
  getClientSteps: vi.fn(async () =>
    stepsRangeResponseSchema.parse({
      relationshipId: RID,
      target: 8000,
      from: addDays(today, -6),
      to: today,
      days: [
        {
          localDate: today,
          steps: 3204,
          source: "apple_health",
          syncedAt: "2026-12-27T06:00:00.000Z",
        },
      ],
    }),
  ),
};
const auth = mockAuth({ api });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));

const { ProgressTab } = await import("./ProgressTab");

it("spells out this week, lists the lifts and shows the saved days of the week", async () => {
  render(
    <ProgressTab
      relationshipId={RID}
      progress={{ measurements: [], entries: [], media: [] }}
      first="Aarav"
      zone={ZONE}
      startedAt={null}
      refreshKey={0}
    />,
  );
  await screen.findByText("Training consistency");
  expect(screen.getByText(/^This week · /)).toBeTruthy();
  expect(screen.getByText("3 of 4 workouts finished")).toBeTruthy();
  expect(screen.getByText("1 exercise logged · last 12 weeks")).toBeTruthy();

  await screen.findByText("Daily steps");
  expect(api.getClientSteps).toHaveBeenCalledWith(RID, "7d");
  const weekday = formatCivilDate(today).split(" ")[0]!;
  expect(screen.getByText(`${weekday} · 3,204 steps`)).toBeTruthy();
  expect(screen.queryByTestId("steps-chart")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Exercise progress" }));
  expect(await screen.findByRole("button", { name: /^Squat, 1 session/ })).toBeTruthy();
});
