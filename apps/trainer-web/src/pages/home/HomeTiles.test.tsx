/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HomeTile, whoLine } from "./HomeTiles";

afterEach(cleanup);

function renderTile(state: "loading" | "failed" | "ready", count: number) {
  const onRetry = vi.fn();
  render(
    <MemoryRouter>
      <HomeTile
        label="Renewals due"
        count={count}
        note={{ text: "2 expired, 1 due soon" }}
        href="/home/renewals"
        state={state}
        onRetry={onRetry}
      />
    </MemoryRouter>,
  );
  return onRetry;
}

function deadTile() {
  expect(screen.queryByRole("link")).toBeNull();
  const tile = screen.getByRole("button", { name: /Renewals due/ }) as HTMLButtonElement;
  expect(tile.disabled).toBe(true);
  return tile;
}

describe("HomeTile", () => {
  it("is a link to the full list, with its count and note", () => {
    renderTile("ready", 3);
    const link = screen.getByRole("link", { name: /Renewals due/ });
    expect(link.getAttribute("href")).toBe("/home/renewals");
    expect(link.textContent).toBe("3Renewals due2 expired, 1 due soon");
  });

  it("with nothing to open is not a link and says Nothing new", () => {
    renderTile("ready", 0);
    expect(deadTile().textContent).toBe("0Renewals dueNothing new");
  });

  it("while loading is not a link and claims no number", () => {
    renderTile("loading", 0);
    expect(deadTile().textContent).toBe("Renewals due");
  });

  it("when its read failed says so, claims no number and tries again on a click", () => {
    const onRetry = renderTile("failed", 0);
    expect(screen.queryByRole("link")).toBeNull();
    const tile = screen.getByRole("button", { name: /Renewals due.*Couldn't load\. Try again/ });
    expect(tile.textContent).toBe("–Renewals dueCouldn't load. Try again");
    fireEvent.click(tile);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("names two first names and counts the rest", () => {
    expect(whoLine(["Deepak Nair", "Neha Reddy", "Neha Reddy", "Priya S", "Arjun K"]).text).toBe(
      "Deepak, Neha, 2 more",
    );
  });
});
