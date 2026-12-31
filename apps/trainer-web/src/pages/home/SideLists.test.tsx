/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SideList, SideRow } from "./SideLists";

afterEach(cleanup);

function renderList(props: {
  count?: number;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  const { count = 0, loading = false, error, onRetry } = props;
  render(
    <MemoryRouter>
      <SideList
        title="Getting started"
        count={count}
        to="/home/getting-started"
        loading={loading}
        error={error}
        onRetry={onRetry}
        empty="No invites or intakes are waiting."
      >
        {count > 0 ? (
          <SideRow name="Sneha Kulkarni" sub="Intake submitted" action={<button>Go</button>} />
        ) : null}
      </SideList>
    </MemoryRouter>,
  );
}

const viewAll = () => screen.queryByRole("link", { name: "View all, Getting started" });

describe("SideList", () => {
  it("shows its rows, count and a View all link", () => {
    renderList({ count: 3 });
    expect(screen.getByRole("listitem").textContent).toContain("Sneha Kulkarni");
    expect(screen.getByText("3")).toBeTruthy();
    expect(viewAll()?.getAttribute("href")).toBe("/home/getting-started");
  });

  it("says it is loading, with no count or empty words", () => {
    renderList({ loading: true });
    expect(screen.getByRole("status").textContent).toBe("Loading Getting started");
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.queryByText("No invites or intakes are waiting.")).toBeNull();
    expect(viewAll()).toBeNull();
  });

  it("says why it could not load and offers Try again", () => {
    const onRetry = vi.fn();
    renderList({ error: "Couldn't load invites and intakes", onRetry });
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load invites and intakes");
    expect(screen.queryByText("No invites or intakes are waiting.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("says when there is nothing", () => {
    renderList({});
    expect(screen.getByText("No invites or intakes are waiting.")).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(viewAll()).toBeNull();
  });
});
