/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";

const ACTIVE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ENDED = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const api = vi.hoisted(() => ({
  listClients: vi.fn(),
  listTrainerCheckinInbox: vi.fn(),
  listCheckins: vi.fn(),
  nudgeActivity: vi.fn(),
  getCheckinReviewContext: vi.fn(),
  getClientWorkspace: vi.fn(),
  recordCheckinReview: vi.fn(),
  createTrainerNote: vi.fn(),
}));
const media = vi.hoisted(() => ({ desk: false }));
vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../lib/stage1-api", () => ({
  stage1Api: {
    getWorkspaceWeek: vi.fn(async () => ({ days: [] })),
    getActivityFeed: vi.fn(async () => ({ events: [] })),
  },
}));
vi.mock("../hooks/useMediaQuery", () => ({ useMediaQuery: () => media.desk }));
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }),
}));

import { CheckinsPage } from "./CheckinsPage";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

function item(rid: string, name: string, id: string, status: string) {
  return {
    coachingRelationshipId: rid,
    traineeUserId: "u-" + id,
    traineeDisplayName: name,
    traineeTimezone: "Asia/Kolkata",
    checkin: {
      id,
      status,
      localDate: "2026-10-21",
      submittedAt: status === "submitted" ? "2026-10-21T04:30:00.000Z" : null,
    },
  };
}

// Names are deliberately not the old hard-coded demo first names.
function seed() {
  api.listClients.mockResolvedValue({
    items: [
      { relationshipId: ACTIVE, traineeDisplayName: "Rohan Mehta", status: "active" },
      { relationshipId: ENDED, traineeDisplayName: "Tara Shah", status: "ended" },
    ],
  });
  api.listTrainerCheckinInbox.mockResolvedValue({
    items: [
      item(ACTIVE, "Rohan Mehta", "c1", "submitted"),
      item(ENDED, "Tara Shah", "c2", "submitted"),
    ],
  });
  api.listCheckins.mockImplementation(async (rid: string) => ({
    items: [
      {
        id: "r-" + rid,
        status: "reviewed",
        localDate: "2026-10-20",
        submittedAt: null,
      },
    ],
  }));
}

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CheckinsPage />
      <Address />
      <Link to="/checkins">Check-ins menu</Link>
    </MemoryRouter>,
  );
}

