/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LogoLockup } from "../components/ui/LogoLockup";

afterEach(cleanup);

describe("shell chrome (TWF-1 items 1 and 2)", () => {
  it("the sidebar wordmark is the text FitBud, never lowercase", () => {
    const { container } = render(<LogoLockup />);
    const words = container.querySelector(".ui-lockup-words");
    expect(words?.textContent).toBe("FitBud");
    expect(container.textContent).not.toMatch(/fitbud/);
  });

  it("the header search carries no keyboard hint", () => {
    const source = readFileSync(resolve(__dirname, "AppShell.tsx"), "utf8");
    expect(source).not.toContain("shell-kbd");
    expect(source).not.toContain('aria-label="Search clients ⌘K"');
  });
});
