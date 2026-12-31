// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InfoTip } from "./InfoTip";

function renderTip() {
  render(
    <MemoryRouter>
      <h2>
        Status
        <InfoTip label="What the words mean" more="progress#status">
          Nothing was logged for 14 days.
        </InfoTip>
      </h2>
      <button type="button">Elsewhere</button>
    </MemoryRouter>,
  );
  return screen.getByRole("button", { name: "What the words mean" });
}

const tip = () => screen.queryByRole("tooltip");

describe("InfoTip", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("keeps the words of the title it stands in", () => {
    renderTip();
    expect(screen.getByRole("heading").textContent).toBe("Status");
  });

  it("opens when the pointer rests on it and closes when it leaves", () => {
    const button = renderTip();
    const box = button.parentElement!;
    fireEvent.pointerEnter(box, { pointerType: "mouse" });
    expect(tip()).toBeNull();
    act(() => vi.advanceTimersByTime(300));
    expect(tip()?.textContent).toContain("Nothing was logged for 14 days.");
    fireEvent.pointerLeave(box, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(300));
    expect(tip()).toBeNull();
  });

  it("stays after a press, leads to the handbook, and a press elsewhere closes it", () => {
    const button = renderTip();
    fireEvent.click(button);
    fireEvent.pointerLeave(button.parentElement!, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole("link", { name: "Read more" }).getAttribute("href")).toBe(
      "/settings/help/progress#status",
    );
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(tip()).toBeNull();
  });

  it("closes with Escape and keeps the key from the dialog behind it", () => {
    const behind = vi.fn();
    window.addEventListener("keydown", behind);
    fireEvent.click(renderTip());
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", behind);
    expect(tip()).toBeNull();
    expect(behind).not.toHaveBeenCalled();
  });
});
