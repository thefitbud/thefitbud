// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shiftMonths, weeksOf } from "./calendar";
import { DateInput, type DateInputProps } from "./DateInput";

describe("the sums behind the calendar", () => {
  it("starts weeks on Monday and is always six weeks high", () => {
    const november = weeksOf("2026-11");
    expect(november).toHaveLength(6);
    expect(november[0]).toEqual([null, null, null, null, null, null, "2026-11-01"]);
    expect(weeksOf("2027-02")[0]![0]).toBe("2027-02-01");
  });

  it("keeps to the last day of a shorter month", () => {
    expect(shiftMonths("2026-12-31", 2)).toBe("2027-02-28");
    expect(shiftMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(shiftMonths("2027-01-15", -12)).toBe("2026-01-15");
  });
});

describe("DateInput", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 9, 21, 9), toFake: ["Date"] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function open(props: Partial<DateInputProps> = {}) {
    const onChange = vi.fn();
    render(<DateInput aria-label="Starts" value="2026-10-28" onChange={onChange} {...props} />);
    const field = screen.getByRole("button", { name: "Starts" });
    fireEvent.click(field);
    return { field, onChange };
  }
  const key = (name: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key: name, ...more });
  const on = () => (document.activeElement as HTMLElement).dataset.date;

  it("reads as words and opens on the chosen day", () => {
    const { field } = open();
    expect(field.textContent).toBe("Wed 28 Oct");
    expect(screen.getByRole("dialog", { name: "Choose a date" })).toBeTruthy();
    expect(on()).toBe("2026-10-28");
    expect(screen.getByRole("button", { name: "Wed 28 Oct", pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wed 21 Oct" }).getAttribute("aria-current")).toBe("date");
  });

  it("walks days, weeks and months with the keyboard", () => {
    const { onChange, field } = open();
    key("ArrowDown");
    expect(on()).toBe("2026-11-04");
    key("Home");
    expect(on()).toBe("2026-11-02");
    key("PageDown");
    expect(on()).toBe("2026-12-02");
    fireEvent.click(document.activeElement!);
    expect(onChange).toHaveBeenCalledWith("2026-12-02");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it("does not go past the first and last day", () => {
    open({ min: "2026-10-26", max: "2026-10-30" });
    key("ArrowUp");
    expect(on()).toBe("2026-10-26");
    expect((screen.getByRole("button", { name: "Sun 25 Oct" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Today" }) as HTMLButtonElement).disabled).toBe(true);
    for (const name of ["Previous month", "Next month"]) {
      const step = screen.getByRole("button", { name });
      expect(step.getAttribute("aria-disabled"), name).toBe("true");
      fireEvent.click(step);
      expect(on()).toBe("2026-10-26");
    }
  });

  it("keeps the keys after the last month is reached, or a press beside the days", () => {
    const around = vi.fn();
    window.addEventListener("keydown", around);
    open({ max: "2026-11-30" });
    const next = screen.getByRole("button", { name: "Next month" });
    next.focus();
    fireEvent.click(next);
    expect(next.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(next);
    act(() => screen.getByRole("dialog").focus());
    key("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    // The dialog around the field would have closed too.
    expect(around).not.toHaveBeenCalled();
    window.removeEventListener("keydown", around);
  });

  it("goes to another month by its name", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /^October 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next year" }));
    fireEvent.click(screen.getByRole("button", { name: "March 2027" }));
    expect(on()).toBe("2027-03-28");
  });

  it("can be cleared only where that is allowed", () => {
    const { onChange } = open({ clearable: true });
    fireEvent.click(screen.getByRole("button", { name: "Clear date" }));
    expect(onChange).toHaveBeenCalledWith("");
    cleanup();
    open();
    expect(screen.queryByRole("button", { name: "Clear date" })).toBeNull();
  });

  it("closes with Escape and changes nothing", () => {
    const { onChange, field } = open();
    act(() => key("Escape"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });
});
