/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckinFieldDefinition, OnboardingFieldDefinition, PlanContent } from "@fitbud/contracts";

vi.mock("../../auth/AuthProvider", () => ({
  useOptionalAuth: () => ({
    me: { trainerProfile: { displayName: "Rahul Verma" }, timezone: "Asia/Kolkata" },
  }),
}));

// The phone is a lazy chunk; loaded here, it is ready when a test opens it.
import "./PhoneStage";
import { PhonePreview, PhonePreviewDialog } from "./PhonePreview";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const squat = {
  id: uuid(1),
  order: 0,
  name: "Back squat",
  instructions: null,
  primaryMuscles: [],
  secondaryMuscles: [],
  equipment: [],
  difficulty: null,
  setTargets: [0, 1].map((order) => ({
    id: uuid(10 + order),
    order,
    reps: 5,
    loadLabel: "60 kg",
    rpe: null,
    restSeconds: 90,
  })),
};

const food = (name: string, kcal: number, protein: number) => ({
  snapshotKind: "legacy",
  name,
  classification: null,
  basis: null,
  canonical: null,
  serving: { label: "1 katori", unit: "portion", conversionScaled: null },
  quantityScaled: 1_000_000,
  calculated: {
    energyKcalScaled: kcal * 1_000_000,
    proteinScaled: protein * 1_000_000,
    carbsScaled: 0,
    fatScaled: 0,
    partial: false,
  },
});

const meal = (n: number, name: string, localTime: string, item: ReturnType<typeof food>) => ({
  id: uuid(n),
  order: n,
  name,
  mealType: "lunch",
  applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
  localTime,
  scheduleHint: null,
  instructions: null,
  photoRequired: false,
  required: true,
  items: [item],
});

const plan = {
  workoutDays: [
    { id: uuid(2), order: 0, name: "Lower A", weekday: 1, required: true, instructions: "Slow on the way down.", exercises: [squat] },
    { id: uuid(3), order: 1, name: "Lower B", weekday: 4, required: true, instructions: null, exercises: [squat] },
  ],
  mealPrescriptions: [
    meal(20, "Breakfast", "08:00", food("Poha", 300, 12)),
    meal(21, "Lunch", "13:00", food("Dal rice", 500, 20)),
  ],
} as unknown as PlanContent;

const ask = (id: string, type: string, label: string, more: object = {}) =>
  ({ id, type, label, required: false, ...more }) as unknown as CheckinFieldDefinition;

const form = [
  ask("weight", "measurement", "Body weight", { measurementType: "body_weight_kg", unit: "kg" }),
  ask("front", "photo_intent", "Front photo", { photoSlot: "front" }),
  ask("energy", "scale_1_5", "Energy"),
  ask("win", "short_text", "One win this week"),
];

/** The phone, once its code has arrived. */
async function phone() {
  await screen.findByRole("group", { name: "Phone screen" });
  return within(screen.getByRole("region", { name: "Trainee phone preview" }));
}
const tap = (inside: ReturnType<typeof within>, name: string | RegExp) =>
  fireEvent.click(inside.getByRole("button", { name }));

let request: ReturnType<typeof vi.fn>;

