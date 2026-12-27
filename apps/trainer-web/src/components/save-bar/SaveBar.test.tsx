// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SAVE_BAR_HOST_ID, SaveBar } from "./SaveBar";

afterEach(cleanup);

describe("SaveBar (D-WEB-29)", () => {
  it("lives in the row under the page, not inside the form it saves", () => {
    render(
      <>
        <main data-testid="page">
          <SaveBar testId="bar" status="Unsaved changes" hint="Saving creates v3">
            <button type="button">Save</button>
          </SaveBar>
        </main>
        <div id={SAVE_BAR_HOST_ID} />
      </>,
    );
    const bar = screen.getByTestId("bar");
    expect(document.getElementById(SAVE_BAR_HOST_ID)?.contains(bar)).toBe(true);
    expect(screen.getByTestId("page").contains(bar)).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("Unsaved changesSaving creates v3");
    expect(screen.getByTestId("bar-hint").textContent).toBe("Saving creates v3");
  });

  it("still shows where there is no app frame", () => {
    render(
      <SaveBar>
        <button type="button">Save</button>
      </SaveBar>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });
});
