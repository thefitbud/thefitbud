// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Seg } from "./Seg";
import { Steps } from "./Steps";
import { isWorking } from "./working";

afterEach(cleanup);

const steps = [
  { key: "sent", title: "Invite emailed", done: true },
  { key: "joins", title: "Kabir joins", done: false, action: <button type="button">Send again</button> },
  { key: "review", title: "You review the intake", done: false, action: <button type="button">Review</button> },
];

describe("Steps", () => {
  it("says what is done and marks the one being waited on, with its action only", () => {
    render(<Steps label="Where the invite stands" steps={steps} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.className)).toEqual(["is-done", "is-now", "is-later"]);
    expect(rows[0]!.textContent).toContain("(done)");
    expect(rows[1]!.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
  });

  it("waits on nothing before it has begun", () => {
    render(<Steps label="What happens next" started={false} steps={steps.map((step) => ({ ...step, done: false }))} />);
    expect(screen.getAllByRole("listitem").every((row) => row.className === "is-later")).toBe(true);
  });
});

describe("Seg", () => {
  it("tells the sliding part which choice it stands on", () => {
    const options = [
      { value: "workouts", label: "Workouts" },
      { value: "nutrition", label: "Nutrition" },
    ];
    const { rerender } = render(<Seg aria-label="Show" value="workouts" onChange={() => {}} options={options} />);
    const chosen = () => document.querySelector(".is-on")?.textContent;
    expect(chosen()).toBe("Workouts");
    rerender(<Seg aria-label="Show" value="nutrition" onChange={() => {}} options={options} />);
    expect(chosen()).toBe("Nutrition");
    expect(document.querySelectorAll(".is-on")).toHaveLength(1);
  });
});

describe("isWorking", () => {
  it("is a button that says it is at work, not one that is only off", () => {
    expect(isWorking(true, "Saving…")).toBe(true);
    expect(isWorking(true, "Signing in…")).toBe(true);
    expect(isWorking(true, "Save")).toBe(false);
    expect(isWorking(false, "Saving…")).toBe(false);
    expect(isWorking(true, "Resolve…")).toBe(false);
  });
});
