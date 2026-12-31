/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PanelHeader, PanelPager, type PanelNav } from "./PanelHeader";

function nav(total: number, more: Partial<PanelNav> = {}): PanelNav {
  return { index: 0, total, onPrev: vi.fn(), onNext: vi.fn(), ...more };
}

afterEach(cleanup);

describe("PanelPager (W13-11, FLOW 6.7)", () => {
  it("has no pager and no count for a client with one open item", () => {
    const { container } = render(<PanelPager nav={nav(1)} />);
    expect(container.innerHTML).toBe("");
  });

  it("keeps the pager with two or more items", () => {
    const pager = nav(2);
    render(<PanelPager nav={pager} />);
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Previous item" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next item" }));
    expect(pager.onNext).toHaveBeenCalledTimes(1);
  });

  it("points to the next item once this one is handled (RP-04)", () => {
    render(<PanelPager nav={nav(2, { nextSuggested: true })} />);
    expect(screen.getByRole("button", { name: "Next item" }).className).toContain("is-suggested");
  });
});

describe("PanelHeader (D-WEB-41)", () => {
  function renderHeader(loading = false) {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <PanelHeader
          clientName="Ishita Banerjee"
          loading={loading}
          meta="Rebuild morning routine · week 11"
          actions={<button type="button">Add note</button>}
          closeRef={{ current: null }}
          onClose={onClose}
          clientHref="/clients/1"
        />
      </MemoryRouter>,
    );
    return onClose;
  }

  it("names the client, links to their page and closes", () => {
    const onClose = renderHeader();
    const link = screen.getByTestId("panel-client-link");
    expect(link.getAttribute("href")).toBe("/clients/1");
    expect(link.textContent).toContain("Rebuild morning routine · week 11");
    expect(screen.getByRole("button", { name: "Add note" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows no stand-in name while the client loads, and can still be closed", () => {
    const onClose = renderHeader(true);
    expect(screen.queryByText("Ishita Banerjee")).toBeNull();
    expect(screen.getByText("Loading")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
