import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "../../test/render";
import { checkinSchema, trainerCheckinInboxItemSchema } from "@fitbud/contracts";
import { CheckinsList, type SectionState } from "./List";
import { buildCheckinListModel, civilDaysBetween, type CheckinSection } from "./model";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

vi.mock("react-native-gesture-handler", () => ({
  Swipeable: ({ children }: { children: unknown }) => children,
}));

function item(input: {
  id: string;
  name: string;
  status: "submitted" | "overdue" | "due" | "scheduled" | "reviewed";
  localDate: string;
  submittedAt?: string;
  reviewedAt?: string;
  words?: string;
  feedback?: string;
  tz?: string;
}) {
  const uuid = (n: string) => `00000000-0000-4000-8000-${n.padStart(12, "0")}`;
  return trainerCheckinInboxItemSchema.parse({
    checkin: checkinSchema.parse({
      id: uuid(input.id),
      coachingRelationshipId: uuid(`9${input.id}`),
      checkinScheduleId: null,
      localDate: input.localDate,
      windowStartsAt: "2026-10-15T18:30:00.000Z",
      windowEndsAt: "2026-10-16T18:29:00.000Z",
      recordStatus: input.submittedAt || input.reviewedAt ? "submitted" : "draft",
      recordVersion: 1,
      definitionVersion: 1,
      checkinFormVersionId: uuid("7"),
      answers: input.words ? { notes: input.words } : null,
      submittedAt: input.submittedAt ?? input.reviewedAt ?? null,
      status: input.status,
      review:
        input.status === "reviewed"
          ? {
              id: uuid(`5${input.id}`),
              checkinId: uuid(input.id),
              coachingRelationshipId: uuid(`9${input.id}`),
              trainerUserId: uuid("6"),
              outcome: "acknowledged",
              notes: input.feedback ?? null,
              createdAt: input.reviewedAt ?? "2026-10-18T04:00:00.000Z",
              updatedAt: input.reviewedAt ?? "2026-10-18T04:00:00.000Z",
            }
          : null,
      createdAt: "2026-10-12T00:00:00.000Z",
      updatedAt: "2026-10-12T00:00:00.000Z",
    }),
    coachingRelationshipId: uuid(`9${input.id}`),
    traineeUserId: uuid(`8${input.id}`),
    traineeDisplayName: input.name,
    traineeTimezone: input.tz ?? "Asia/Kolkata",
  });
}

const ITEMS = [
  item({
    id: "2",
    name: "Deepak Nair",
    status: "submitted",
    localDate: "2026-10-17",
    submittedAt: "2026-10-17T15:15:00.000Z",
    tz: "Asia/Dubai",
  }),
  item({
    id: "1",
    name: "Rohan Mehta",
    status: "submitted",
    localDate: "2026-10-16",
    submittedAt: "2026-10-16T16:00:00.000Z",
    words: "Weight is stuck, what to do?",
  }),
  item({ id: "3", name: "Arjun Kapoor", status: "overdue", localDate: "2026-10-16" }),
  item({ id: "4", name: "Aarav Shah", status: "due", localDate: "2026-10-18" }),
  item({
    id: "5",
    name: "Sneha Kapoor",
    status: "reviewed",
    localDate: "2026-10-08",
    reviewedAt: "2026-10-09T04:00:00.000Z",
  }),
  item({
    id: "6",
    name: "Meera Iyer",
    status: "reviewed",
    localDate: "2026-10-08",
    reviewedAt: "2026-10-09T20:00:00.000Z",
    feedback: "Great week.",
  }),
  item({ id: "7", name: "Neha Reddy", status: "scheduled", localDate: "2026-10-21" }),
  item({ id: "8", name: "Priya Nair", status: "scheduled", localDate: "2026-10-19" }),
];
const model = buildCheckinListModel(ITEMS, {
  trainerZone: "Asia/Kolkata",
  today: "2026-10-18",
  nowIso: "2026-10-18T12:00:00.000Z",
});
const EMPTY = { to_review: [], open: [], upcoming: [], reviewed: [] };

function state(over: Partial<SectionState> = {}): SectionState {
  return {
    loading: false,
    error: null,
    hasMore: false,
    loadingMore: false,
    moreError: null,
    onMore: vi.fn(),
    onRetry: vi.fn(),
    ...over,
  };
}

function renderList(over: Partial<Parameters<typeof CheckinsList>[0]> = {}) {
  const props = {
    loading: false,
    model,
    sections: { to_review: state(), open: state(), upcoming: state(), reviewed: state() },
    opened: new Set<CheckinSection>(),
    onOpenSection: vi.fn(),
    onReview: vi.fn(),
    onNudge: vi.fn(),
    onMarkReviewed: vi.fn(),
    ...over,
  };
  render(<CheckinsList {...props} />);
  return props;
}

const section = (id: CheckinSection) => within(screen.getByTestId(`checkins-section-${id}`));

