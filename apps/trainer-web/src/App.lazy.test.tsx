/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "./App";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Hello({ name }: { name: string }) {
  return <p>Hello {name}</p>;
}

describe("page (lazy route)", () => {
  it("shows a loading state, then the route with its props", async () => {
    const Lazy = page(async () => ({ Hello }), "Hello");
    render(<Lazy name="Rahul" />);
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(await screen.findByText("Hello Rahul")).toBeTruthy();
  });

  it("shows a recoverable error when the chunk fails, and retry loads it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let attempts = 0;
    const Lazy = page(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new TypeError("Failed to fetch dynamically imported module: /assets/x-abc.js");
      }
      return { Hello };
    }, "Hello");
    render(<Lazy name="Rahul" />);
    const alert = await screen.findByTestId("error-state");
    // No raw loader text on screen.
    expect(alert.textContent).not.toContain("dynamically imported");
    expect(alert.textContent).not.toContain("/assets/");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Hello Rahul")).toBeTruthy();
    expect(attempts).toBe(2);
  });
});
