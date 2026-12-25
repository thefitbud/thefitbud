/** The number box: what it shows is always what is stored. */
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "../test/render";
import { NumberRow } from "./StepperRow";

const stored = vi.fn();

function Row({ from, ...rest }: { from: number } & Partial<Parameters<typeof NumberRow>[0]>) {
  const [value, setValue] = useState<number | null>(from);
  return (
    <NumberRow
      label="Rest"
      max={100}
      step={15}
      {...rest}
      value={value}
      onChange={(next) => {
        stored(next);
        setValue(next);
      }}
    />
  );
}
const box = () => screen.getByLabelText<HTMLInputElement>("Rest");
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const more = () => fireEvent.click(screen.getByRole("button", { name: "More, Rest" }));

describe("NumberRow", () => {
  it("shows the new value when plus is tapped while typing", () => {
    render(<Row from={30} />);
    fireEvent.focus(box());
    type("60");
    more();
    expect(box().value).toBe("75");
  });

  it("shows the limit when more than that is typed", () => {
    render(<Row from={30} />);
    type("150");
    expect(box().value).toBe("100");
    expect(stored).toHaveBeenLastCalledWith(100);
  });

  it("keeps what is being typed while it stands for the value", () => {
    render(<Row from={2} decimals min={0.25} />);
    type("0");
    expect(box().value).toBe("0");
    type("0.");
    type("0.5");
    expect(box().value).toBe("0.5");
    expect(stored).toHaveBeenLastCalledWith(0.5);
  });

  it("a required value stays when the box is emptied", () => {
    stored.mockClear();
    render(<Row from={4} required />);
    type("");
    expect(box().value).toBe("");
    expect(stored).not.toHaveBeenCalled();
    fireEvent.blur(box());
    expect(box().value).toBe("4");
  });
});
