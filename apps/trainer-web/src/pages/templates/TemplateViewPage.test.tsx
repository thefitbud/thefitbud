/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@fitbud/api-client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getPlanTemplate: vi.fn(),
  getCheckinFormTemplate: vi.fn(),
  getOnboardingFormTemplate: vi.fn(),
  createPlanTemplate: vi.fn(),
  forkPlanTemplate: vi.fn(),
  listClients: vi.fn(),
}));

const signedIn = vi.hoisted(() => ({
  me: { trainerProfile: { displayName: "Rahul Verma" }, timezone: "Asia/Kolkata" },
}));

vi.mock("../../lib/api", () => ({ apiClient: api }));
vi.mock("../../lib/http-api", () => ({ listPlanTemplatesExtended: vi.fn() }));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => signedIn,
  useOptionalAuth: () => signedIn,
}));
vi.mock("../../hooks/useOnline", () => ({ useOnline: () => true }));

// The phone is a lazy chunk; loaded here, it is ready when a test opens it.
import "../../components/phone/PhoneStage";
import { TemplatesHub } from "../TemplatesHub";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

function template(ownership: "global" | "trainer") {
  return {
    id: ID,
    title: "Strength base",
    templateType: "workout",
    ownership,
    trainerUserId: null,
    recordVersion: 1,
    createdAt: "2026-12-24T05:00:00.000Z",
    updatedAt: "2026-12-24T05:00:00.000Z",
    content: {
      workoutDays: [
        {
          id: "d1",
          name: "Upper body A",
          order: 0,
          weekday: 1,
          exercises: [
            {
              id: "e1",
              order: 0,
              name: "Bench press",
              primaryMuscles: [],
              equipment: [],
              setTargets: [
                { order: 0, reps: 10 },
                { order: 1, reps: 8 },
              ],
            },
          ],
        },
      ],
      mealPrescriptions: [],
    },
  };
}

