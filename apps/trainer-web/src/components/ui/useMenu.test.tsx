/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChipMenu } from "../activity/ChipMenu";
import { Modal } from "./Modal";

afterEach(cleanup);

const options = [
  { value: "any", label: "Any" },
  { value: "missed", label: "Missed" },
  { value: "done", label: "Done" },
];

function setup() {
  const onChange = vi.fn();
  const onClose = vi.fn();
  render(
    <Modal open title="Filters" onClose={onClose}>
      <ChipMenu aria-label="Status" options={options} value="missed" onChange={onChange} />
    </Modal>,
  );
  const button = screen.getByRole("button", { name: "Status: Missed" });
  fireEvent.click(button);
  return { onChange, onClose, button };
}

const key = (name: string) => fireEvent.keyDown(document.activeElement as Element, { key: name });
const row = (name: string) => screen.getByRole("menuitemradio", { name });

describe("useMenu", () => {
  it("starts on the chosen row; arrows wrap, Home and End jump", () => {
    setup();
    expect(document.activeElement).toBe(row("Missed"));
    key("ArrowDown");
    expect(document.activeElement).toBe(row("Done"));
    key("ArrowDown");
    expect(document.activeElement).toBe(row("Any"));
    key("ArrowUp");
    expect(document.activeElement).toBe(row("Done"));
    key("Home");
    expect(document.activeElement).toBe(row("Any"));
    key("End");
    expect(document.activeElement).toBe(row("Done"));
  });

  it("closes only the menu on Escape and gives the button back its focus", () => {
    const { onClose, button } = setup();
    key("Escape");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on a press outside", () => {
    setup();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
