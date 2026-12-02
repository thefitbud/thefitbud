/**
 * @vitest-environment happy-dom
 */
import { useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NotificationPopover, type BellItem } from "./NotificationPopover";

const ITEMS: BellItem[] = [
  {
    id: "ci-1",
    kind: "checkin",
    title: "Rohan sent their check-in",
    body: "Review when you're ready.",
    href: "/clients/x/check-ins/y",
    at: "2026-11-30T08:00:00.000Z",
  },
];

function Harness({ items }: { items: BellItem[] }) {
  const [open, setOpen] = useState(true);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <MemoryRouter>
      <button ref={ref} onClick={() => setOpen((v) => !v)}>
        bell
      </button>
      <p>outside</p>
      {open ? (
        <NotificationPopover
          items={items}
          anchorRef={ref}
          now={new Date("2026-11-30T09:00:00.000Z")}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </MemoryRouter>
  );
}

describe("NotificationPopover (TWF-1 item 6)", () => {
  afterEach(cleanup);

  it("renders icon row: bold title, one-line body, relative time, unread dot; focus moves in", () => {
    render(<Harness items={ITEMS} />);
    expect(screen.getByText("Rohan sent their check-in")).toBeTruthy();
    expect(screen.getByText("Review when you're ready.")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Unread" })).toBeTruthy();
    expect(document.querySelector(".notif-time")?.textContent).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("link"));
  });

  it("shows the empty state", () => {
    render(<Harness items={[]} />);
    expect(screen.getByTestId("notification-empty")).toBeTruthy();
  });

  it("closes on Escape and returns focus to the bell", () => {
    render(<Harness items={ITEMS} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("notification-popover")).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("bell"));
  });

  it("closes on outside click but not on a click inside", () => {
    render(<Harness items={ITEMS} />);
    fireEvent.mouseDown(screen.getByTestId("notification-popover"));
    expect(screen.getByTestId("notification-popover")).toBeTruthy();
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByTestId("notification-popover")).toBeNull();
  });

  it("closes when the bell is clicked", () => {
    render(<Harness items={ITEMS} />);
    fireEvent.mouseDown(screen.getByText("bell"));
    fireEvent.click(screen.getByText("bell"));
    expect(screen.queryByTestId("notification-popover")).toBeNull();
  });
});
