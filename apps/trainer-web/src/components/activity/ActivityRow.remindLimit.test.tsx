/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { WorkspaceActivityItem } from "@fitbud/contracts";
import { ActivityRow, type NudgeUiState } from "./ActivityRow";
import { remindLimitMessage } from "../../pages/ClientActivityPage";

const item = {
  id: "22222222-2222-4222-8222-222222222222",
  type: "meal",
  state: "pending",
  title: "Lunch",
  localDate: "2026-11-14",
  occurredAt: "2026-11-14T02:00:00.000Z",
} as unknown as WorkspaceActivityItem;

function renderRow(nudge?: NudgeUiState) {
  return render(
    <ul>
      <ActivityRow
        item={item}
        clientTimezone="Asia/Kolkata"
        trainerTimezone="Asia/Kolkata"
        {...(nudge ? { nudge } : {})}
        online
        onNudge={() => undefined}
        onView={() => undefined}
      />
    </ul>,
  );
}

describe("Remind limit (TWF-1 item 8)", () => {
  afterEach(cleanup);

  it("writes the limit line with the first name only", () => {
    expect(remindLimitMessage("Rohan Mehta")).toBe(
      "You've already reminded Rohan today. You can remind again tomorrow.",
    );
    expect(remindLimitMessage(null)).toContain("this client");
  });

  it("shows the inline copy and a disabled Remind while limited", () => {
    renderRow({ kind: "limited", message: remindLimitMessage("Rohan Mehta") });
    expect(screen.getByTestId("remind-limit-note").textContent).toBe(
      "You've already reminded Rohan today. You can remind again tomorrow.",
    );
    const btn = screen.getByRole("button", { name: /^Remind about / }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it("keeps Remind enabled after an unexpected failure, with a plain note", () => {
    renderRow({ kind: "failed", message: "Something went wrong on our side. Try again." });
    expect((screen.getByRole("button", { name: /^Remind about / }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("status").textContent).not.toMatch(/\d{3}|NUDGE/);
  });

  it("opens the entry from the whole line; Remind is the only other button, and Quiet (TWF2-4b)", () => {
    const { container } = renderRow();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    expect(container.querySelector("button button")).toBeNull();
    expect(buttons[0]!.className).toContain("fc-row");
    expect(screen.getByRole("button", { name: /^Remind about / }).className).toContain("ui-btn-quiet");
  });
});