describe("CheckinsPage (Z7-3)", () => {
  beforeEach(seed);
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("hides ended clients by relationship status, whatever their name", async () => {
    renderAt("/checkins?tab=to-review");
    await waitFor(() =>
      expect(screen.getAllByText("Rohan Mehta").length).toBeGreaterThan(0),
    );
    expect(screen.queryByText("Tara Shah")).toBeNull();
  });

  it("does not hide an active client who shares a former demo first name", async () => {
    api.listClients.mockResolvedValue({
      items: [{ relationshipId: ACTIVE, traineeDisplayName: "Kavya Rao", status: "active" }],
    });
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [item(ACTIVE, "Kavya Rao", "c1", "submitted")],
    });
    renderAt("/checkins");
    await waitFor(() =>
      expect(screen.getAllByText("Kavya Rao").length).toBeGreaterThan(0),
    );
  });

  it("counts a tab only once its rows are loaded, and keeps the open counts on Reviewed", async () => {
    renderAt("/checkins?tab=to-review");
    const tab = (name: RegExp) => screen.getByRole("tab", { name });
    await waitFor(() => expect(tab(/^To review/).textContent).toBe("To review1"));
    expect(screen.getByText("1 to review")).toBeTruthy();
    // Not loaded yet: no count, never a 0 that reads as "none".
    expect(tab(/^Reviewed/).textContent).toBe("Reviewed");
    api.listTrainerCheckinInbox.mockResolvedValue({ items: [], nextCursor: null });
    fireEvent.click(tab(/^Reviewed/));
    await waitFor(() => expect(tab(/^Reviewed/).textContent).toBe("Reviewed0"));
    expect(tab(/^To review/).textContent).toBe("To review1");
    expect(screen.queryByText("Nothing to review")).toBeNull();
  });

  it("the Reviewed tab makes one segment=reviewed inbox call, no per-client reads, and skips ended clients", async () => {
    const day = new Date().toISOString().slice(0, 10);
    const reviewed = (rid: string, name: string, id: string) => {
      const base = item(rid, name, id, "reviewed");
      return {
        ...base,
        checkin: {
          ...base.checkin,
          localDate: day,
          review: { createdAt: `${day}T05:00:00.000Z` },
        },
      };
    };
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [reviewed(ACTIVE, "Rohan Mehta", "r1"), reviewed(ENDED, "Tara Shah", "r2")],
      nextCursor: null,
    });
    renderAt("/checkins?tab=reviewed");
    await waitFor(() =>
      expect(screen.getAllByText("Rohan Mehta").length).toBeGreaterThan(0),
    );
    expect(screen.queryByText("Tara Shah")).toBeNull();
    expect(api.listTrainerCheckinInbox).toHaveBeenCalledTimes(1);
    expect(api.listTrainerCheckinInbox.mock.calls[0]![0]).toMatchObject({
      segment: "reviewed",
    });
    expect(api.listCheckins).not.toHaveBeenCalled();
  });

  it("the Reviewed tab follows the cursor when a page is full", async () => {
    const day = new Date().toISOString().slice(0, 10);
    const reviewed = (id: string) => {
      const base = item(ACTIVE, "Rohan Mehta", id, "reviewed");
      return {
        ...base,
        checkin: { ...base.checkin, localDate: day, review: { createdAt: `${day}T05:00:00.000Z` } },
      };
    };
    api.listTrainerCheckinInbox
      .mockResolvedValueOnce({ items: [reviewed("r1")], nextCursor: "cur-2" })
      .mockResolvedValueOnce({ items: [reviewed("r2")], nextCursor: null });
    renderAt("/checkins?tab=reviewed");
    await waitFor(() => expect(api.listTrainerCheckinInbox).toHaveBeenCalledTimes(2));
    expect(api.listTrainerCheckinInbox.mock.calls[1]![0]).toMatchObject({
      segment: "reviewed",
      cursor: "cur-2",
    });
  });

  it("the Upcoming tab lists scheduled check-ins, skips ended clients and keeps the other counts", async () => {
    api.listTrainerCheckinInbox.mockReset();
    api.listTrainerCheckinInbox.mockImplementation(
      async (params?: { segment?: string }) =>
        params?.segment === "upcoming"
          ? {
              items: [
                item(ACTIVE, "Rohan Mehta", "u1", "scheduled"),
                item(ENDED, "Tara Shah", "u2", "scheduled"),
              ],
              nextCursor: null,
            }
          : {
              items: [item(ACTIVE, "Meera Iyer", "s1", "submitted")],
              nextCursor: null,
            },
    );
    renderAt("/checkins?tab=upcoming");
    await waitFor(() =>
      expect(screen.getAllByText("Rohan Mehta").length).toBeGreaterThan(0),
    );
    expect(screen.queryByText("Tara Shah")).toBeNull();
    expect(screen.queryByText("Meera Iyer")).toBeNull();
    expect(api.listTrainerCheckinInbox).toHaveBeenCalledWith(
      expect.objectContaining({ segment: "upcoming" }),
    );
    expect(screen.getByRole("tab", { name: /To review/ }).textContent).toContain("1");
    expect(screen.getByText("1 to review")).toBeTruthy();
    const tab = screen.getByRole("tab", { name: /Upcoming/ });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    const open = screen.getByRole("link", { name: /Rohan Mehta/ });
    expect(open.getAttribute("href")).toBe(`/clients/${ACTIVE}/check-ins`);
  });

  it("a reviewed row links to its review so earlier feedback stays readable", async () => {
    api.listTrainerCheckinInbox.mockReset();
    const base = item(ACTIVE, "Rohan Mehta", "r1", "reviewed");
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [
        {
          ...base,
          checkin: {
            ...base.checkin,
            review: { createdAt: new Date().toISOString() },
            localDate: new Date().toISOString().slice(0, 10),
          },
        },
      ],
      nextCursor: null,
    });
    renderAt("/checkins?tab=reviewed");
    const view = await screen.findByRole("link", { name: /Rohan Mehta/ });
    expect(view.getAttribute("href")).toBe(
      `/clients/${ACTIVE}/check-ins/r1?from=inbox`,
    );
  });

  it("opens on To review for ?tab=to-review and for no param", async () => {
    for (const url of ["/checkins?tab=to-review", "/checkins"]) {
      renderAt(url);
      const tab = await screen.findByRole("tab", { name: /To review/ });
      expect(tab.getAttribute("aria-selected")).toBe("true");
      cleanup();
    }
  });

  it("shows the empty state on To review with nothing waiting", async () => {
    api.listTrainerCheckinInbox.mockResolvedValue({ items: [] });
    renderAt("/checkins?tab=to-review");
    expect(await screen.findByText("No check-ins waiting")).toBeTruthy();
    expect(screen.queryByText(/Next due/)).toBeNull();
    expect(screen.getByText("When a client sends a check-in, it shows here.")).toBeTruthy();
    expect(screen.getByText("Nothing to review")).toBeTruthy();
  });

  it("names the next due client and date in the empty state, from loaded Due rows", async () => {
    const dueRow = (rid: string, name: string, id: string, localDate: string) => ({
      ...item(rid, name, id, "due"),
      checkin: { id, status: "due", localDate, submittedAt: null },
    });
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [
        dueRow(ACTIVE, "Rohan Mehta", "c1", "2026-10-21"),
        dueRow("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Arjun Kapoor", "c3", "2026-10-23"),
        dueRow("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Neha Reddy", "c4", "2026-10-21"),
      ],
    });
    renderAt("/checkins?tab=to-review");
    expect(
      await screen.findByText("You're up to date. Next due: Rohan and Neha on Wed 21 Oct."),
    ).toBeTruthy();
  });

  it("shows the lede and when each was sent, with the weekday", async () => {
    renderAt("/checkins");
    expect(await screen.findByText("1 to review")).toBeTruthy();
    expect(screen.getByText("Sent Wed 21 Oct, 10:00 am")).toBeTruthy();
  });

  it("offers only Remind on Due and Overdue rows, and makes each row the link", async () => {
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [
        item(ACTIVE, "Rohan Mehta", "c1", "due"),
        item("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Arjun Kapoor", "c3", "overdue"),
        item("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Neha Reddy", "c4", "submitted"),
      ],
    });
    api.nudgeActivity.mockResolvedValue({ deduped: false, delivery: "push", inboxReason: null });
    renderAt("/checkins?tab=due");
    const list = await screen.findByRole("list", { name: "Check-ins inbox" });
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    expect(within(list).getByRole("link").getAttribute("href")).toBe(
      `/clients/${ACTIVE}/check-ins`,
    );
    fireEvent.click(within(list).getByRole("button", { name: "Remind Rohan Mehta" }));
    await waitFor(() => expect(api.nudgeActivity).toHaveBeenCalledTimes(1));
    expect(api.nudgeActivity.mock.calls[0]![1]).toEqual({
      activityType: "checkin",
      activityId: "c1",
    });
    expect((await screen.findByTestId("inbox-remind-notice")).textContent).toBe(
      "Reminder sent to Rohan.",
    );
    fireEvent.click(screen.getByRole("tab", { name: /Overdue/ }));
    expect(
      await screen.findByRole("button", { name: "Remind Arjun Kapoor" }),
    ).toBeTruthy();
    expect(screen.getByText(/days late$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /To review/ }));
    expect(
      (await screen.findByRole("link", { name: /Neha Reddy/ })).getAttribute("href"),
    ).toBe("/clients/dddddddd-dddd-4ddd-8ddd-dddddddddddd/check-ins/c4?from=inbox");
    expect(screen.queryByRole("button", { name: /Remind/ })).toBeNull();
  });

  it("says so when Remind fails, in plain words", async () => {
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [item(ACTIVE, "Rohan Mehta", "c1", "overdue")],
    });
    api.nudgeActivity.mockRejectedValue(new Error("boom"));
    renderAt("/checkins?tab=overdue");
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remind/ }))[0]!);
    const notice = await screen.findByTestId("inbox-remind-notice");
    expect(notice.textContent).not.toMatch(/boom/);
    expect(notice.textContent).toBeTruthy();
  });
});

