// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardLoading } from "./card/Card";
import { Settle } from "./Settle";

/** Two cards of one page, each with its own data. */
function Page({ notes, week }: { notes: string | null; week: string | null }) {
  return (
    <Settle label="Loading overview…">
      <section>{notes ?? <CardLoading label="Loading notes…" />}</section>
      <section>{week ?? <div data-loading />}</section>
    </Settle>
  );
}

const waiting = () => screen.queryByText("Loading overview…") !== null;
/** MutationObserver answers in a microtask or a timer, depending on the DOM. */
const tick = () => act(() => vi.advanceTimersByTimeAsync(20));

describe("Settle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the cards together, once the last one has its data", async () => {
    const page = render(<Page notes={null} week={null} />);
    await tick();
    expect(waiting()).toBe(true);
    page.rerender(<Page notes="Prefers mornings" week={null} />);
    await tick();
    expect(waiting()).toBe(true);
    page.rerender(<Page notes="Prefers mornings" week="5 of 6" />);
    await tick();
    expect(waiting()).toBe(false);
  });

  it("does not wait when everything is already there", () => {
    render(<Page notes="Prefers mornings" week="5 of 6" />);
    expect(waiting()).toBe(false);
  });

  it("does not let one slow card hold the page back", async () => {
    render(<Page notes={null} week="5 of 6" />);
    await act(() => vi.advanceTimersByTimeAsync(1400));
    expect(waiting()).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(waiting()).toBe(false);
    expect(screen.getByText("Loading notes…")).toBeTruthy();
  });

  it("keeps the page on screen when a card loads again later", async () => {
    const page = render(<Page notes="Prefers mornings" week="5 of 6" />);
    page.rerender(<Page notes={null} week="5 of 6" />);
    await tick();
    expect(waiting()).toBe(false);
  });
});