function Path() {
  return <p data-testid="path">{useLocation().pathname}</p>;
}

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/templates/*" element={<TemplatesHub />} />
      </Routes>
      <Path />
    </MemoryRouter>,
  );
}

const path = () => screen.getByTestId("path").textContent;

const setWidth = (width: number) =>
  (window as unknown as { happyDOM: { setViewport(size: { width: number }): void } }).happyDOM.setViewport({ width });

beforeEach(() => {
  setWidth(1024);
  api.getPlanTemplate.mockResolvedValue(template("global"));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("template preview (D-WEB-24)", () => {
  it("shows a FitBud template read only, with no way to edit it", async () => {
    open(`/templates/workouts/${ID}`);
    expect(await screen.findByRole("heading", { level: 1, name: "Strength base" })).toBeTruthy();
    expect(screen.getByText("Workout · FitBud template · read only")).toBeTruthy();
    expect(screen.getByText("1 training day · 2 sets per week · Edited Thu 24 Dec")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use for client" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make a copy" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Edit/ })).toBeNull();
    // Nothing to type into, and every set shows when sets differ.
    expect(screen.queryAllByRole("textbox")).toEqual([]);
    expect(screen.getByText("10, 8")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Templates" }).getAttribute("href")).toBe("/templates");
  });

  it("keeps a phone beside a wide page, on the day the page shows", async () => {
    const wide = template("global");
    const [first] = wide.content.workoutDays;
    wide.content.workoutDays.push({ ...first!, id: "d2", name: "Lower body A", order: 1, weekday: 3 });
    api.getPlanTemplate.mockResolvedValue(wide);
    setWidth(1440);
    open(`/templates/workouts/${ID}`);
    const phone = within(await screen.findByRole("region", { name: "Trainee phone preview" }));
    expect(await phone.findByRole("button", { name: "Upper body A, workout details" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview on a phone" })).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /^Wed/ }));
    expect(phone.getByRole("button", { name: "Lower body A, workout details" })).toBeTruthy();
  });

  it("redirects a FitBud template's /edit to the preview", async () => {
    open(`/templates/workouts/${ID}/edit`);
    await waitFor(() => expect(path()).toBe(`/templates/workouts/${ID}`));
    expect(await screen.findByText("Workout · FitBud template · read only")).toBeTruthy();
  });

  it("forks a FitBud template and opens the copy in the builder", async () => {
    api.forkPlanTemplate.mockResolvedValue({ id: "copy-1" });
    open(`/templates/workouts/${ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Make a copy" }));
    const modal = await screen.findByRole("dialog", { name: "Make a copy" });
    fireEvent.click(within(modal).getByRole("button", { name: "Make a copy" }));
    await waitFor(() => expect(path()).toBe("/templates/workouts/copy-1/edit"));
    expect(api.createPlanTemplate).not.toHaveBeenCalled();
  });

  it("offers Edit on the trainer's own template and copies it as a new one", async () => {
    api.getPlanTemplate.mockResolvedValue(template("trainer"));
    api.createPlanTemplate.mockResolvedValue({ id: "copy-2" });
    open(`/templates/workouts/${ID}`);
    expect(await screen.findByText("Workout · Your template")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make a copy" }));
    const modal = await screen.findByRole("dialog", { name: "Make a copy" });
    fireEvent.click(within(modal).getByRole("button", { name: "Make a copy" }));
    await waitFor(() => expect(path()).toBe("/templates/workouts/copy-2/edit"));
    expect(api.createPlanTemplate).toHaveBeenCalledWith(
      {
        title: "Strength base (copy)",
        templateType: "workout",
        content: template("trainer").content,
      },
      expect.any(String),
    );
    expect(api.forkPlanTemplate).not.toHaveBeenCalled();
  });

  it("keeps the error and retry when a template can't be loaded", async () => {
    api.getPlanTemplate.mockRejectedValue(new Error("boom"));
    open(`/templates/workouts/${ID}`);
    expect(await screen.findByRole("button", { name: /try again|retry/i })).toBeTruthy();
    expect(screen.queryByText("boom")).toBeNull();
    expect(screen.queryByRole("button", { name: "Use for client" })).toBeNull();
  });

  it("says a deleted template is gone and leads back, with nothing to retry", async () => {
    api.getPlanTemplate.mockRejectedValue(
      new ApiClientError({
        status: 404,
        code: "TEMPLATE_NOT_FOUND",
        message: "Template not found.",
        requestId: "req-1",
      }),
    );
    open(`/templates/workouts/${ID}`);
    expect(await screen.findByText("This template isn't here any more")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Templates" }).getAttribute("href")).toBe(
      "/templates",
    );
    expect(screen.queryByRole("button", { name: /try again|retry/i })).toBeNull();
  });
});

describe("form preview (D-WEB-24)", () => {
  const form = (ownership: "global" | "trainer") => ({
    id: ID,
    name: "Weekly check-in",
    ownership,
    trainerUserId: null,
    latestVersionId: "v2",
    latestVersionNumber: 2,
    updatedAt: "2026-12-24T05:00:00.000Z",
    versions: [
      { id: "v1", version: 1, fields: [{ id: "old", type: "yes_no", label: "Old", required: true }] },
      {
        id: "v2",
        version: 2,
        fields: [
          {
            id: "q1",
            type: "single_choice",
            label: "How was sleep?",
            required: false,
            options: [
              { id: "a", label: "Good" },
              { id: "b", label: "Poor" },
            ],
          },
        ],
      },
    ],
  });

  it("lists the live version's questions in plain words, with no editor for FitBud's", async () => {
    api.getCheckinFormTemplate.mockResolvedValue(form("global"));
    open(`/templates/checkins/${ID}`);
    const questions = within(await screen.findByRole("list", { name: "Questions" }));
    expect(questions.getByRole("heading", { name: "How was sleep?" })).toBeTruthy();
    expect(questions.getByText("Pick one · Optional")).toBeTruthy();
    expect(questions.getByText("Poor")).toBeTruthy();
    expect(questions.queryByText("Old")).toBeNull();
    expect(screen.getByText(/Version 2 is live\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use for client" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Edit/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Preview on a phone" }));
    const phone = within(screen.getByRole("dialog", { name: "Weekly check-in" }));
    const poor = await phone.findByRole("button", { name: "Poor" });
    fireEvent.click(poor);
    expect(poor.getAttribute("aria-pressed")).toBe("true");
  });

  it("redirects a FitBud intake form's /edit to the preview", async () => {
    api.getOnboardingFormTemplate.mockResolvedValue(form("global"));
    open(`/templates/onboarding/${ID}/edit`);
    await waitFor(() => expect(path()).toBe(`/templates/onboarding/${ID}`));
    expect(await screen.findByText("Intake form · FitBud form · read only")).toBeTruthy();
  });
});
