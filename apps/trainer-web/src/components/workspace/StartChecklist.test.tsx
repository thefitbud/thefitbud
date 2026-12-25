/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ClientWorkspace } from "@fitbud/contracts";
import { StartChecklist, isGettingStarted } from "./StartChecklist";

type Status = ClientWorkspace["header"]["onboardingStatus"];

function workspace(
  onboardingStatus: Status,
  configurationStatus: "draft" | "active" | null = null,
  planPublished = false,
): ClientWorkspace {
  return {
    header: { traineeDisplayName: "Sneha Kulkarni", onboardingStatus },
    configuration: {
      configuration: configurationStatus
        ? { status: configurationStatus }
        : null,
    },
    plan: { version: planPublished ? { id: "v1" } : null },
  } as unknown as ClientWorkspace;
}

function show(value: ClientWorkspace) {
  render(
    <MemoryRouter>
      <StartChecklist workspace={value} relationshipId="r1" />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("StartChecklist", () => {
  it.each([
    ["onboarding_pending", null, "1 of 5 done", "Open intake", "/clients/r1/onboarding"],
    ["onboarding_submitted", null, "2 of 5 done", "Review intake", "/clients/r1/onboarding"],
    ["coaching_ready", "draft", "3 of 5 done", "Set up coaching", "/clients/r1/settings#coaching"],
    ["active", "active", "4 of 5 done", "Build the plan", "/clients/r1/plan"],
  ] as const)(
    "%s (setup %s): %s, one button: %s",
    (status, config, count, label, href) => {
      show(workspace(status, config));
      expect(screen.getByText(count)).toBeTruthy();
      const links = screen.getAllByRole("link");
      expect(links.map((a) => a.textContent)).toEqual([label]);
      expect(links[0]!.getAttribute("href")).toBe(href);
      expect(
        document.querySelectorAll("[aria-current='step']"),
      ).toHaveLength(1);
    },
  );

  it("goes away once a plan is published, and never shows for an ended client", () => {
    expect(isGettingStarted(workspace("active", "active", true))).toBe(false);
    expect(isGettingStarted(workspace("active", "active", false))).toBe(true);
    expect(isGettingStarted(workspace("ended"))).toBe(false);
  });
});
