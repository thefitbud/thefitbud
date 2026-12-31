// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectInput, type SelectOption } from "./Select";

afterEach(cleanup);

const METHODS: SelectOption[] = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank transfer", hint: "NEFT or IMPS" },
  { value: "card", label: "Card" },
];
const CLIENTS: SelectOption[] = Array.from({ length: 14 }, (_, i) => ({ value: `c${i}`, label: `Client ${i}` }));

function Harness({
  options = METHODS,
  start = "cash",
  onChange,
}: {
  options?: SelectOption[];
  start?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(start);
  return (
    <SelectInput
      aria-label="Paid by"
      value={value}
      options={options}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const box = () => screen.getByRole("combobox", { name: "Paid by" });
const listed = () => screen.queryAllByRole("option").map((row) => row.querySelector(".ui-option-text")!.firstChild!.textContent);
const at = () => document.querySelector(".ui-option.is-at")?.getAttribute("data-value");
const key = (name: string) => fireEvent.keyDown(document.activeElement ?? box(), { key: name });

describe("SelectInput", () => {
  it("opens on the choice, and a press on another picks it", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(listed()).toEqual([]);
    fireEvent.click(box());
    expect(listed()).toEqual(["UPI", "Cash", "Bank transfer", "Card"]);
    expect(at()).toBe("cash");
    expect(screen.getByRole("option", { selected: true }).textContent).toBe("Cash");
    fireEvent.click(screen.getByRole("option", { name: /Bank transfer/ }));
    expect(onChange).toHaveBeenCalledWith("bank");
    expect(listed()).toEqual([]);
    expect(box().textContent).toBe("Bank transfer");
    expect(document.activeElement).toBe(box());
  });

  it("works from the keyboard as the browser's own does", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    act(() => box().focus());
    key("ArrowDown");
    expect(at()).toBe("cash");
    key("End");
    expect(at()).toBe("card");
    key("ArrowDown");
    expect(at()).toBe("upi");
    expect(box().getAttribute("aria-activedescendant")).toBe(document.querySelector(".is-at")!.id);
    key("Enter");
    expect(onChange).toHaveBeenCalledWith("upi");
    expect(box().getAttribute("aria-expanded")).toBe("false");
  });

  it("jumps to a name that is typed, and again to the next with the same letter", () => {
    render(<Harness start="upi" />);
    act(() => box().focus());
    key("c");
    expect(at()).toBe("cash");
    vi.useFakeTimers({ now: Date.now() + 2_000 });
    key("c");
    vi.useRealTimers();
    expect(at()).toBe("card");
  });

  it("closes with Escape without a change, and the dialog around it does not hear the key", () => {
    const onChange = vi.fn();
    const around = vi.fn();
    render(
      <div onKeyDown={around}>
        <Harness onChange={onChange} />
      </div>,
    );
    act(() => box().focus());
    key("ArrowDown");
    key("ArrowDown");
    key("Escape");
    expect(listed()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    expect(around).not.toHaveBeenCalled();
  });

  it("has a search in a long list, and says when nothing matches", () => {
    const onChange = vi.fn();
    render(<Harness options={CLIENTS} start="c0" onChange={onChange} />);
    fireEvent.click(box());
    const search = screen.getByRole("combobox", { name: "Search" });
    fireEvent.change(search, { target: { value: "client 13" } });
    expect(listed()).toEqual(["Client 13"]);
    fireEvent.change(search, { target: { value: "zebra" } });
    expect(screen.getByText("No match for “zebra”")).toBeTruthy();
    fireEvent.change(search, { target: { value: "client 13" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("c13");
  });

  it("Tab takes the row the keyboard went to, and nothing when it went nowhere", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} start="" />);
    act(() => box().focus());
    key("ArrowDown");
    key("Tab");
    expect(listed()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    key("ArrowDown");
    key("End");
    key("Tab");
    expect(onChange).toHaveBeenCalledWith("card");
  });

  it("typing on a closed long list opens it with the letter in its search", () => {
    const onChange = vi.fn();
    const around = vi.fn();
    render(
      <div onKeyDown={around}>
        <Harness options={CLIENTS} start="c0" onChange={onChange} />
      </div>,
    );
    act(() => box().focus());
    key("9");
    expect((screen.getByRole("combobox", { name: "Search" }) as HTMLInputElement).value).toBe("9");
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Search" }));
    expect(around).not.toHaveBeenCalled();
    key("Tab");
    expect(onChange).toHaveBeenCalledWith("c9");
  });

  it("opens inside the dialog it is in, where a screen reader can hear it", () => {
    render(
      <div role="dialog" aria-modal="true" aria-label="Payment">
        <Harness />
      </div>,
    );
    fireEvent.click(box());
    expect(screen.getByRole("dialog").contains(screen.getByRole("listbox"))).toBe(true);
  });

  it("does not open while it is off", () => {
    render(<SelectInput aria-label="Paid by" value="" options={METHODS} onChange={vi.fn()} disabled />);
    expect(box().textContent).toBe("Choose");
    fireEvent.click(box());
    expect(listed()).toEqual([]);
  });
});