beforeEach(() => {
  request = vi.fn(() => Promise.reject(new Error("The phone never calls the API")));
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  cleanup();
  expect(request).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("a workout on the phone", () => {
  it("counts a ticked set, and starts over on request", async () => {
    render(<PhonePreview kind="plan" content={plan} weekday={1} />);
    const app = await phone();
    expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();

    tap(app, "Start workout");
    expect(app.getByLabelText("0 of 2 sets")).toBeTruthy();
    tap(app, /^Log set 1 ·/);
    expect(app.getByLabelText("1 of 2 sets")).toBeTruthy();
    expect(app.getByText("300")).toBeTruthy(); // 60 kg × 5
    expect(app.getByRole("timer").getAttribute("aria-label")).toBe("Rest, 1:30 left");

    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    expect((await phone()).getByRole("button", { name: "Start workout" })).toBeTruthy();
    expect(screen.queryByLabelText("1 of 2 sets")).toBeNull();
  });

  it("follows the day and the half shown on the page", async () => {
    const { rerender } = render(<PhonePreview kind="plan" content={plan} weekday={1} tab="workout" />);
    const app = await phone();
    tap(app, "Start workout");

    rerender(<PhonePreview kind="plan" content={plan} weekday={4} tab="workout" />);
    expect(app.getByRole("button", { name: "Lower B, workout details" })).toBeTruthy();
    await waitFor(() => expect(app.queryByRole("button", { name: "Finish workout" })).toBeNull());

    rerender(<PhonePreview kind="plan" content={plan} tab="diet" />);
    expect(app.getByRole("button", { name: "Breakfast, planned" })).toBeTruthy();
  });
});

describe("meals on the phone", () => {
  it("adds a meal eaten as planned to the day", async () => {
    render(<PhonePreview kind="plan" content={plan} tab="diet" />);
    const app = await phone();
    expect(app.getByRole("img", { name: "0 of 800 kcal eaten" })).toBeTruthy();
    expect(app.getByText("0 of 2 logged")).toBeTruthy();

    tap(app, "Eaten as planned");
    expect(app.getByRole("img", { name: "300 of 800 kcal eaten" })).toBeTruthy();
    expect(app.getByText("1 of 2 logged")).toBeTruthy();
    expect(app.getByText("12 / 32 g")).toBeTruthy();
    expect(app.getByRole("button", { name: "Breakfast, logged" })).toBeTruthy();
  });

  it("marks every total as at least when a planned food has no figures", async () => {
    const plain = food("Sattu drink", 0, 0);
    const unknown = { ...plain, calculated: null } as unknown as typeof plain;
    const holed = {
      ...plan,
      mealPrescriptions: [...plan.mealPrescriptions, meal(22, "Snack", "17:00", unknown)],
    } as unknown as PlanContent;
    render(<PhonePreview kind="plan" content={holed} tab="diet" />);
    const app = await phone();
    expect(app.getByRole("img", { name: /^≥ 0/ })).toBeTruthy();
    expect(app.queryByText(/kcal left/)).toBeNull();
    expect(app.getByText("≥ 0 / 32 g")).toBeTruthy();
  });

  it("shows only the empty card on a day with no meals", async () => {
    const weekdays = {
      ...plan,
      mealPrescriptions: plan.mealPrescriptions.map((one) => ({ ...one, applicableWeekdays: [] })),
    } as unknown as PlanContent;
    render(<PhonePreview kind="plan" content={weekdays} tab="diet" />);
    const app = await phone();
    expect(app.getByText("No meals planned today")).toBeTruthy();
    expect(app.queryByRole("group", { name: "Meals shown" })).toBeNull();
    expect(app.queryByText("Nutrition")).toBeNull();
  });
});

describe("a form on the phone", () => {
  it("moves to the question chosen in the builder and keeps what was typed", async () => {
    const { rerender } = render(<PhonePreview kind="checkin" fields={form} pickedIds={["weight"]} />);
    const app = await phone();
    expect(app.getByText(/step 1 of 3/)).toBeTruthy();

    rerender(<PhonePreview kind="checkin" fields={form} pickedIds={["win"]} />);
    await waitFor(() => expect(app.getByText(/step 3 of 3/)).toBeTruthy());
    const win = app.getByRole("textbox", { name: /One win this week/ });
    expect(win.closest("[data-question]")?.className).toMatch(/is-picked/);
    fireEvent.change(win, { target: { value: "Walked daily" } });

    // The label changes as the trainer types; a half-written question leaves the last whole form up.
    const renamed = form.map((field) => (field.id === "win" ? { ...field, label: "Best moment" } : field));
    rerender(<PhonePreview kind="checkin" fields={renamed} pickedIds={["win"]} />);
    rerender(<PhonePreview kind="checkin" fields={null} pickedIds={["win"]} />);
    expect((app.getByRole("textbox", { name: /Best moment/ }) as HTMLInputElement).value).toBe("Walked daily");
  });

  it("asks an intake question the way the app does", async () => {
    const options = ["Mon", "Tuesday"].map((label) => ({ id: label, label }));
    const intake = [
      ask("days", "multiple_choice", "Which days can you train?", { options }),
      ask("sleep", "number", "Hours of sleep"),
      ask("goal", "short_text", "Main goal", { maxLength: 40 }),
    ] as unknown as OnboardingFieldDefinition[];
    render(<PhonePreview kind="onboarding" fields={intake} />);
    const app = await phone();

    // Seven days, whatever the options are called; "Tuesday" is not one the app can send.
    const days = within(app.getByRole("group", { name: "Which days can you train?" })).getAllByRole("button");
    expect(days.map((day) => day.textContent)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    fireEvent.click(days[0]!);
    fireEvent.click(days[1]!);
    expect(days.map((day) => day.getAttribute("aria-pressed")).slice(0, 2)).toEqual(["true", "false"]);

    tap(app, "Increase Hours of sleep");
    expect(within(app.getByRole("group", { name: "Hours of sleep" })).getByText("7")).toBeTruthy();
    expect((app.getByRole("textbox", { name: "Main goal" }) as HTMLInputElement).maxLength).toBe(40);
  });

  it("closes the app's own sheet on Escape before the dialog around it", async () => {
    const onClose = vi.fn();
    render(<PhonePreviewDialog title="Weekly check-in" kind="checkin" fields={form} onClose={onClose} />);
    const app = await phone();
    tap(app, "Front photo, add photo");
    const sheet = app.getByRole("group", { name: "Front photo" });

    fireEvent.keyDown(sheet, { key: "Escape" });
    await waitFor(() => expect(app.queryByRole("group", { name: "Front photo" })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
