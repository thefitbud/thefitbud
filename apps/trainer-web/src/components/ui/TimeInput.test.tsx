// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { optionsOf, pickOption } from "../../test/fields";
import { TimeInput, timesFor } from "./TimeInput";

afterEach(cleanup);

const values = (typed: string) => timesFor(typed).map((row) => row.value);

describe("timesFor", () => {
  it("reads a time the way people type it", () => {
    expect(values("8")).toEqual(["08:00", "08:30", "20:00", "20:30"]);
    expect(values("810")).toEqual(["08:10", "20:10"]);
    expect(values("8.10 pm")).toEqual(["20:10"]);
    expect(values("8:1")).toEqual(["08:10", "20:10"]);
    expect(values("7am")).toEqual(["07:00", "07:30"]);
    expect(values("20:10")).toEqual(["20:10"]);
    expect(values("1")).toEqual(["13:00", "13:30", "01:00", "01:30"]);
    expect(values("12:15")).toEqual(["12:15", "00:15"]);
    expect(values("0:05")).toEqual(["00:05"]);
  });

  it("offers nothing for what is not a time", () => {
    for (const typed of ["", "lunch", "25", "8:75", "14 pm"]) expect(values(typed)).toEqual([]);
  });
});

describe("TimeInput", () => {
  it("lists the half hours from the morning on", () => {
    render(<TimeInput aria-label="Time" value="08:00" onChange={() => {}} />);
    const rows = optionsOf(screen.getByRole("combobox", { name: "Time" }));
    expect(rows).toHaveLength(48);
    expect(rows[0]!.value).toBe("05:00");
    expect(rows.at(-1)!.value).toBe("04:30");
  });

  it("shows a time between two rows in its place, and can be cleared", () => {
    const onChange = vi.fn();
    render(<TimeInput aria-label="Time" value="08:10" emptyLabel="No time yet" onChange={onChange} />);
    const field = screen.getByRole("combobox", { name: "Time" });
    expect(field.textContent).toMatch(/8:10 am/i);
    const rows = optionsOf(field).map((row) => row.value);
    expect(rows.slice(rows.indexOf("08:10") - 1, rows.indexOf("08:10") + 2)).toEqual([
      "08:00",
      "08:10",
      "08:30",
    ]);
    pickOption(field, "");
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("takes a typed time with Enter", () => {
    const onChange = vi.fn();
    render(<TimeInput aria-label="Time" value="" onChange={onChange} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Time" }));
    const box = screen.getByRole("combobox", { name: "Type a time, like 8:10" });
    fireEvent.change(box, { target: { value: "2:15" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("14:15");
  });
});
