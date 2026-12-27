// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { asksBeforeLeaving, useLeaveGuard } from "./useLeaveGuard";

// The browser's own Back needs a real history: e2e/w13-4-checkin-builder.spec.ts.

function Form({ dirty }: { dirty: boolean }) {
  const guard = useLeaveGuard(dirty);
  return (
    <>
      <h1>Form</h1>
      {guard.leaving ? (
        <>
          <p>Leave without saving?</p>
          <button type="button" onClick={guard.stay}>
            Stay
          </button>
          <button type="button" onClick={guard.leave}>
            Leave
          </button>
        </>
      ) : null}
    </>
  );
}

const open = (dirty: boolean) =>
  render(
    <MemoryRouter initialEntries={["/form"]}>
      <Routes>
        <Route path="/form" element={<Form dirty={dirty} />} />
        <Route path="/clients" element={<h1>Clients</h1>} />
      </Routes>
    </MemoryRouter>,
  );

/** What a G shortcut or quick search does before it goes anywhere. */
function press(to: string): boolean {
  let asked = false;
  act(() => {
    asked = asksBeforeLeaving(to);
  });
  return asked;
}

describe("useLeaveGuard, for a shortcut or quick search", () => {
  afterEach(cleanup);

  it("asks first, and staying keeps the page", () => {
    open(true);
    expect(press("/clients")).toBe(true);
    expect(screen.getByText("Leave without saving?")).toBeTruthy();
    fireEvent.click(screen.getByText("Stay"));
    expect(screen.queryByText("Leave without saving?")).toBeNull();
    expect(screen.getByText("Form")).toBeTruthy();
  });

  it("goes there once the trainer says so, and then guards nothing", () => {
    open(true);
    press("/clients");
    fireEvent.click(screen.getByText("Leave"));
    expect(screen.getByText("Clients")).toBeTruthy();
    expect(press("/settings")).toBe(false);
  });

  it("lets them go when there is nothing to lose", () => {
    open(false);
    expect(press("/clients")).toBe(false);
  });
});

describe("useLeaveGuard, for links that stay on this address", () => {
  afterEach(cleanup);

  function Setup() {
    const guard = useLeaveGuard(true, (url) => url.hash === "#reminders");
    return (
      <>
        <a href="/form#checkins">Check-ins</a>
        <a href="/form#reminders">Reminders</a>
        {guard.leaving ? <p>Leave without saving?</p> : null}
      </>
    );
  }

  it("asks only for the section that would drop the work", () => {
    window.history.replaceState(null, "", "/form");
    render(
      <MemoryRouter initialEntries={["/form"]}>
        <Setup />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText("Check-ins"));
    expect(screen.queryByText("Leave without saving?")).toBeNull();
    fireEvent.click(screen.getByText("Reminders"));
    expect(screen.getByText("Leave without saving?")).toBeTruthy();
  });
});
