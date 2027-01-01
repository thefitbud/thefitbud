/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { watchListEnds } from "../test/listEnd";
import type { HistoryItem } from "@fitbud/contracts";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import {
  ClientHistoryPage,
  formatHistoryWhen,
} from "./ClientHistoryPage";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

const REL_ID = "c422296e-ed7b-4196-a2b4-647096af3002";

const api = vi.hoisted(() => ({
  listHistory: vi.fn(),
  listTrainerNotes: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }),
}));

function item(
  partial: Partial<HistoryItem> &
    Pick<HistoryItem, "id" | "title" | "kind" | "occurredAt">,
): HistoryItem {
  return {
    summary: "History row",
    sourceEntityType: partial.kind,
    sourceEntityId: partial.id,
    status: null,
    ...partial,
  };
}

const openWorkspaceModal = vi.fn();

function renderPage(search = "", ended = false) {
  const context = {
    refreshEpoch: 0,
    online: true,
    ended,
    relationshipId: REL_ID,
    openWorkspaceModal,
  };
  return render(
    <MemoryRouter initialEntries={[`/clients/${REL_ID}/history${search}`]}>
      <Routes>
        <Route
          path="/clients/:relationshipId"
          element={<Outlet context={context} />}
        >
          <Route path="history" element={<ClientHistoryPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("formatHistoryWhen", () => {
  it("formats absolute civil date and clock (not relative)", () => {
    const label = formatHistoryWhen(
      "2026-10-16T16:00:00.000Z",
      "Asia/Kolkata",
      new Date("2026-11-17T12:00:00.000Z"),
    );
    expect(label).toMatch(/^Fri 16 Oct,/);
    expect(label).toMatch(/\d{1,2}:\d{2} [ap]m$/);
    expect(label).not.toMatch(/ago|yesterday|just now/);
  });
});

describe("ClientHistoryPage", () => {
  beforeEach(() => {
    openWorkspaceModal.mockReset();
    api.listTrainerNotes.mockReset();
    api.listTrainerNotes.mockResolvedValue({
      items: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          body: "Knee pain on lunges, use step-ups.",
          visibility: "private",
          createdAt: "2026-10-10T08:00:00.000Z",
        },
      ],
      nextCursor: null,
    });
    api.listHistory.mockReset();
    api.listHistory.mockResolvedValue({
      items: [
        item({
          id: "11111111-1111-4111-8111-111111111111",
          kind: "checkin_submitted",
          title: "Check-in submitted",
          occurredAt: "2026-10-16T16:00:00.000Z",
        }),
        item({
          id: "22222222-2222-4222-8222-222222222222",
          kind: "meal_compliance",
          title: "Meal Confirmed",
          occurredAt: "2026-10-15T12:00:00.000Z",
        }),
      ],
      nextCursor: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("opens on coaching decisions, by month, and each line opens its record", async () => {
    api.listHistory.mockResolvedValue({
      items: [
        item({
          id: "44444444-4444-4444-8444-444444444444",
          kind: "checkin_reviewed",
          title: "Check-in reviewed",
          status: "needs_follow_up",
          checkinId: "55555555-5555-4555-8555-555555555555",
          occurredAt: "2026-10-16T16:00:00.000Z",
        }),
        item({
          id: "66666666-6666-4666-8666-666666666666",
          kind: "plan_version",
          title: "Plan “Coaching plan” v2 effective",
          status: "effective",
          occurredAt: "2026-10-02T12:00:00.000Z",
        }),
      ],
      nextCursor: null,
    });
    renderPage();
    const rows = await screen.findAllByTestId("history-row");
    // The API is asked for decisions only, so meals never crowd them out.
    expect(api.listHistory.mock.calls[0]?.[1]?.kinds).toEqual([
      "plan_version",
      "configuration_activated",
      "subscription_revision",
      "checkin_reviewed",
      "onboarding_reviewed",
      "intervention",
    ]);
    expect(screen.getByRole("heading", { name: "Coaching decisions" })).toBeTruthy();
    expect(screen.getAllByTestId("history-day")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "October" })).toBeTruthy();
    expect(rows[0]!.textContent).toMatch(/You reviewed .*check-in/);
    expect(rows[0]!.textContent).toMatch(/Fri 16 Oct, 9:30 pm/);
    expect(rows[0]!.getAttribute("href")).toBe(
      `/clients/${REL_ID}/check-ins/55555555-5555-4555-8555-555555555555`,
    );
    expect(rows[1]!.getAttribute("href")).toBe(`/clients/${REL_ID}/plan`);
    expect(screen.queryByRole("button", { name: /^Type/ })).toBeNull();
  });

  it("keeps the coach's notes beside the list; an ended client's are only read", async () => {
    renderPage();
    const notes = within(screen.getByTestId("coach-notes"));
    expect(await notes.findByText("Knee pain on lunges, use step-ups.")).toBeTruthy();
    fireEvent.click(notes.getByRole("button", { name: "Add note" }));
    expect(openWorkspaceModal).toHaveBeenCalledWith({ type: "note" });
    cleanup();
    renderPage("", true);
    const ended = within(screen.getByTestId("coach-notes"));
    expect(await ended.findByText("Knee pain on lunges, use step-ups.")).toBeTruthy();
    expect(ended.queryByRole("button")).toBeNull();
  });

  it("groups everything by day with sentence titles and an actor line, no raw ids", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("radio", { name: "Everything" }));
    await waitFor(() => {
      expect(screen.getAllByTestId("history-day").length).toBe(2);
    });
    const days = screen.getAllByTestId("history-day");
    expect(within(days[0]!).getByRole("heading", { name: "Fri 16 Oct" })).toBeTruthy();
    expect(within(days[1]!).getByRole("heading", { name: "Thu 15 Oct" })).toBeTruthy();
    const rows = screen.getAllByTestId("history-row");
    expect(rows[0]!.textContent).toMatch(/sent a check-in/);
    expect(rows[0]!.textContent).toMatch(/Submitted by/);
    expect(screen.queryByText(/Check-in submitted|Meal Confirmed/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it("Everything asks for every kind, and the Type menu narrows it in the API", async () => {
    renderPage("?view=all");
    await waitFor(() => {
      expect(api.listHistory).toHaveBeenCalled();
    });
    expect(api.listHistory.mock.calls[0]?.[1]?.kinds).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: /^Type/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Plans" }));
    await waitFor(() => {
      expect(api.listHistory.mock.calls.at(-1)?.[1]?.kinds).toEqual([
        "plan_version",
        "configuration_activated",
        "subscription_revision",
      ]);
    });
    fireEvent.click(screen.getByRole("button", { name: /^Type/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "All" }));
    await waitFor(() => {
      expect(api.listHistory.mock.calls.at(-1)?.[1]?.kinds).toBeUndefined();
    });
  });

  it("searches the loaded rows and offers the date range menu", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByTestId("history-row").length).toBe(2);
    });
    fireEvent.change(screen.getByLabelText("Search history"), { target: { value: "check-in" } });
    expect(screen.getAllByTestId("history-row").length).toBe(1);
    fireEvent.change(screen.getByLabelText("Search history"), { target: { value: "zzz" } });
    expect(screen.getByText("Nothing matches “zzz”.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Date range/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Custom range" }));
    expect(screen.getAllByText("Choose a date").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByDisplayValue(/mm\/dd\/yyyy/i)).toBeNull();
  });

  it("shows empty copy when nothing is recorded", async () => {
    api.listHistory.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("No coaching decisions yet")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("radio", { name: "Everything" }));
    expect(await screen.findByText("Nothing recorded yet")).toBeTruthy();
  });
});

