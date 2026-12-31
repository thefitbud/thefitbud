/**
 * @vitest-environment happy-dom
 */
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BottomNav, Sidebar } from "./Sidebar";

function Menu({ touch = false }: { touch?: boolean }) {
  const [open, setOpen] = useState(touch);
  return <Sidebar attention={8} checkins={0} touchOpen={open} onTouchOpenChange={setOpen} />;
}

function renderMenu(path = "/", touch = false) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Menu touch={touch} />
      <button type="button">On the page</button>
    </MemoryRouter>,
  );
  return screen.getByRole("complementary", { name: "Menu" });
}

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const isOpen = (menu: HTMLElement) => menu.classList.contains("is-open");

/** Focus as the keyboard gives it, or as a click does. */
function focus(element: HTMLElement, fromKeyboard: boolean) {
  const matches = vi
    .spyOn(element, "matches")
    .mockImplementation((selector) => selector === ":focus-visible" && fromKeyboard);
  act(() => element.focus());
  matches.mockRestore();
}

describe("Side menu (D-WEB-40, D-WEB-47)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("rests as icons, opens under a mouse and closes when it leaves", () => {
    const menu = renderMenu();
    expect(isOpen(menu)).toBe(false);
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(150);
    expect(isOpen(menu)).toBe(true);
    fireEvent.pointerLeave(menu, { pointerType: "mouse" });
    wait(100);
    // A pointer that strays for a moment does not slam it shut.
    expect(isOpen(menu)).toBe(true);
    wait(150);
    expect(isOpen(menu)).toBe(false);
  });

  it("does not open when the pointer only crosses it", () => {
    const menu = renderMenu();
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(80);
    fireEvent.pointerLeave(menu, { pointerType: "mouse" });
    wait(500);
    expect(isOpen(menu)).toBe(false);
  });

  it("goes back to icons after a click, and stays so until the pointer has left", () => {
    const menu = renderMenu();
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(150);
    fireEvent.click(screen.getByTestId("nav-clients"));
    expect(isOpen(menu)).toBe(false);
    expect(screen.getByTestId("nav-clients").getAttribute("aria-current")).toBe("page");
    fireEvent.pointerMove(menu, { pointerType: "mouse" });
    wait(500);
    expect(isOpen(menu)).toBe(false);

    fireEvent.pointerLeave(menu, { pointerType: "mouse" });
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(500);
    expect(isOpen(menu)).toBe(true);
  });

  it("opens for keyboard focus, and closes on Escape or when the focus moves on", () => {
    const menu = renderMenu();
    const home = screen.getByTestId("nav-home");
    focus(home, true);
    expect(isOpen(menu)).toBe(true);
    fireEvent.keyDown(home, { key: "Escape" });
    expect(isOpen(menu)).toBe(false);
    // Escape leaves the focus where it was.
    expect(document.activeElement).toBe(home);

    focus(screen.getByTestId("nav-clients"), true);
    expect(isOpen(menu)).toBe(true);
    focus(screen.getByRole("button", { name: "On the page" }), true);
    expect(isOpen(menu)).toBe(false);
  });

  it("Escape closes it under the pointer too, until the pointer comes back", () => {
    const menu = renderMenu();
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(150);
    expect(isOpen(menu)).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(isOpen(menu)).toBe(false);
    wait(500);
    expect(isOpen(menu)).toBe(false);
    fireEvent.pointerLeave(menu, { pointerType: "mouse" });
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(150);
    expect(isOpen(menu)).toBe(true);
  });

  it("does not open for a focus that a click gave", () => {
    const menu = renderMenu();
    focus(screen.getByTestId("nav-home"), false);
    expect(isOpen(menu)).toBe(false);
  });

  it("on a touch screen a tap does not open it; the top bar's button does", () => {
    const menu = renderMenu();
    fireEvent.pointerEnter(menu, { pointerType: "touch" });
    wait(500);
    expect(isOpen(menu)).toBe(false);
    cleanup();

    const opened = renderMenu("/", true);
    expect(isOpen(opened)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    expect(isOpen(opened)).toBe(false);
  });

  it("says the counts in words, marks the page, and leaves a zero out", () => {
    renderMenu("/home/attention");
    const home = screen.getByRole("link", { name: "Home, 8" });
    expect(home.getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole("link", { name: "Check-ins" })).toHaveLength(1);
  });

  it("a section's pages open under it and close with the menu", () => {
    const menu = renderMenu();
    fireEvent.pointerEnter(menu, { pointerType: "mouse" });
    wait(150);
    const more = screen.getByRole("button", { name: "Templates pages" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(isOpen(menu)).toBe(true);
    fireEvent.pointerLeave(menu, { pointerType: "mouse" });
    wait(500);
    expect(more.getAttribute("aria-expanded")).toBe("false");
  });

  describe("pages under an item", () => {
    const more = (name: string) => screen.getByRole("button", { name: `${name} pages` });
    const expanded = (name: string) => more(name).getAttribute("aria-expanded") === "true";
    const rest = (name: string, pointerType = "mouse") =>
      fireEvent.pointerEnter(more(name).closest(".shell-nav-item")!, { pointerType });

    function openMenu() {
      const menu = renderMenu();
      fireEvent.pointerEnter(menu, { pointerType: "mouse" });
      wait(150);
      return menu;
    }

    it("open when the pointer rests on it, not when it passes", () => {
      const menu = openMenu();
      rest("Templates");
      wait(100);
      fireEvent.pointerLeave(more("Templates").closest(".shell-nav-item")!, {
        pointerType: "mouse",
        relatedTarget: menu,
      });
      wait(500);
      expect(expanded("Templates")).toBe(false);

      rest("Templates");
      wait(200);
      expect(expanded("Templates")).toBe(true);
    });

    it("stay open while another opens, so nothing under the pointer moves", () => {
      openMenu();
      rest("Templates");
      wait(200);
      rest("Library");
      wait(200);
      expect(expanded("Templates")).toBe(true);
      expect(expanded("Library")).toBe(true);
    });

    it("the arrow keeps what the pointer opened, and closes it on the next press", () => {
      openMenu();
      rest("Templates");
      wait(200);
      fireEvent.click(more("Templates"));
      expect(expanded("Templates")).toBe(true);
      fireEvent.click(more("Templates"));
      expect(expanded("Templates")).toBe(false);
    });

    it("do not open under a finger", () => {
      renderMenu("/", true);
      rest("Templates", "touch");
      wait(1000);
      expect(expanded("Templates")).toBe(false);
      fireEvent.click(more("Templates"));
      expect(expanded("Templates")).toBe(true);
    });
  });
});

describe("Phone menu", () => {
  afterEach(cleanup);

  it("keeps the same five places, with their counts", () => {
    render(
      <MemoryRouter initialEntries={["/templates/libraries/foods"]}>
        <BottomNav attention={8} checkins={6} />
      </MemoryRouter>,
    );
    const nav = within(screen.getByRole("navigation", { name: "Primary mobile" }));
    expect(nav.getAllByRole("link").map((a) => a.getAttribute("aria-label"))).toEqual([
      "Home, 8",
      "Clients",
      "Check-ins, 6",
      "Templates",
      "Library",
    ]);
    expect(nav.getByRole("link", { name: "Library" }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: "Templates" }).getAttribute("aria-current")).toBeNull();
  });
});
