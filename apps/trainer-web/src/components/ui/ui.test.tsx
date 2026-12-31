/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Button } from "./Button";
import { LibraryThumb } from "./LibraryThumb";
import { ErrorState } from "./ErrorState";
import { SelectInput } from "./Field";
import { Modal } from "./Modal";
import { RadioCards } from "./RadioCards";
import { Seg } from "./Seg";
import { Toggle } from "./Toggle";
import { pickOption } from "../../test/fields";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ui kit", () => {
  // happy-dom ships an IntersectionObserver that never reports; LibraryThumb falls back to
  // mounting its image straight away when there is none.
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
  });
  it("paints the primary button with the navy brand, not coach", () => {
    render(<Button>New template</Button>);
    expect(screen.getByRole("button", { name: "New template" }).className).toContain("ui-btn-primary");
  });

  it("shows the drawing when an exercise has one", () => {
    render(<LibraryThumb name="Goblet squat" thumbnailUrl="/library/exercise-media/abc?exp=1&sig=x" />);
    const tile = screen.getByTestId("library-thumb-exercise");
    expect(tile.getAttribute("data-thumb")).toBe("image");
    const img = tile.querySelector("img");
    expect(img?.getAttribute("src")).toMatch(/\/library\/exercise-media\/abc/);
    expect(img?.getAttribute("alt")).toBe("");
    expect(img?.getAttribute("loading")).toBe("lazy");
  });

  it("falls back to a neutral dumbbell tile with no drawing or a failed image", () => {
    const { unmount } = render(<LibraryThumb name="Plank" thumbnailUrl={null} />);
    let tile = screen.getByTestId("library-thumb-exercise");
    expect(tile.getAttribute("data-thumb")).toBe("fallback");
    expect(tile.getAttribute("style") ?? "").not.toContain("gradient");
    expect(tile.textContent).toBe("");
    expect(tile.getAttribute("aria-hidden")).toBe("true");
    unmount();
    render(<LibraryThumb name="Squat" thumbnailUrl="/library/exercise-media/bad?exp=1&sig=x" />);
    tile = screen.getByTestId("library-thumb-exercise");
    fireEvent.error(tile.querySelector("img") as HTMLImageElement);
    expect(tile.getAttribute("data-thumb")).toBe("fallback");
    expect(tile.querySelector("img")).toBeNull();
  });

  it("mounts no image until the tile is near the viewport, so no unloaded img sits in the DOM", () => {
    let callback: IntersectionObserverCallback = () => {};
    class FakeObserver {
      constructor(cb: IntersectionObserverCallback) {
        callback = cb;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    try {
      render(<LibraryThumb name="Row 40" thumbnailUrl="/library/exercise-media/far?exp=1&sig=x" />);
      const tile = screen.getByTestId("library-thumb-exercise");
      expect(tile.querySelector("img")).toBeNull();
      expect(tile.querySelector("svg")).toBeNull();
      act(() => callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(tile.querySelector("img")?.getAttribute("loading")).toBe("lazy");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("changes the segmented value", () => {
    const onChange = vi.fn();
    render(
      <Seg
        aria-label="Range"
        value="6wk"
        onChange={onChange}
        options={[
          { value: "6wk", label: "6 wk" },
          { value: "3mo", label: "3 mo" },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "3 mo" }));
    expect(onChange).toHaveBeenCalledWith("3mo");
  });

  it("is one Tab stop: the arrow keys choose and move the focus", () => {
    const onChange = vi.fn();
    render(
      <Seg
        aria-label="Status"
        value="paid"
        onChange={onChange}
        options={[
          { value: "paid", label: "Paid" },
          { value: "unpaid", label: "Unpaid" },
        ]}
      />,
    );
    const paid = screen.getByRole("radio", { name: "Paid" });
    const unpaid = screen.getByRole("radio", { name: "Unpaid" });
    expect([paid.tabIndex, unpaid.tabIndex]).toEqual([0, -1]);
    paid.focus();
    fireEvent.keyDown(paid, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("unpaid");
    expect(document.activeElement).toBe(unpaid);
    fireEvent.keyDown(unpaid, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("paid");
  });

  it("lets Tab reach a segment with nothing chosen yet", () => {
    render(
      <Seg
        aria-label="Method"
        value={null}
        options={[
          { value: "cash", label: "Cash" },
          { value: "upi", label: "UPI" },
        ]}
      />,
    );
    const options = screen.getAllByRole("radio");
    expect(options.map((option) => option.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    expect(options.map((option) => option.tabIndex)).toEqual([0, -1]);
  });

  it("offers choices with a line of explanation as real radios", () => {
    const onChange = vi.fn();
    render(
      <RadioCards
        aria-label="When does it start?"
        value="now"
        onChange={onChange}
        options={[
          { value: "now", title: "Now", detail: "Changes today's plan" },
          { value: "later", title: "Tomorrow" },
        ]}
      />,
    );
    const group = screen.getByRole("radiogroup", { name: "When does it start?" });
    expect(group.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    expect((screen.getByRole("radio", { name: /Now/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Tomorrow" }));
    expect(onChange).toHaveBeenCalledWith("later");
  });

  it("gives a select its fitted and quiet looks without changing the control", () => {
    const onChange = vi.fn();
    render(
      <SelectInput
        aria-label="Sort"
        fit
        quiet
        value="name"
        onChange={onChange}
        options={[
          { value: "name", label: "Name" },
          { value: "recent", label: "Recent" },
        ]}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Sort" });
    expect(select.closest(".ui-select")?.className).toMatch(/is-fit.*is-quiet/);
    pickOption(select, "recent");
    expect(onChange).toHaveBeenCalledWith("recent");
  });

  it("says Try again once when there is a button for it", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <ErrorState onRetry={onRetry}>Something went wrong on our side. Try again.</ErrorState>,
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "Something went wrong on our side. Try again",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<ErrorState>Something went wrong on our side. Try again.</ErrorState>);
    expect(screen.getByRole("alert").textContent).toBe(
      "Something went wrong on our side. Try again.",
    );
  });

  it("toggles", () => {
    const onChange = vi.fn();
    render(
      <Toggle checked={false} onChange={onChange}>
        Off
      </Toggle>,
    );
    fireEvent.click(screen.getByRole("switch", { name: "Off" }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("closes a modal on Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Use template" onClose={onClose}>
        <p>Body</p>
      </Modal>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("web tokens", () => {
  it("does not alias indigo to coach ink", () => {
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    expect(css).not.toMatch(/--indigo\s*:/);
    expect(css).not.toMatch(/--brand-indigo\s*:/);
  });

  it("keeps kit font sizes on the 8-step scale", () => {
    const css = readFileSync(resolve(__dirname, "../../styles/kit.css"), "utf8");
    const sizes = [...css.matchAll(/font-size:\s*(\d+)px/g)].map((match) => Number(match[1]));
    const shorthand = [...css.matchAll(/font:\s*\d+\s+(\d+)px/g)].map((match) => Number(match[1]));
    const allowed = new Set([12, 13, 14, 15, 17, 19, 20, 24, 28]);
    for (const size of [...sizes, ...shorthand]) {
      expect(allowed.has(size), `font size ${size}`).toBe(true);
    }
    expect(css).toContain("--panel-w");
    expect(css).not.toMatch(/width:\s*480px/);
  });
});