describe("CheckinsPage desk", () => {
  const SECOND = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  function context(checkinId: string) {
    const rid = checkinId === "c1" ? ACTIVE : SECOND;
    const at = "2026-10-21T04:30:00.000Z";
    return {
      checkin: {
        id: checkinId,
        coachingRelationshipId: rid,
        localDate: "2026-10-21",
        recordStatus: "submitted",
        status: "submitted",
        submittedAt: at,
        answers: null,
        review: null,
      },
      pinnedForm: { fields: [] },
      measurements: [],
      previousNotes: [],
      photos: [],
      activeExceptions: [],
    };
  }

  beforeEach(() => {
    media.desk = true;
    seed();
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [
        item(ACTIVE, "Rohan Mehta", "c1", "submitted"),
        item(SECOND, "Priya Nair", "c2", "submitted"),
      ],
    });
    api.getCheckinReviewContext.mockImplementation(async (id: string) => context(id));
    api.getClientWorkspace.mockResolvedValue({
      header: { clientWhatsappE164: "+919800000000", endedAt: null },
      plan: { plan: null, version: null },
    });
    api.recordCheckinReview.mockResolvedValue({});
    api.createTrainerNote.mockResolvedValue({});
  });
  afterEach(() => {
    media.desk = false;
    cleanup();
    vi.clearAllMocks();
  });

  const row = (name: RegExp) =>
    within(screen.getByRole("list", { name: "Check-ins to review" })).getByRole("button", { name });
  const note = () => screen.findByPlaceholderText("Optional note") as Promise<HTMLTextAreaElement>;
  const address = () => screen.getByTestId("address").textContent;

  it("picks the first check-in and names it in the address", async () => {
    renderAt("/checkins");
    expect(await screen.findByRole("heading", { name: "Rohan Mehta" })).toBeTruthy();
    expect(row(/Rohan/).getAttribute("aria-current")).toBe("true");
    expect(row(/Priya/).getAttribute("aria-current")).toBeNull();
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
  });

  const settle = <T,>() => {
    let done!: (value: T) => void;
    const promise = new Promise<T>((resolve) => (done = resolve));
    return { promise, done };
  };
  const tabNamed = (name: RegExp) => screen.getByRole("tab", { name });

  // The router shows a clicked tab a moment later than it changes the address,
  // so a list that arrives in between still draws the tab being left.
  it("stays on the tab just clicked when the old tab's list arrives at the same moment", async () => {
    renderAt("/checkins?tab=due");
    await waitFor(() => expect(tabNamed(/^To review/).textContent).toBe("To review2"));

    const slow = settle<{ items: ReturnType<typeof item>[]; nextCursor: null }>();
    api.listTrainerCheckinInbox.mockReturnValueOnce(slow.promise);
    fireEvent.click(tabNamed(/^Reviewed/));
    await waitFor(() => expect(address()).toBe("?tab=reviewed"));

    const day = new Date().toISOString().slice(0, 10);
    const old = item(ACTIVE, "Rohan Mehta", "r1", "reviewed");
    await act(async () => {
      fireEvent.click(tabNamed(/^To review/));
      slow.done({
        items: [{ ...old, checkin: { ...old.checkin, localDate: day } }],
        nextCursor: null,
      });
      await slow.promise;
    });

    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
    expect(tabNamed(/^To review/).getAttribute("aria-selected")).toBe("true");
    expect(tabNamed(/^Reviewed/).getAttribute("aria-selected")).toBe("false");
  });

  it("stays on the tab just clicked when a review is saved at the same moment", async () => {
    const saved = settle<object>();
    api.recordCheckinReview.mockReturnValueOnce(saved.promise);
    renderAt("/checkins");
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
    fireEvent.click(await screen.findByRole("button", { name: "Save review" }));
    await waitFor(() => expect(api.recordCheckinReview).toHaveBeenCalledTimes(1));

    const due = tabNamed(/^Due/);
    due.focus();
    await act(async () => {
      fireEvent.click(due);
      saved.done({});
      await saved.promise;
    });

    expect((await screen.findByTestId("inbox-saved-notice")).textContent).toBe(
      "Rohan's review is saved.",
    );
    expect(address()).toBe("?tab=due");
    expect(tabNamed(/^Due/).getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabNamed(/^Due/));
  });

  it("goes by a check-in picked right after a tab click", async () => {
    renderAt("/checkins");
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
    await act(async () => {
      fireEvent.click(tabNamed(/^Due/));
      fireEvent.click(row(/Priya/));
    });
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c2"));
  });

  it("still names a check-in in the address after a click on the tab already open", async () => {
    renderAt("/checkins?tab=due");
    await waitFor(() => expect(tabNamed(/^To review/).textContent).toBe("To review2"));
    fireEvent.click(tabNamed(/^Due/)); // The address stays as it was, so nothing is on its way.
    fireEvent.click(screen.getByRole("link", { name: "Check-ins menu" }));
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
  });

  it("still names a check-in in the address after a tab click, a link and a pick", async () => {
    renderAt("/checkins");
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
    fireEvent.click(tabNamed(/^To review/));
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
    fireEvent.click(tabNamed(/^Due/));
    await waitFor(() => expect(address()).toBe("?tab=due"));
    fireEvent.click(screen.getByRole("link", { name: "Check-ins menu" }));
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c1"));
    fireEvent.click(row(/Priya/));
    await waitFor(() => expect(address()).toBe("?tab=to-review&checkin=c2"));
  });

  it("follows the address", async () => {
    renderAt("/checkins?tab=to-review&checkin=c2");
    expect(await screen.findByRole("heading", { name: "Priya Nair", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What Priya said", level: 3 })).toBeTruthy();
    expect(row(/Priya/).getAttribute("aria-current")).toBe("true");
    expect(api.getCheckinReviewContext).toHaveBeenCalledWith("c2");
  });

  it("keeps an unsaved note through another row and back, and says so on the row", async () => {
    renderAt("/checkins");
    fireEvent.change(await note(), { target: { value: "Half written" } });
    fireEvent.click(row(/Priya/));
    await screen.findByRole("heading", { name: "Priya Nair" });
    expect((await note()).value).toBe("");
    expect(row(/Rohan/).textContent).toContain("Note not saved");
    fireEvent.click(row(/Rohan/));
    await screen.findByRole("heading", { name: "Rohan Mehta" });
    expect((await note()).value).toBe("Half written");
  });

  it("moves through the queue with the arrow keys, taking focus along", async () => {
    renderAt("/checkins");
    await screen.findByRole("heading", { name: "Rohan Mehta" });
    row(/Rohan/).focus();
    fireEvent.keyDown(row(/Rohan/), { key: "ArrowDown" });
    await screen.findByRole("heading", { name: "Priya Nair" });
    expect(document.activeElement).toBe(row(/Priya/));
    fireEvent.keyDown(row(/Priya/), { key: "ArrowUp" });
    await screen.findByRole("heading", { name: "Rohan Mehta" });
    expect(document.activeElement).toBe(row(/Rohan/));
  });

  it("advances to the next after a save, then shows the empty state", async () => {
    renderAt("/checkins");
    fireEvent.click(await screen.findByRole("button", { name: "Save review" }));
    expect((await screen.findByTestId("inbox-saved-notice")).textContent).toBe(
      "Rohan's review is saved.",
    );
    await screen.findByRole("heading", { name: "Priya Nair" });
    expect(screen.queryByRole("button", { name: /Rohan/ })).toBeNull();
    expect(screen.getByRole("tab", { name: /To review/ }).textContent).toContain("1");
    await waitFor(() => expect(document.activeElement).toBe(row(/Priya/)));
    expect(address()).toBe("?tab=to-review&checkin=c2");

    fireEvent.click(await screen.findByRole("button", { name: "Save review" }));
    expect(await screen.findByText("No check-ins waiting")).toBeTruthy();
    expect(screen.getByTestId("inbox-saved-notice").textContent).toBe("Priya's review is saved.");
    expect(api.recordCheckinReview.mock.calls.map((call) => call[0])).toEqual(["c1", "c2"]);
  });

  describe("a save that returns after the trainer has picked another client", () => {
    const third = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const neha = () => screen.findByRole("heading", { name: "Neha Reddy" });
    async function saveThenPickNeha() {
      let settle: { ok: () => void; fail: () => void } | null = null;
      api.recordCheckinReview.mockImplementation(
        () =>
          new Promise((resolve, reject) => {
            settle = { ok: () => resolve({}), fail: () => reject(new Error("D1_ERROR")) };
          }),
      );
      api.listTrainerCheckinInbox.mockResolvedValue({
        items: [
          item(ACTIVE, "Rohan Mehta", "c1", "submitted"),
          item(SECOND, "Priya Nair", "c2", "submitted"),
          item(third, "Neha Reddy", "c3", "submitted"),
        ],
      });
      renderAt("/checkins");
      fireEvent.click(await screen.findByRole("button", { name: "Save review" }));
      await waitFor(() => expect(settle).not.toBeNull());
      fireEvent.click(row(/Neha/));
      await neha();
      return settle!;
    }

    it("stays with their pick and only takes the saved row off the list", async () => {
      const save = await saveThenPickNeha();
      save.ok();
      expect((await screen.findByTestId("inbox-saved-notice")).textContent).toBe(
        "Rohan's review is saved.",
      );
      await waitFor(() => expect(screen.queryByRole("button", { name: /Rohan/ })).toBeNull());
      expect(await neha()).toBeTruthy();
      expect(address()).toBe("?tab=to-review&checkin=c3");
    });

    it("says when it was not saved, and keeps the row", async () => {
      const save = await saveThenPickNeha();
      save.fail();
      expect((await screen.findByTestId("inbox-saved-notice")).textContent).toBe(
        "Rohan's review wasn't saved. Open it and try again.",
      );
      expect(row(/Rohan/)).toBeTruthy();
      expect(address()).toBe("?tab=to-review&checkin=c3");
    });
  });

  it("after the last row is saved, chooses the one before it, not the first", async () => {
    const third = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    api.listTrainerCheckinInbox.mockResolvedValue({
      items: [
        item(ACTIVE, "Rohan Mehta", "c1", "submitted"),
        item(SECOND, "Priya Nair", "c2", "submitted"),
        item(third, "Neha Reddy", "c3", "submitted"),
      ],
    });
    renderAt("/checkins?tab=to-review&checkin=c3");
    await screen.findByRole("heading", { name: "Neha Reddy" });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByRole("heading", { name: "Priya Nair" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Neha Reddy/ })).toBeNull());
    expect(address()).toBe("?tab=to-review&checkin=c2");
  });

  it("keeps the row and the note when saving fails, without raw text", async () => {
    api.recordCheckinReview.mockRejectedValue(new Error("D1_ERROR constraint"));
    const { container } = renderAt("/checkins");
    fireEvent.change(await note(), { target: { value: "Keep me" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByRole("button", { name: /Try again|Retry/ })).toBeTruthy();
    expect(container.textContent).not.toMatch(/D1_ERROR/);
    expect((await note()).value).toBe("Keep me");
    expect(row(/Rohan/)).toBeTruthy();
  });

  it("keeps a note still to send through another row and back, then sends the note alone", async () => {
    renderAt("/checkins?tab=to-review&checkin=c1");
    api.createTrainerNote.mockRejectedValueOnce(new Error("boom"));
    fireEvent.change(await note(), { target: { value: "Good week" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const owed = "The review is saved, but your note isn't. Try again.";
    expect(await screen.findByText(owed)).toBeTruthy();

    fireEvent.click(row(/Priya/));
    expect(await screen.findByRole("heading", { name: "Priya Nair", level: 2 })).toBeTruthy();
    expect(screen.queryByText(owed)).toBeNull();
    fireEvent.click(row(/Rohan/));
    expect(await screen.findByText(owed)).toBeTruthy();
    expect((await note()).value).toBe("Good week");

    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(api.createTrainerNote).toHaveBeenCalledTimes(2));
    expect(api.recordCheckinReview).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for a note still to send until its check-in is there again", async () => {
    renderAt("/checkins?tab=to-review&checkin=c1");
    api.createTrainerNote.mockRejectedValueOnce(new Error("boom"));
    fireEvent.change(await note(), { target: { value: "Good week" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    await screen.findByRole("button", { name: "Save note" });
    fireEvent.click(row(/Priya/));
    await screen.findByRole("heading", { name: "Priya Nair", level: 2 });

    // Back on Rohan, whose check-in does not load at first.
    api.getCheckinReviewContext.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(row(/Rohan/));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect((await note()).value).toBe("Good week");
    expect(screen.getByRole("button", { name: "Save note" })).toBeTruthy();
    expect(api.createTrainerNote).toHaveBeenCalledTimes(1);
  });

  it("offers no retry while the check-in of a note still to send is loading", async () => {
    renderAt("/checkins?tab=to-review&checkin=c1");
    api.createTrainerNote.mockRejectedValueOnce(new Error("boom"));
    fireEvent.change(await note(), { target: { value: "Good week" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    await screen.findByRole("button", { name: "Save note" });
    fireEvent.click(row(/Priya/));
    await screen.findByRole("heading", { name: "Priya Nair", level: 2 });

    api.getCheckinReviewContext.mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.click(row(/Rohan/));
    expect(await screen.findByText("Loading review…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("asks before the coaching change would lose a note typed for another client", async () => {
    renderAt("/checkins?tab=to-review&checkin=c2");
    fireEvent.change(await note(), { target: { value: "Rest more" } });
    fireEvent.click(row(/Rohan/));
    await screen.findByRole("heading", { name: "Rohan Mehta", level: 2 });
    fireEvent.click(screen.getByRole("radio", { name: "Adjust coaching" }));
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const ask = await screen.findByRole("dialog");
    expect(ask.textContent).toContain("A review note is not saved yet.");
    expect(address()).toContain("checkin=");
  });

  it("shows no ISO date or percentage anywhere", async () => {
    const { container } = renderAt("/checkins");
    await screen.findByRole("button", { name: "Save review" });
    const shown = container.textContent!.replace(address() ?? "", "");
    expect(shown).not.toMatch(/\d{4}-\d{2}-\d{2}|%/);
  });
});
