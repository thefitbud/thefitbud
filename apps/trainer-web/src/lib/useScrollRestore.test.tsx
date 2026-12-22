/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useScrollRestore } from "./useScrollRestore";

const KEY = "fitbud.trainer.scroll./clients?status=active";

function Probe({ ready }: { ready: boolean }) {
  useScrollRestore(ready);
  return null;
}

function mountMain(): HTMLElement {
  const main = document.createElement("main");
  main.id = "main";
  document.body.appendChild(main);
  return main;
}

function renderAt(ready: boolean) {
  return render(
    <MemoryRouter initialEntries={["/clients?status=active"]}>
      <Probe ready={ready} />
    </MemoryRouter>,
  );
}

describe("useScrollRestore", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    cleanup();
    document.getElementById("main")?.remove();
  });

  it("puts the page back where it was once the list is ready", () => {
    const main = mountMain();
    sessionStorage.setItem(KEY, "420");
    const view = render(
      <MemoryRouter initialEntries={["/clients?status=active"]}>
        <Probe ready={false} />
      </MemoryRouter>,
    );
    expect(main.scrollTop).toBe(0);
    view.rerender(
      <MemoryRouter initialEntries={["/clients?status=active"]}>
        <Probe ready />
      </MemoryRouter>,
    );
    expect(main.scrollTop).toBe(420);
  });

  it("remembers scrolling for this URL only", () => {
    const main = mountMain();
    renderAt(true);
    main.scrollTop = 300;
    main.dispatchEvent(new Event("scroll"));
    expect(sessionStorage.getItem(KEY)).toBe("300");
    expect(sessionStorage.getItem("fitbud.trainer.scroll./clients")).toBeNull();
  });

  it("does nothing without a saved position", () => {
    const main = mountMain();
    renderAt(true);
    expect(main.scrollTop).toBe(0);
  });
});