describe("ClientHistoryPage pages", () => {
  const line = (id: string, occurredAt: string) =>
    item({ id, kind: "plan_version", title: `Plan ${id.slice(0, 1)} effective`, occurredAt });
  const A = line("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "2026-10-16T12:00:00.000Z");
  const B = line("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "2026-10-02T12:00:00.000Z");

  beforeEach(() => {
    api.listTrainerNotes.mockResolvedValue({ items: [], nextCursor: null });
    api.listHistory.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("loads older lines as the end comes into view, once, and retries", async () => {
    const ends = watchListEnds();
    let fail!: (err: Error) => void;
    api.listHistory.mockResolvedValueOnce({ items: [A], nextCursor: "c1" });
    api.listHistory.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    api.listHistory.mockResolvedValueOnce({ items: [A, B], nextCursor: null });
    renderPage();
    await screen.findByTestId("history-row");
    await waitFor(() => expect(ends.watching).toBe(1));
    ends.reach(3);
    expect(api.listHistory).toHaveBeenCalledTimes(2);
    await act(async () => fail(new Error("boom")));
    ends.reach();
    expect(api.listHistory).toHaveBeenCalledTimes(2);
    expect(screen.getAllByTestId("history-row")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getAllByTestId("history-row")).toHaveLength(2));
    expect(api.listHistory.mock.calls.at(-1)![1]).toMatchObject({ cursor: "c1" });
  });

  it("keeps the older lines when coming back to the window", async () => {
    const ends = watchListEnds();
    api.listHistory.mockResolvedValueOnce({ items: [A], nextCursor: "c1" });
    api.listHistory.mockResolvedValueOnce({ items: [B], nextCursor: null });
    api.listHistory.mockResolvedValueOnce({ items: [A], nextCursor: "c1" });
    renderPage();
    await screen.findByTestId("history-row");
    ends.reach();
    await waitFor(() => expect(screen.getAllByTestId("history-row")).toHaveLength(2));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(api.listHistory).toHaveBeenCalledTimes(3);
    expect(screen.getAllByTestId("history-row")).toHaveLength(2);
    // Nothing older is left, so the refresh did not bring the old cursor back.
    ends.reach();
    expect(api.listHistory).toHaveBeenCalledTimes(3);
  });
});
