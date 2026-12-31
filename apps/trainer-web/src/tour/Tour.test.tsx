// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tour } from "./Tour";
import { TOUR_STOPS } from "./stops";
import { goToStop, tourSeen } from "./tourStore";

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

/** Every part a stop can point at, with a size, as a laid-out page would have. */
function Parts() {
  return (
    <main id="main">
      <div data-tour="counts" />
      <div data-tour="attention">
        <div role="row" />
      </div>
      <a data-tour="add-client" href="/clients/add">
        Add client
      </a>
      <div data-tour="checkin-list" />
      <button type="button" data-tour="new-template" />
      <button type="button" data-tour="new-library-item" />
      <button type="button" data-tour="search" />
      <nav className="shell-side">
        <a data-testid="nav-help" href="/settings/help">
          Help
        </a>
      </nav>
    </main>
  );
}

function renderTour(path = "/", parts = true) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      {parts ? <Parts /> : null}
      <Tour firstName="Rahul" />
      <Where />
    </MemoryRouter>,
  );
}

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("Tour", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 300, 60),
    );
  });
  afterEach(() => {
    act(() => goToStop(null));
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("is offered on Home the first time only", () => {
    const first = renderTour();
    expect(screen.queryByRole("dialog")).toBeNull();
    wait(1000);
    expect(screen.getByRole("dialog", { name: "Welcome to FitBud, Rahul" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tourSeen()).toBe(true);
    first.unmount();

    renderTour();
    wait(5000);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits when the trainer lands on another page", () => {
    renderTour("/clients");
    wait(5000);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("walks every stop on its own page and ends on Home", () => {
    renderTour();
    wait(1000);
    fireEvent.click(screen.getByRole("button", { name: "Show me around" }));
    TOUR_STOPS.forEach((stop, index) => {
      wait(400);
      expect(screen.getByTestId("where").textContent).toBe(stop.path);
      expect(stop.places.map((place) => place.title)).toContain(
        screen.getByRole("heading", { level: 2 }).textContent,
      );
      expect(screen.getByRole("list", { name: `Stop ${index + 1} of 8` })).toBeTruthy();
      const last = index === TOUR_STOPS.length - 1;
      fireEvent.click(screen.getByRole("button", { name: last ? "Finish" : "Next" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("/");
    expect(tourSeen()).toBe(true);
  });

  it("goes back, and leaves with Escape", () => {
    renderTour();
    act(() => goToStop(2));
    wait(400);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    wait(400);
    expect(screen.getByRole("heading", { level: 2, name: "Press a name to act" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tourSeen()).toBe(true);
  });

  it.each([
    ["nobody needs attention", <div key="e" data-tour="all-clear" />, "Nobody is waiting for you"],
    ["the list did not load", <div key="e" role="alert" />, "Clients who need you"],
  ])("when %s, says so and no more", (_, inside, title) => {
    render(
      <MemoryRouter>
        <main id="main">
          <div data-tour="attention">{inside}</div>
        </main>
        <Tour firstName="Rahul" />
      </MemoryRouter>,
    );
    act(() => goToStop(1));
    wait(400);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(title);
  });

  it("still says its words when the part is not on the page", () => {
    renderTour("/", false);
    act(() => goToStop(0));
    wait(4000);
    expect(screen.getByRole("heading", { level: 2, name: "Your day in four counts" })).toBeTruthy();
    expect(document.querySelector(".tour-light")?.className).toContain("is-off");
  });
});