describe("check-ins list model", () => {
  it("puts each check-in in the section of its status, longest wait first", () => {
    expect(model.to_review.map((r) => r.name)).toEqual(["Rohan Mehta", "Deepak Nair"]);
    expect(model.open.map((r) => r.name)).toEqual(["Arjun Kapoor", "Aarav Shah"]);
    expect(model.upcoming.map((r) => r.name)).toEqual(["Priya Nair", "Neha Reddy"]);
    expect(model.reviewed.map((r) => r.name)).toEqual(["Meera Iyer", "Sneha Kapoor"]);
  });

  it("quotes what the client wrote, else says which check-in it is", () => {
    expect(model.to_review.map((r) => r.line)).toEqual([
      "“Weight is stuck, what to do?”",
      "Check-in for Sat 17 Oct",
    ]);
  });

  it("dates every row in the coach's words", () => {
    expect(model.to_review[0]!.age).toBe("2 d ago");
    expect(model.open.map((r) => [r.line, r.age])).toEqual([
      ["Due Fri 16 Oct", "2 d late"],
      ["Due today", null],
    ]);
    expect(model.upcoming.map((r) => r.line)).toEqual(["Tomorrow · Mon 19 Oct", "Wed 21 Oct"]);
    // 20:00 UTC on 9 Oct is already the 10th for the coach.
    expect(model.reviewed.map((r) => r.line)).toEqual([
      "Feedback shared · Sat 10 Oct",
      "Reviewed · Fri 9 Oct",
    ]);
  });

  it("counts civil days and never goes negative", () => {
    expect(civilDaysBetween("2026-10-16", "2026-10-18")).toBe(2);
    expect(civilDaysBetween("2026-10-18", "2026-10-16")).toBe(0);
  });
});

describe("CheckinsList", () => {
  it("shows every section with its count and opens a check-in from its row", () => {
    const props = renderList();
    expect(section("to_review").getByText("2")).toBeTruthy();
    expect(section("open").getByText("Due and overdue")).toBeTruthy();
    expect(section("upcoming").getByText("Coming up")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review Deepak Nair's check-in" }));
    expect(props.onReview).toHaveBeenCalledWith(model.to_review[1]);
    fireEvent.click(screen.getByRole("button", { name: "Open Meera Iyer's reviewed check-in" }));
    expect(props.onReview).toHaveBeenCalledWith(model.reviewed[0]);
  });

  it("the avatar and name open the client's profile, not the check-in (Z14-33)", () => {
    const onOpenClient = vi.fn();
    const props = renderList({ onOpenClient });
    const links = screen.getAllByRole("button", { name: "Open Deepak Nair's profile" });
    expect(links.map((el) => el.getAttribute("data-testid")).sort()).toEqual([
      "client-avatar-link",
      "client-name-link",
    ]);
    links.forEach((el) => fireEvent.click(el));
    expect(onOpenClient).toHaveBeenCalledTimes(2);
    expect(onOpenClient).toHaveBeenCalledWith(model.to_review[1]!.relationshipId);
    expect(props.onReview).not.toHaveBeenCalled();
  });

  it("a check-in not sent yet can be reminded or lead to the client, never reviewed", () => {
    const onOpenClient = vi.fn();
    const props = renderList({ onOpenClient });
    expect(screen.queryByRole("button", { name: "Review Arjun Kapoor's check-in" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remind Arjun Kapoor" }));
    expect(props.onNudge).toHaveBeenCalledWith(model.open[0]);
    fireEvent.click(screen.getByRole("button", { name: "Open Neha Reddy, Wed 21 Oct" }));
    expect(onOpenClient).toHaveBeenCalledWith(model.upcoming[1]!.relationshipId);
  });

  const long = {
    ...EMPTY,
    upcoming: Array.from({ length: 9 }, (_, n) => ({
      ...model.upcoming[0]!,
      id: `up-${n}`,
      name: `Client ${n + 1}`,
    })),
  };

  it("folds a long section and asks to open it", () => {
    const props = renderList({ model: long });
    expect(screen.getAllByText(/^Client \d$/)).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show all 9, Coming up" }));
    expect(props.onOpenSection).toHaveBeenCalledWith("upcoming");
  });

  it("an opened section shows every row", () => {
    renderList({ model: long, opened: new Set<CheckinSection>(["upcoming"]) });
    expect(screen.getAllByText(/^Client \d$/)).toHaveLength(9);
    expect(screen.queryByText(/^Show/)).toBeNull();
  });

  it("says so when a section is empty, and offers a retry when it could not load", () => {
    const upcoming = state({ error: "failed" });
    renderList({
      model: EMPTY,
      sections: { to_review: state(), open: state(), upcoming, reviewed: state() },
    });
    expect(screen.getByText("No check-ins waiting. Nice.")).toBeTruthy();
    expect(screen.getByText("Nothing due or overdue.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again, Coming up" }));
    expect(upcoming.onRetry).toHaveBeenCalled();
  });

  it("waits for the top of the page before showing any row", () => {
    renderList({ loading: true, model: { ...EMPTY, reviewed: model.reviewed } });
    expect(screen.getByText("Loading check-ins…")).toBeTruthy();
    expect(screen.queryByText("Sneha Kapoor")).toBeNull();
  });
});
