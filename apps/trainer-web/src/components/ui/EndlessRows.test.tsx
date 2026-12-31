/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EndlessRows } from "./EndlessRows";
import { watchListEnds } from "../../test/listEnd";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EndlessRows", () => {
  it("asks for the next page when the end comes into view, not while one is on its way", () => {
    const ends = watchListEnds();
    const onMore = vi.fn();
    const { rerender } = render(<EndlessRows more loading={false} onMore={onMore} noun="foods" />);
    ends.reach();
    expect(onMore).toHaveBeenCalledTimes(1);
    rerender(<EndlessRows more loading onMore={onMore} noun="foods" />);
    ends.reach();
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Loading more foods…")).toBeTruthy();
  });

  it("looks again after each page of a list that has all its rows already", () => {
    const ends = watchListEnds();
    const onMore = vi.fn();
    const list = (shown: number) => (
      <EndlessRows more loading={false} shown={shown} onMore={onMore} noun="check-ins" />
    );
    const { rerender } = render(list(12));
    const first = ends.started;
    rerender(list(24));
    // A tall window still sees the end, and hears it only from a new watch.
    expect(ends.started).toBe(first + 1);
    expect(ends.watching).toBe(1);
  });

  it("waits for Try again after a failure and keeps the keyboard in place", () => {
    const ends = watchListEnds();
    const onMore = vi.fn();
    render(
      <EndlessRows more loading={false} onMore={onMore} error="Could not load more." noun="foods" />,
    );
    ends.reach();
    expect(onMore).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Could not load more.");
    const retry = screen.getByRole("button", { name: "Try again" });
    retry.focus();
    fireEvent.click(retry);
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.className).toBe("ui-endless");
  });

  it("says when the end is reached and watches no further", () => {
    const ends = watchListEnds();
    render(
      <EndlessRows more={false} loading={false} onMore={vi.fn()} end="All 80 foods" noun="foods" />,
    );
    expect(screen.getByText("All 80 foods")).toBeTruthy();
    expect(ends.watching).toBe(0);
  });

  it("offers a button where the browser cannot watch for the end", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const onMore = vi.fn();
    render(<EndlessRows more loading={false} onMore={onMore} noun="foods" />);
    fireEvent.click(screen.getByRole("button", { name: "Load more foods" }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it("offers the way back up after two screens, beside the list's own box", () => {
    watchListEnds();
    const { container } = render(
      <div style={{ overflowY: "auto" }} data-testid="scroller">
        <EndlessRows more loading={false} onMore={vi.fn()} noun="foods" />
      </div>,
    );
    const scroller = screen.getByTestId("scroller");
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;
    expect(screen.queryByRole("button", { name: "Back to the top" })).toBeNull();
    scroller.scrollTop = 1200;
    fireEvent.scroll(scroller);
    const up = screen.getByRole("button", { name: "Back to the top" });
    // A sticky button cannot leave its parent: it must not sit inside the small box.
    expect(container.querySelector(".ui-endless")!.contains(up)).toBe(false);
    fireEvent.click(up);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    expect(document.activeElement).toBe(scroller);
  });
});
