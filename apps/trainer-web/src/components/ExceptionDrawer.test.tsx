/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { ReactElement } from "react";
import type { ExceptionDetail } from "@fitbud/contracts";

const EXC_ID = "44444444-4444-4444-8444-444444444444";
const REL_ID = "55555555-5555-4555-8555-555555555555";

const api = vi.hoisted(() => ({
  getException: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  getClientWorkspace: vi.fn(),
  getResponsiveness: vi.fn(),
  acknowledgeException: vi.fn(),
  resolveException: vi.fn(),
  listExceptions: vi.fn(),
  nudgeActivity: vi.fn(),
  bulkResolveExceptions: vi.fn(),
  undoBulkResolveExceptions: vi.fn(),
  undoExceptionAcknowledge: vi.fn(),
  getMealAssignment: vi.fn(),
}));

vi.mock("../lib/api", () => ({
  apiClient: {
    getException: api.getException,
    getWorkoutAssignment: api.getWorkoutAssignment,
    getClientWorkspace: api.getClientWorkspace,
    acknowledgeException: api.acknowledgeException,
    resolveException: api.resolveException,
    listExceptions: api.listExceptions,
    nudgeActivity: api.nudgeActivity,
    bulkResolveExceptions: api.bulkResolveExceptions,
    undoBulkResolveExceptions: api.undoBulkResolveExceptions,
    undoExceptionAcknowledge: api.undoExceptionAcknowledge,
    getMealAssignment: api.getMealAssignment,
  },
}));
// The Z14-26 composer has its own tests; here only its wiring matters.
vi.mock("./NoteComposer", () => ({
  NoteComposer: (props: {
    relationshipId: string;
    onSaved?: (message: string) => void;
    onClose?: () => void;
  }) => (
    <div data-testid="note-composer-stub" data-rid={props.relationshipId}>
      <button type="button" onClick={() => props.onSaved?.("Saved privately")}>
        Save stub note
      </button>
    </div>
  ),
}));
vi.mock("../lib/stage1-api", () => ({
  stage1Api: { getResponsiveness: api.getResponsiveness },
}));

import { ApiClientError } from "@fitbud/api-client";
import {
  REVIEW_ORDER_IDS,
  REVIEW_ORDER_ROWS,
} from "./side-panel/reviewOrder.fixture";
import { formatCivilDate, formatClockTime, formatLocalDate } from "@fitbud/core";
import {
  ExceptionDrawer,
  formatTimelineDateTime,
  notedStateText,
  outcomeChipLabel,
  outcomeOptions,
  windowLine,
  resolvedCloseLabel,
  trainerResolveBannerText,
  trainerResolveTimelineText,
} from "./ExceptionDrawer";
import { onNavBadgesRefresh } from "../lib/navBadges";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

const baseDetail: ExceptionDetail = {
  id: EXC_ID,
  coachingRelationshipId: REL_ID,
  type: "missed_workout",
  severity: "attention",
  status: "acknowledged",
  ruleVersion: "v1",
  sourceEntityType: "workout_assignment",
  sourceEntityId: "66666666-6666-4666-8666-666666666666",
  summary: "Missed Upper body A",
  details: null,
  detectedAt: "2026-10-22T06:00:00.000Z",
  activatedAt: "2026-10-22T06:00:00.000Z",
  acknowledgedAt: "2026-10-22T07:00:00.000Z",
  resolvedAt: null,
  closedReason: null,
  createdAt: "2026-10-22T06:00:00.000Z",
  updatedAt: "2026-10-22T07:00:00.000Z",
  actions: [],
};

// Acknowledged items show the outcome + note form straight away.
const detail: ExceptionDetail = { ...baseDetail };

const activeDetail: ExceptionDetail = {
  ...baseDetail,
  status: "active",
  acknowledgedAt: null,
  updatedAt: "2026-10-22T06:00:00.000Z",
};

const RESOLVED_AT = "2026-10-22T08:00:00.000Z";

function resolvedDetail(
  closedReason: ExceptionDetail["closedReason"],
): ExceptionDetail {
  return {
    ...detail,
    status: "resolved",
    resolvedAt: RESOLVED_AT,
    closedReason,
    updatedAt: RESOLVED_AT,
  };
}

function inRouter(ui: ReactElement) {
  return <MemoryRouter>{ui}</MemoryRouter>;
}

function stubWorkspaceApis() {
  api.getWorkoutAssignment.mockResolvedValue({
    workoutDayName: "Upper body A",
    windowEndsAt: "2026-10-22T12:00:00.000Z",
    workoutDay: { exercises: [] },
  });
  api.getClientWorkspace.mockResolvedValue({
    header: { traineeDisplayName: "Rohan Mehta", clientWhatsappE164: null },
  });
  api.getResponsiveness.mockRejectedValue(new Error("not needed"));
}

async function renderDrawer(onClose: () => void) {
  const utils = render(
    inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={onClose} />),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
  const note = await screen.findByRole("textbox");
  return { ...utils, note: note as HTMLTextAreaElement };
}

function mockSourceApis() {
  api.getWorkoutAssignment.mockResolvedValue({
    workoutDayName: "Upper body A",
    windowEndsAt: "2026-10-22T12:00:00.000Z",
    workoutDay: { exercises: [] },
  });
  api.getClientWorkspace.mockResolvedValue({
    header: { traineeDisplayName: "Rohan Mehta", clientWhatsappE164: null },
  });
  api.getResponsiveness.mockRejectedValue(new Error("not needed"));
}

describe("ExceptionDrawer focus (HM1)", () => {
  beforeEach(() => {
    api.getException.mockResolvedValue(detail);
    stubWorkspaceApis();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("focuses the Close (X) button when it opens", async () => {
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    await screen.findByRole("button", { name: "Resolve…" });
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Close" }),
    );
  });

  it("keeps focus in the note when the parent re-renders with a new onClose", async () => {
    const { note, rerender } = await renderDrawer(() => undefined);
    act(() => note.focus());
    fireEvent.change(note, { target: { value: "Talked, moving it to Sat" } });
    expect(document.activeElement).toBe(note);

    for (let i = 0; i < 3; i += 1) {
      rerender(
        inRouter(
          <ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />,
        ),
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(document.activeElement).toBe(note);
    }
    expect(note.value).toBe("Talked, moving it to Sat");
  });

  it("calls the latest onClose on Escape and from the X", async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = await renderDrawer(first);
    rerender(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={latest} />),
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(latest).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(latest).toHaveBeenCalledTimes(2);
    expect(first).not.toHaveBeenCalled();
  });
});

describe("ExceptionDrawer Noted, keep open focus (ED1)", () => {
  beforeEach(() => {
    stubWorkspaceApis();
    api.getException.mockResolvedValue(activeDetail);
    api.acknowledgeException.mockResolvedValue({
      ...activeDetail,
      status: "acknowledged",
      acknowledgedAt: "2026-10-22T07:00:00.000Z",
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps activeElement inside the drawer after Noted, keep open", async () => {
    render(
      inRouter(
        <ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />,
      ),
    );
    const markReviewed = await screen.findByRole("button", {
      name: "Noted, keep open",
    });

    api.getException.mockResolvedValue({
      ...activeDetail,
      status: "acknowledged",
      acknowledgedAt: "2026-10-22T07:00:00.000Z",
      updatedAt: "2026-10-22T07:00:00.000Z",
    });

    await act(async () => {
      markReviewed.focus();
      fireEvent.click(markReviewed);
    });

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Noted, keep open" }),
      ).toBeNull();
    });
    await waitFor(() => {
      const drawer = screen.getByRole("dialog", {
        name: "Needs attention detail",
      });
      expect(document.activeElement).not.toBe(document.body);
      expect(drawer.contains(document.activeElement)).toBe(true);
    });
    expect(api.acknowledgeException).toHaveBeenCalled();
  });
});

describe("ExceptionDrawer closedReason label (RL1b)", () => {
  beforeEach(() => {
    mockSourceApis();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("maps each closedReason to the trainer-facing prefix", () => {
    expect(resolvedCloseLabel("trainer")).toBe("Resolved by you");
    expect(resolvedCloseLabel(null)).toBe("Resolved by you");
    expect(resolvedCloseLabel("coaching_ended")).toBe(
      "Closed when coaching ended",
    );
  });

  it("builds trainer banner/timeline structure like RP-04 / frame 132", () => {
    const sameDay = new Date("2026-10-22T20:00:00.000Z");
    expect(
      trainerResolveBannerText({
        resolvedAt: RESOLVED_AT,
        outcomeLabel: "Talked to Rohan",
        timeZone: "UTC",
        now: sameDay,
      }),
    ).toBe("Resolved by you at 8:00 am · Talked to Rohan");
    expect(
      trainerResolveBannerText({
        resolvedAt: RESOLVED_AT,
        outcomeLabel: null,
        timeZone: "UTC",
        now: new Date("2026-10-25T09:00:00.000Z"),
      }),
    ).toBe(
      `Resolved by you on ${formatCivilDate(formatLocalDate(new Date(RESOLVED_AT), "UTC"))} at 8:00 am`,
    );
    expect(
      notedStateText("2026-10-22T09:52:00.000Z", "UTC", sameDay),
    ).toBe("Noted by you at 9:52 am · still open");
    expect(
      trainerResolveTimelineText({
        resolvedAt: RESOLVED_AT,
        outcomeLabel: "Talked to Rohan",
        timeZone: "UTC",
      }),
    ).toBe(
      `Resolved by you · Talked to Rohan · ${formatTimelineDateTime(RESOLVED_AT, "UTC")}`,
    );
  });

  it("Talked to {first}; without a name, Talked to the client", () => {
    expect(outcomeOptions("Rohan").map((o) => o.label)).toEqual([
      "Talked to Rohan",
      "Plan adjusted",
      "No action needed",
    ]);
    expect(outcomeOptions(null)[0]!.label).toBe("Talked to the client");
    expect(outcomeChipLabel("talked", "Rohan")).toBe("Talked to Rohan");
  });

  it("shows Closed when coaching ended on the timeline", async () => {
    api.getException.mockResolvedValue(resolvedDetail("coaching_ended"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect(
      await screen.findByText(/Closed when coaching ended ·/),
    ).toBeTruthy();
    expect(screen.queryByText(/Resolved by you/)).toBeNull();
    expect(screen.queryByTestId("exception-resolve-banner")).toBeNull();
  });

  it("shows a read-only trainer resolve banner without Undo", async () => {
    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    const banner = await screen.findByTestId("exception-resolve-banner");
    expect(banner.textContent).toMatch(/Resolved by you on /);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    const timeline = screen.getByTestId("exception-resolve-timeline");
    expect(timeline.textContent).toMatch(/Resolved by you ·/);
    // Datetime includes a clock, not civil date alone.
    expect(timeline.textContent).toMatch(/\d{1,2}:\d{2}\s?(am|pm)/i);
  });

  it("after Resolve shows just-now banner with outcome + Undo, then commits", async () => {
    api.getException.mockResolvedValue(detail);
    api.resolveException.mockResolvedValue(resolvedDetail("trainer"));
    api.acknowledgeException.mockResolvedValue(detail);

    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    expect(await screen.findByRole("textbox")).toBeTruthy();
    fireEvent.click(
      await screen.findByRole("button", { name: "Talked to Rohan" }),
    );

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));

    const banner = screen.getByTestId("exception-resolve-banner");
    expect(banner.textContent).toMatch(
      /^Resolved by you at \d{1,2}:\d{2} (am|pm) · Talked to Rohan/,
    );
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    const timeline = screen.getByTestId("exception-resolve-timeline");
    expect(timeline.textContent).toContain("Talked to Rohan");
    expect(api.resolveException).not.toHaveBeenCalled();

    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(api.resolveException).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.getByTestId("exception-resolve-banner").textContent).toMatch(
      /^Resolved by you on /,
    );
  });

  it("Undo cancels a pending Resolve before the POST", async () => {
    api.getException.mockResolvedValue(detail);

    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    expect(await screen.findByRole("textbox")).toBeTruthy();

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    vi.useRealTimers();
    await act(async () => {
      await Promise.resolve();
    });
    expect(await screen.findByRole("button", { name: "Resolve…" })).toBeTruthy();

    expect(api.resolveException).not.toHaveBeenCalled();
    expect(screen.queryByTestId("exception-resolve-banner")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Z7-5 side panel v3: one client's open items, arrows, n of m, Undo and Next.
// ---------------------------------------------------------------------------

const OTHER_REL = "77777777-7777-4777-8777-777777777777";

function itemId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/** Open item n of the client, detected n hours before a fixed instant. */
function openItem(n: number, overrides: Partial<ExceptionDetail> = {}): ExceptionDetail {
  const detectedAt = new Date(Date.UTC(2026, 9, 22, 12) - n * 3_600_000).toISOString();
  return {
    ...activeDetail,
    id: itemId(n),
    summary: `Missed workout ${n}`,
    details: { localDate: "2026-10-21" },
    detectedAt,
    activatedAt: detectedAt,
    createdAt: detectedAt,
    updatedAt: detectedAt,
    ...overrides,
  };
}

let lastSearch = "";
function SearchProbe() {
  lastSearch = useLocation().search;
  return null;
}

function renderPanel(
  items: ExceptionDetail[],
  opts: {
    exceptionId?: string;
    onClose?: () => void;
    onChanged?: () => void;
  } = {},
) {
  api.listExceptions.mockResolvedValue({ items, nextCursor: null });
  const byId = new Map(items.map((item) => [item.id, item]));
  api.getException.mockImplementation(async (id: string) => {
    const found = byId.get(id);
    if (!found) throw new Error("not found");
    return found;
  });
  const query = opts.exceptionId
    ? `/?client=${REL_ID}&exception=${opts.exceptionId}`
    : `/?client=${REL_ID}`;
  return render(
    <MemoryRouter initialEntries={[query]}>
      <Routes>
        <Route
          path="/"
          element={
            <>
              <SearchProbe />
              <ExceptionDrawer
                exceptionId={opts.exceptionId ?? null}
                onClose={opts.onClose ?? (() => undefined)}
                onChanged={opts.onChanged}
              />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function findTitle(text: RegExp) {
  return screen.findByRole("heading", { level: 3, name: text });
}

describe("One panel beside the page (D-WEB-41)", () => {
  const setWidth = (width: number) =>
    (
      window as unknown as { happyDOM: { setViewport: (v: { width: number }) => void } }
    ).happyDOM.setViewport({ width });

  let pageButton: HTMLButtonElement;
  beforeEach(() => {
    stubWorkspaceApis();
    pageButton = document.createElement("button");
    document.body.appendChild(pageButton);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    pageButton.remove();
    setWidth(1024);
  });

  async function open(onClose = vi.fn()) {
    renderPanel([openItem(1), openItem(2)], { onClose });
    await screen.findByRole("button", { name: "Noted, keep open" });
    return { dialog: screen.getByRole("dialog"), onClose };
  }

  it("shows one list-mode review with the W14 words", async () => {
    const { dialog } = await open();
    expect(screen.getByText(/^1 of 2$/)).toBeTruthy();
    // How serious it is stands in words, never in colour alone.
    expect(dialog.querySelector(".sp-age")?.textContent).toMatch(/^(Critical|Attention) · Open (for|since) /);
    expect(screen.getByRole("button", { name: /^Remind/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Resolve…?$/ })).toBeTruthy();
  });

  it("leaves the page usable: not modal, no backdrop, and the page keeps its own keys", async () => {
    const { dialog, onClose } = await open();
    expect(dialog.getAttribute("aria-modal")).toBe("false");
    expect(document.querySelector(".drawer-backdrop")).toBeNull();

    act(() => pageButton.focus());
    fireEvent.keyDown(pageButton, { key: "n" });
    fireEvent.keyDown(pageButton, { key: "ArrowRight" });
    expect(api.nudgeActivity).not.toHaveBeenCalled();
    expect(screen.getByText("1 of 2")).toBeTruthy();
    // Tab is not held: the browser moves on as usual.
    expect(fireEvent.keyDown(pageButton, { key: "Tab" })).toBe(true);
    // Escape is the panel's wherever the focus is.
    fireEvent.keyDown(pageButton, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape closes a dialog over the page first, then the panel", async () => {
    const { onClose } = await open();
    const over = document.createElement("div");
    over.setAttribute("aria-modal", "true");
    document.body.appendChild(over);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    over.remove();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape in a field on the page belongs to that field", async () => {
    const { onClose } = await open();
    const field = document.createElement("input");
    document.body.appendChild(field);
    act(() => field.focus());
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    field.remove();
  });

  it("on a phone it is the whole screen: modal, and Tab stays inside", async () => {
    setWidth(390);
    const { dialog } = await open();
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    act(() => pageButton.focus());
    fireEvent.keyDown(pageButton, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});

describe("Side panel v3 list (Z7-5)", () => {
  beforeEach(() => {
    stubWorkspaceApis();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("lists this client's open and noted items, Critical first then newest", async () => {
    // API order is not trusted: oldest first, plus a noted and a resolved row.
    const rows = [
      openItem(3),
      openItem(1),
      openItem(4, { status: "acknowledged", acknowledgedAt: "2026-10-22T09:00:00.000Z" }),
      openItem(5, { status: "resolved", resolvedAt: "2026-10-22T09:00:00.000Z" }),
      openItem(6, { severity: "critical" }),
      openItem(2),
    ];
    renderPanel(rows);
    // Critical first (item 6), then newest first; resolved is left out.
    expect(await findTitle(/Missed workout 6/)).toBeTruthy();
    expect(api.listExceptions).toHaveBeenCalledWith(REL_ID);
    expect(screen.getByText("1 of 5")).toBeTruthy();
    const seen: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const title = await screen.findByRole("heading", { level: 3, name: /Missed workout \d/ });
      seen.push(/Missed workout (\d)/.exec(title.textContent ?? "")![1]!);
      fireEvent.keyDown(document, { key: "ArrowRight" });
      if (i < 4) await screen.findByText(`${i + 2} of 5`);
    }
    expect(seen).toEqual(["6", "1", "2", "3", "4"]);
    // No "Also open" list: the pager is the only item navigation.
    expect(screen.queryByText(/Also open/)).toBeNull();
    expect(screen.getByText(/Rohan Mehta/)).toBeTruthy();
  });

  it("walks every open item, however many (D-WEB-48)", async () => {
    const rows = Array.from({ length: 13 }, (_, i) => openItem(i + 1));
    renderPanel(rows);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    expect(screen.getByText("1 of 13")).toBeTruthy();
  });

  it("preselects &exception= and steps with arrows and the ←/→ keys", async () => {
    renderPanel([openItem(1), openItem(2), openItem(3)], {
      exceptionId: itemId(2),
    });
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    expect(screen.getByText("2 of 3")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next item" }));
    expect(await findTitle(/Missed workout 3/)).toBeTruthy();
    expect(screen.getByText("3 of 3")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Next item" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    expect(screen.getByText("1 of 3")).toBeTruthy();
    // At the first item ← does nothing.
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(screen.getByText("1 of 3")).toBeTruthy();

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();

    // Focus never leaves the dialog while stepping.
    const dialog = screen.getByRole("dialog", { name: "Needs attention detail" });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it("opening another item from the page never carries the form or its note over", async () => {
    const items = [openItem(1), openItem(2)];
    api.listExceptions.mockResolvedValue({ items, nextCursor: null });
    api.getException.mockImplementation(async (id: string) => items.find((it) => it.id === id));
    const panel = (id: string) => (
      <MemoryRouter initialEntries={[`/?client=${REL_ID}`]}>
        <ExceptionDrawer exceptionId={id} relationshipId={REL_ID} onClose={() => undefined} />
      </MemoryRouter>
    );
    const { rerender } = render(panel(itemId(1)));
    await findTitle(/Missed workout 1/);
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "About the first" } });

    rerender(panel(itemId(2)));
    await findTitle(/Missed workout 2/);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");

    // What was typed for the first one is still there when it is opened again.
    rerender(panel(itemId(1)));
    await findTitle(/Missed workout 1/);
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("About the first");
    // Cancel is a decision: nothing is kept.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
  });

  it("ignores ←/→ while typing in the note", async () => {
    renderPanel([openItem(1), openItem(2)]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    const note = screen.getByRole("textbox");
    fireEvent.keyDown(note, { key: "ArrowRight" });
    expect(screen.getByText("1 of 2")).toBeTruthy();
  });

  it("Resolve shows the resolved state with Undo; the pager commits and moves", async () => {
    const onChanged = vi.fn();
    const menuCounts = vi.fn();
    const stopCounting = onNavBadgesRefresh(menuCounts);
    renderPanel([openItem(1), openItem(2), openItem(3)], { onChanged });
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    api.acknowledgeException.mockResolvedValue(openItem(1, { status: "acknowledged" }));
    api.resolveException.mockResolvedValue(openItem(1, { status: "resolved" }));

    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Talked to Rohan" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));

    expect(screen.getByTestId("exception-resolve-banner").textContent).toMatch(
      /^Resolved by you at .* · Talked to Rohan/,
    );
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    expect(screen.getByText("Resolved just now")).toBeTruthy();
    expect(screen.getByTestId("panel-more-open").textContent).toBe(
      "2 more open for Rohan",
    );
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(api.resolveException).not.toHaveBeenCalled();
    // No footer "Next item" button: the pager is the only way on.
    expect(screen.queryByRole("button", { name: /Next item ·/ })).toBeNull();
    const next = screen.getByRole("button", { name: "Next item" });
    expect(next.className).toContain("is-suggested");

    fireEvent.click(next);
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    // Moving on keeps the resolve: it commits now, not after the Undo window.
    await waitFor(() => expect(api.resolveException).toHaveBeenCalledTimes(1));
    expect(api.resolveException.mock.calls[0]![0]).toBe(itemId(1));
    expect(api.acknowledgeException.mock.calls[0]![0]).toBe(itemId(1));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    // The side menu's count is asked for again too.
    expect(menuCounts).toHaveBeenCalled();
    stopCounting();
  });

  it("Undo within 5 s keeps the item open and never POSTs", async () => {
    renderPanel([openItem(1), openItem(2)]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(screen.getByText("1 more open for Rohan")).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    vi.useRealTimers();
    expect(api.resolveException).not.toHaveBeenCalled();
    expect(api.acknowledgeException).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Resolve…" })).toBeTruthy();
    expect(screen.queryByTestId("exception-resolve-banner")).toBeNull();
  });

  it("resolving the last item keeps Undo, then shows the all-done summary", async () => {
    api.acknowledgeException.mockResolvedValue(openItem(1, { status: "acknowledged" }));
    api.resolveException.mockResolvedValue(openItem(1, { status: "resolved" }));
    renderPanel([openItem(1)]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    // During the Undo window the item stays on screen.
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    expect(screen.queryByTestId("panel-all-done")).toBeNull();
    expect(screen.queryByRole("button", { name: /Next item ·/ })).toBeNull();
    api.getException.mockResolvedValue(
      openItem(1, { status: "resolved", resolvedAt: "2026-10-22T12:30:00.000Z", closedReason: "trainer" }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await act(async () => {
      await Promise.resolve();
    });
    vi.useRealTimers();
    const summary = await screen.findByTestId("panel-all-done");
    expect(summary.textContent).toContain("All done for Rohan");
    expect(summary.textContent).toContain("1 resolved");
    // Client Overview / no queue: no Next client, just Close (and the X on top).
    expect(screen.queryByTestId("panel-next-client")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(2);
  });

  it("Escape closes, clears ?client= and keeps a pending resolve", async () => {
    const onClose = vi.fn();
    api.acknowledgeException.mockResolvedValue(openItem(1, { status: "acknowledged" }));
    api.resolveException.mockResolvedValue(openItem(1, { status: "resolved" }));
    renderPanel([openItem(1), openItem(2)], { onClose });
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    expect(lastSearch).toContain(`client=${REL_ID}`);
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(lastSearch).not.toContain("client="));
    await waitFor(() => expect(api.resolveException).toHaveBeenCalledTimes(1));
  });

  it("without ?client= it shows the single item and no list", async () => {
    api.getException.mockResolvedValue(activeDetail);
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect(await screen.findByRole("button", { name: "Noted, keep open" })).toBeTruthy();
    expect(api.listExceptions).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Next item" })).toBeNull();
    expect(screen.queryByText(/Also open/)).toBeNull();
  });

  it("does not list another client's items", async () => {
    renderPanel([openItem(1), openItem(2, { coachingRelationshipId: OTHER_REL })]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    // The API scopes the list by relationship; the panel asks for this one only.
    expect(api.listExceptions).toHaveBeenCalledTimes(1);
    expect(api.listExceptions).toHaveBeenCalledWith(REL_ID);
  });
});

// ---------------------------------------------------------------------------
// Z7-5 review fix round: focus on Resolve / Undo / commit, popstate in
// ?client=-only mode, and a failed commit after stepping away.
// ---------------------------------------------------------------------------

describe("Side panel v3 focus and recovery (Z7-5 fix round)", () => {
  beforeEach(() => {
    stubWorkspaceApis();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
    window.history.replaceState(null, "", "/");
  });

  it("Resolve focuses Undo; Undo focuses Resolve again", async () => {
    renderPanel([openItem(1), openItem(2)]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(document.activeElement).toBe(undo);

    fireEvent.click(undo);
    const resolveBtn = screen.getByRole("button", { name: "Resolve…" });
    expect(document.activeElement).toBe(resolveBtn);
    expect(screen.queryByTestId("exception-resolve-banner")).toBeNull();
    expect(api.resolveException).not.toHaveBeenCalled();
  });

  it("the 5 s timer commits and moves focus from Undo to the way on", async () => {
    api.acknowledgeException.mockResolvedValue(openItem(1, { status: "acknowledged" }));
    api.resolveException.mockResolvedValue(openItem(1, { status: "resolved" }));
    renderPanel([openItem(1), openItem(2)]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Undo" }));
    // The way on does not wait for the countdown.
    const next = screen.getByRole("button", { name: /^Next: Missed workout/ });

    // After the commit the server returns the item resolved.
    const committed = openItem(1, {
      status: "resolved",
      resolvedAt: "2026-10-22T12:30:00.000Z",
      closedReason: "trainer",
    });
    const second = openItem(2);
    api.getException.mockImplementation(async (id: string) =>
      id === committed.id ? committed : second,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(api.resolveException).toHaveBeenCalledTimes(1);
    expect(api.resolveException.mock.calls[0]![0]).toBe(itemId(1));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(document.activeElement).toBe(next);
    fireEvent.click(next);
    expect(screen.getByText("2 of 2")).toBeTruthy();
  });

  it("without a list the commit moves focus to Close", async () => {
    api.getException.mockResolvedValue(detail);
    api.resolveException.mockResolvedValue(resolvedDetail("trainer"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    expect(await screen.findByRole("textbox")).toBeTruthy();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Undo" }));
    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(api.resolveException).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("a failed commit after stepping away names that item, not the one on screen", async () => {
    api.acknowledgeException.mockResolvedValue(openItem(1, { status: "acknowledged" }));
    api.resolveException.mockRejectedValue(new Error("network down"));
    renderPanel([openItem(1), openItem(2), openItem(3)]);
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    fireEvent.click(screen.getByRole("button", { name: "Next item" }));
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    expect(
      await screen.findByText("Could not resolve item 1. It is still open."),
    ).toBeTruthy();
    // Item 1 is open again: no dash reads resolved.
    expect(screen.queryByText(/of 3 resolved/)).toBeNull();
    expect(document.querySelectorAll(".sp-dash.is-resolved")).toHaveLength(0);
  });

  it("Esc then Back in ?client=-only mode makes the shortcuts work again", async () => {
    const items = [openItem(1), openItem(2)];
    api.listExceptions.mockResolvedValue({ items, nextCursor: null });
    const byId = new Map(items.map((item) => [item.id, item]));
    api.getException.mockImplementation(async (id: string) => byId.get(id)!);
    const onClose = vi.fn();
    // The parent's close is a pending transition, so the panel stays mounted
    // for the same client (relationshipId prop) while the URL moves.
    render(
      <MemoryRouter initialEntries={[`/?client=${REL_ID}`]}>
        <ExceptionDrawer relationshipId={REL_ID} onClose={onClose} />
      </MemoryRouter>,
    );
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    // Closing: keys are inert.
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(screen.getByText("1 of 2")).toBeTruthy();

    // Back to a URL without this client: still inert.
    window.history.pushState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(screen.getByText("1 of 2")).toBeTruthy();

    // Back to ?client=<this client>: a fresh open, keys work again.
    window.history.pushState(null, "", `/?client=${REL_ID}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    expect(screen.getByText("2 of 2")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Z7-6: resolve form (frame 02), nudge limited (131), quiet hours (199).
// ---------------------------------------------------------------------------

describe("Side panel resolve form (Z7-6)", () => {
  beforeEach(() => {
    stubWorkspaceApis();
    api.getException.mockResolvedValue({
      ...detail,
      details: { localDate: "2026-10-13" },
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("Resolve… opens outcome chips and a private, optional note", async () => {
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    const resolveBtn = await screen.findByRole("button", { name: "Resolve…" });
    // The helper names the client from the workspace header.
    await screen.findByText("Rohan Mehta");
    fireEvent.click(resolveBtn);

    const chips = screen.getByRole("group", {
      name: "What was the outcome? · optional",
    });
    const labels = Array.from(chips.querySelectorAll("button")).map(
      (b) => b.textContent,
    );
    expect(labels).toEqual([
      "Talked to Rohan",
      "Plan adjusted",
      "No action needed",
    ]);
    const talked = screen.getByRole("button", { name: "Talked to Rohan" });
    // D-W14-43: optional, nothing preselected; the keyboard lands on the first.
    expect(talked.getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement).toBe(talked);
    expect(
      screen.getByRole("textbox", { name: "Note · optional · only you see this" }),
    ).toBeTruthy();
    // RP-03: Cancel / Resolve item, and the lock line under the outcome.
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resolve item" })).toBeTruthy();
    expect(
      screen.getByText(
        "Resolving locks this item, so Rohan can't log Tue 13 Oct late anymore.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Remind/ })).toBeNull();
  });

  it("Save sends the chosen outcome and note to the existing resolve endpoint", async () => {
    api.resolveException.mockResolvedValue(resolvedDetail("trainer"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    await screen.findByRole("button", { name: "Talked to Rohan" });
    fireEvent.click(screen.getByRole("button", { name: "Plan adjusted" }));
    expect(
      screen
        .getByRole("button", { name: "Plan adjusted" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "Talked to Rohan" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  Moved Lower body A to Sat  " },
    });

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(screen.getByTestId("exception-resolve-banner").textContent).toMatch(
      /^Resolved by you at .* · Plan adjusted/,
    );
    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(api.resolveException).toHaveBeenCalledTimes(1);
    expect(api.resolveException.mock.calls[0]![0]).toBe(EXC_ID);
    expect(api.resolveException.mock.calls[0]![1]).toEqual({
      note: "Moved Lower body A to Sat",
      outcome: "plan_adjusted",
    });
  });

  it("no outcome and an empty note resolve with note null and no outcome (both optional)", async () => {
    api.resolveException.mockResolvedValue(resolvedDetail("trainer"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(api.resolveException.mock.calls[0]![1]).toEqual({
      note: null,
      outcome: undefined,
    });
  });

  it("Cancel closes the form without resolving and returns focus to Resolve…", async () => {
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const resolveBtn = screen.getByRole("button", { name: "Resolve…" });
    expect(document.activeElement).toBe(resolveBtn);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(api.resolveException).not.toHaveBeenCalled();
    // Reopening starts clean.
    fireEvent.click(resolveBtn);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
  });

  it("a failed resolve shows the API message and keeps the outcome and note", async () => {
    api.resolveException.mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "EXCEPTION_STATE_CONFLICT",
        message: "This item changed. Reload and try again.",
        requestId: "req-2",
      }),
    );
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "No action needed" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Rest week" } });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    vi.useRealTimers();
    expect(
      await screen.findByText("This item changed. Reload and try again."),
    ).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      "Rest week",
    );
    expect(
      screen
        .getByRole("button", { name: "No action needed" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByTestId("exception-resolve-banner")).toBeNull();
  });

  it("pressing the chosen outcome again clears it", async () => {
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resolve…" }));
    const talked = await screen.findByRole("button", { name: "Talked to Rohan" });
    fireEvent.click(talked);
    expect(talked.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(talked);
    expect(talked.getAttribute("aria-pressed")).toBe("false");
    // Resolve item is never disabled for a missing outcome.
    expect(
      (screen.getByRole("button", { name: "Resolve item" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});

describe("Side panel nudge limited and quiet hours (Z7-6)", () => {
  beforeEach(() => {
    api.getException.mockResolvedValue(detail);
    api.getWorkoutAssignment.mockResolvedValue({
      workoutDayName: "Upper body A",
      windowEndsAt: "2026-10-22T12:00:00.000Z",
      workoutDay: { exercises: [] },
    });
    api.getClientWorkspace.mockResolvedValue({
      header: {
        traineeDisplayName: "Rohan Mehta",
        clientWhatsappE164: null,
        traineeTimezone: "Asia/Kolkata",
      },
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("limited: shows the wait from retryAfter and disables Nudge (frame 131)", async () => {
    api.getResponsiveness.mockRejectedValue(new Error("not needed"));
    api.nudgeActivity.mockRejectedValue(
      new ApiClientError({
        status: 429,
        code: "NUDGE_LIMIT",
        message: "You can remind again in 40 min",
        requestId: "req-1",
        details: { retryAfter: 2400 },
      }),
    );
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    const nudgeBtn = await screen.findByRole("button", { name: /^Remind/ });
    fireEvent.click(nudgeBtn);
    const notice = await screen.findByTestId("panel-nudge-limit");
    expect(notice.textContent).toBe(
      "Reminder limit reached. You can remind again in 40 min.",
    );
    // Disabled, not hidden, and says why.
    const after = screen.getByRole("button", { name: /^Remind/ }) as HTMLButtonElement;
    expect(after.disabled).toBe(true);
    expect(after.getAttribute("aria-describedby")).toBe("sp-nudge-why");
    expect(api.nudgeActivity).toHaveBeenCalledTimes(1);
  });

  it("quiet hours: says when a nudge arrives, in the client's time with a zone", async () => {
    // 17:10 UTC = 10:40 pm IST, inside 22:00–07:00.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-18T17:10:00.000Z"));
    api.getResponsiveness.mockResolvedValue({
      label: "reminders_working",
      counts: { sent: 0, opened: 0, loggedAfter: 0, loggedBefore: 0 },
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
    });
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    const notice = await screen.findByTestId("panel-quiet-hours");
    expect(notice.textContent).toBe(
      "It's 10:40 pm for Rohan and quiet hours are on. A reminder now arrives after 7:00 am (client's time, IST).",
    );
    // Nudge stays available: the server holds it until quiet hours end.
    const nudgeBtn = screen.getByRole("button", { name: /^Remind/ }) as HTMLButtonElement;
    expect(nudgeBtn.disabled).toBe(false);
  });

  it("outside quiet hours there is no quiet-hours notice", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-18T06:30:00.000Z")); // 12:00 pm IST
    api.getResponsiveness.mockResolvedValue({
      label: "reminders_working",
      counts: { sent: 0, opened: 0, loggedAfter: 0, loggedBefore: 0 },
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
    });
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    await screen.findByRole("button", { name: /^Remind/ });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId("panel-quiet-hours")).toBeNull();
  });

  it("a nudge deferred for quiet hours says when it arrives", async () => {
    api.getResponsiveness.mockRejectedValue(new Error("not needed"));
    api.nudgeActivity.mockResolvedValue({
      notification: {},
      deduped: false,
      deferredForQuietHours: true,
      quietHoursEnd: "07:00",
    });
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    const nudgeBtn = await screen.findByRole("button", { name: /^Remind/ });
    // The client's timezone comes with the workspace header.
    await screen.findByText("Rohan Mehta");
    fireEvent.click(nudgeBtn);
    expect(
      await screen.findByText(
        "Reminder sent. It arrives after 7:00 am (client's time, IST).",
      ),
    ).toBeTruthy();
  });
});

describe("Side panel read-only, gone and ended (Z7-7)", () => {
  const WRITE_NAMES = [
    "Noted, keep open",
    "Resolve…",
    "Nudge",
    "More actions",
    "Resolve several…",
  ];
  /** A note is about the client, not the item: only an ended client has none (D-WEB-41). */
  function expectNoNote() {
    expect(screen.queryByRole("button", { name: "Add note" })).toBeNull();
  }
  function expectNoWriteActions() {
    for (const name of WRITE_NAMES) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("button", { name: /Resolve item/ })).toBeNull();
  }
  function stubWorkspace(endedAt: string | null) {
    api.getClientWorkspace.mockResolvedValue({
      header: {
        traineeDisplayName: "Kavya Nair",
        clientWhatsappE164: null,
        endedAt,
      },
    });
  }
  beforeEach(() => {
    api.getWorkoutAssignment.mockResolvedValue({
      workoutDayName: "Upper body A",
      windowEndsAt: "2026-10-22T12:00:00.000Z",
      workoutDay: { exercises: [] },
    });
    api.getResponsiveness.mockRejectedValue(new Error("not needed"));
    stubWorkspace(null);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("a resolved item opens read-only with the note, who and when (frame 132)", async () => {
    api.getException.mockResolvedValue({
      ...resolvedDetail("trainer"),
      actions: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          exceptionId: EXC_ID,
          trainerUserId: "88888888-8888-4888-8888-888888888888",
          action: "resolve",
          note: "Family dinner out.",
          createdAt: RESOLVED_AT,
        },
      ],
    });
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect((await screen.findByTestId("panel-readonly-line")).textContent).toMatch(
      /Read-only · a resolved item can't be changed/,
    );
    expect(screen.getByTestId("exception-resolve-banner").textContent).toMatch(
      /^Resolved by you on /,
    );
    expect(screen.getByTestId("panel-resolved-note").textContent).toMatch(
      /Your note · private.*Family dinner out\./,
    );
    expectNoWriteActions();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("a deleted item shows the gone state; the pager leads back (frame 133)", async () => {
    const rows = [openItem(1), openItem(2)];
    api.listExceptions.mockResolvedValue({ items: rows, nextCursor: null });
    api.getException.mockImplementation(async (id: string) => {
      if (id === itemId(2)) {
        throw new ApiClientError({
          status: 404,
          code: "EXCEPTION_NOT_FOUND",
          message: "Exception not found.",
        requestId: "req-1",
        });
      }
      return rows[0];
    });
    render(
      <MemoryRouter initialEntries={[`/?client=${REL_ID}&exception=${itemId(2)}`]}>
        <ExceptionDrawer exceptionId={itemId(2)} onClose={() => undefined} />
      </MemoryRouter>,
    );
    const gone = await screen.findByTestId("panel-item-gone");
    expect(gone.textContent).toMatch(/This item no longer exists/);
    expectNoWriteActions();
    // No "Back to item" link: the pager is the only item navigation.
    expect(screen.queryByRole("button", { name: /Back to item/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Previous item" }));
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
  });

  it("a load failure that is not a 404 does not claim the item is gone", async () => {
    api.getException.mockRejectedValue(new Error("boom"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not load this item.",
    );
    expect(screen.queryByTestId("panel-item-gone")).toBeNull();
  });

  it("an ended client's open item shows no write actions, and n does not nudge", async () => {
    stubWorkspace("2026-10-03T12:00:00.000Z");
    api.getException.mockResolvedValue(activeDetail);
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect((await screen.findByTestId("panel-readonly-line")).textContent).toMatch(
      /coaching has ended/,
    );
    expectNoWriteActions();
    expectNoNote();
    fireEvent.keyDown(document, { key: "n" });
    expect(api.nudgeActivity).not.toHaveBeenCalled();
    // Viewing still works.
    expect(screen.getByText("Timeline")).toBeTruthy();
  });

  it("an item closed when coaching ended is read-only with the system label", async () => {
    api.getException.mockResolvedValue(resolvedDetail("coaching_ended"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect(await screen.findByText(/Closed when coaching ended ·/)).toBeTruthy();
    expectNoWriteActions();
  });

  it("a write that returns RELATIONSHIP_ENDED turns the panel read-only", async () => {
    api.getException.mockResolvedValue(activeDetail);
    api.acknowledgeException.mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "RELATIONSHIP_ENDED",
        message: "Coaching relationship has ended.",
      requestId: "req-1",
      }),
    );
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Noted, keep open" }));
    expect(await screen.findByTestId("panel-readonly-line")).toBeTruthy();
    expectNoWriteActions();
    expectNoNote();
  });

  it("INVALID_TRANSITION on a resolved-elsewhere item reloads it read-only", async () => {
    api.getException
      .mockResolvedValueOnce(activeDetail)
      .mockResolvedValue(resolvedDetail("trainer"));
    api.acknowledgeException.mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "INVALID_TRANSITION",
        message: "Invalid transition.",
      requestId: "req-1",
      }),
    );
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Noted, keep open" }));
    expect(await screen.findByTestId("panel-resolved-elsewhere")).toBeTruthy();
    expectNoWriteActions();
  });

  it("the resolved-elsewhere notice does not follow the panel to the next item", async () => {
    const rows = [openItem(1), openItem(2)];
    const resolvedTwo = {
      ...openItem(2),
      status: "resolved" as const,
      resolvedAt: RESOLVED_AT,
      closedReason: "trainer" as const,
    };
    let firstCalls = 0;
    api.listExceptions.mockResolvedValue({ items: rows, nextCursor: null });
    api.getException.mockImplementation(async (id: string) => {
      if (id === itemId(2)) return resolvedTwo;
      firstCalls += 1;
      return firstCalls === 1
        ? rows[0]
        : { ...rows[0], status: "resolved", resolvedAt: RESOLVED_AT, closedReason: "trainer" };
    });
    api.acknowledgeException.mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "INVALID_TRANSITION",
        message: "Invalid transition.",
        requestId: "req-1",
      }),
    );
    render(
      <MemoryRouter initialEntries={[`/?client=${REL_ID}`]}>
        <ExceptionDrawer onClose={() => undefined} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Noted, keep open" }));
    expect(await screen.findByTestId("panel-resolved-elsewhere")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /Next item/ }).at(-1)!);
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    expect(screen.queryByTestId("panel-resolved-elsewhere")).toBeNull();
  });

  it("a resolved item shows no age line; a gone item keeps its place and the way on", async () => {
    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    await screen.findByTestId("panel-readonly-line");
    expect(screen.queryByText(/^Resolved (Mon|Tue|Wed|Thu|Fri|Sat|Sun)/)).toBeNull();
    cleanup();

    const rows = [openItem(1, { severity: "critical" }), openItem(2)];
    api.listExceptions.mockResolvedValue({ items: rows, nextCursor: null });
    api.getException.mockRejectedValue(
      new ApiClientError({
        status: 404,
        code: "EXCEPTION_NOT_FOUND",
        message: "Exception not found.",
        requestId: "req-1",
      }),
    );
    render(
      <MemoryRouter initialEntries={[`/?client=${REL_ID}`]}>
        <ExceptionDrawer exceptionId={itemId(1)} onClose={() => undefined} />
      </MemoryRouter>,
    );
    await screen.findByTestId("panel-item-gone");
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next item" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});

describe("Side panel bulk select, confirm, partial and Undo (Z7-8)", () => {
  const BULK_ID = "99999999-9999-4999-8999-999999999990";

  /** Five compatible items and one meal change (individual only). */
  function bulkRows(): ExceptionDetail[] {
    return [
      openItem(1),
      openItem(2),
      openItem(3, {
        type: "overdue_meal",
        summary: "Overdue meal",
        sourceEntityType: "meal_assignment",
        details: { localDate: "2026-10-21", mealName: "Dinner" },
      }),
      openItem(4),
      openItem(5),
      openItem(6, {
        type: "meal_deviation",
        summary: "Meal change",
        severity: "critical",
        sourceEntityType: "meal_assignment",
        details: { localDate: "2026-10-20" },
      }),
    ];
  }

  function resolvedBody(ids: string[], skipped: Record<string, "already_resolved" | "not_found"> = {}) {
    const items = ids.map((id) =>
      skipped[id]
        ? { id, status: "skipped" as const, reason: skipped[id]! }
        : { id, status: "resolved" as const },
    );
    const resolvedCount = items.filter((i) => i.status === "resolved").length;
    return {
      bulkId: resolvedCount > 0 ? BULK_ID : null,
      relationshipId: REL_ID,
      resolvedCount,
      skippedCount: items.length - resolvedCount,
      items,
      resolvedAt: resolvedCount > 0 ? "2026-10-22T12:00:00.000Z" : null,
      undoExpiresAt: resolvedCount > 0 ? "2026-10-22T12:00:05.000Z" : null,
    };
  }

  async function openBulk(rows: ExceptionDetail[] = bulkRows()) {
    // Item 6 is Critical, so it comes first (D-W13-21); open item 1.
    renderPanel(rows, { exceptionId: itemId(1) });
    await findTitle(/Missed workout 1/);
    fireEvent.click(await screen.findByRole("button", { name: "Resolve several…" }));
    return screen.findByTestId("bulk-select-list");
  }

  beforeEach(() => {
    stubWorkspaceApis();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("checkboxes only on compatible items; select all selects compatible only", async () => {
    const list = await openBulk();
    const boxes = list.querySelectorAll('input[type="checkbox"]');
    // Five compatible rows have boxes; the meal change has none.
    expect(boxes).toHaveLength(5);
    const mealChange = Array.from(list.querySelectorAll("li")).find((li) =>
      /Meal change/.test(li.textContent ?? ""),
    )!;
    expect(mealChange.querySelector("input")).toBeNull();
    expect(mealChange.textContent).toMatch(/resolve on its own/);
    // The row says it; the header no longer repeats it (FLOW 6.8).
    expect(screen.queryByText("Meal change · resolved on its own")).toBeNull();
    // DS2: compatible rows first, the individual-only row last.
    const rowsText = Array.from(list.querySelectorAll("li")).map((li) => li.textContent ?? "");
    expect(rowsText.at(-1)).toMatch(/Meal change/);
    expect(rowsText.slice(0, -1).every((t) => !/Meal change/.test(t))).toBe(true);
    // The item on screen starts selected.
    expect(screen.getByTestId("bulk-count").textContent).toBe("1 of 5 selected");
    // No arrows, no item nav while selecting.
    expect(screen.queryByRole("button", { name: "Next item" })).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Select all" }),
    );
    expect(screen.getByTestId("bulk-count").textContent).toBe("5 of 5 selected");
    expect(screen.getByRole("button", { name: "Resolve 5 items…" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("bulk-count").textContent).toBe("0 of 5 selected");
    expect(
      (screen.getByRole("button", { name: "Resolve 0 items…" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    // Back leaves bulk mode to the item view.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    expect(screen.queryByTestId("bulk-select-list")).toBeNull();
  });

  it("three or fewer resolve inline, one call with one outcome and note", async () => {
    api.bulkResolveExceptions.mockResolvedValue(
      resolvedBody([itemId(1), itemId(2)]),
    );
    const onChanged = vi.fn();
    renderPanel(bulkRows(), { onChanged, exceptionId: itemId(1) });
    await findTitle(/Missed workout 1/);
    fireEvent.click(await screen.findByRole("button", { name: "Resolve several…" }));
    await screen.findByTestId("bulk-select-list");
    // Row 1 (on screen) is preselected; add row 2.
    fireEvent.click(screen.getAllByRole("checkbox")[2]!);
    expect(screen.getByTestId("bulk-count").textContent).toBe("2 of 5 selected");
    fireEvent.click(screen.getByRole("button", { name: /^Resolve 2 items…$/ }));
    expect(screen.queryByTestId("bulk-confirm")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plan adjusted" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  Busy week  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items" }));
    await screen.findByTestId("bulk-result-list");
    expect(api.bulkResolveExceptions).toHaveBeenCalledTimes(1);
    const [body, key] = api.bulkResolveExceptions.mock.calls[0]!;
    expect(body).toEqual({
      relationshipId: REL_ID,
      exceptionIds: expect.arrayContaining([itemId(1)]),
      outcome: "plan_adjusted",
      note: "Busy week",
    });
    expect(body.exceptionIds).toHaveLength(2);
    expect(typeof key).toBe("string");
    expect(api.resolveException).not.toHaveBeenCalled();
    expect(screen.getByTestId("bulk-undo-toast").textContent).toMatch(
      /2 items resolved · Plan adjusted/,
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it("more than three opens the confirm dialog; Escape closes only the dialog", async () => {
    api.bulkResolveExceptions.mockResolvedValue(
      resolvedBody([itemId(1), itemId(2), itemId(3), itemId(4), itemId(5)]),
    );
    const onClose = vi.fn();
    renderPanel(bulkRows(), { onClose, exceptionId: itemId(1) });
    await findTitle(/Missed workout 1/);
    fireEvent.click(await screen.findByRole("button", { name: "Resolve several…" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Select all" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Resolve 5 items…" }));
    const dialog = await screen.findByRole("dialog", { name: "Resolve 5 items for Rohan?" });
    expect(dialog.textContent).toMatch(/The same outcome and note go on every item/);
    expect(dialog.textContent).toMatch(/You can undo for 5 seconds after/);
    // Focus moves into the dialog on the chosen outcome.
    expect(document.activeElement?.textContent).toBe("Talked to Rohan");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Resolve 5 items/ })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Resolve 5 items…" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Resolve 5 items…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resolve 5 items" }));
    await screen.findByTestId("bulk-result-list");
    expect(api.bulkResolveExceptions).toHaveBeenCalledTimes(1);
    expect(api.bulkResolveExceptions.mock.calls[0]![0].outcome).toBe("talked");
    expect(api.bulkResolveExceptions.mock.calls[0]![0].note).toBeNull();
  });

  it("partial failure shows a per-item result line and chips", async () => {
    const ids = [itemId(1), itemId(2), itemId(3), itemId(4), itemId(5)];
    api.bulkResolveExceptions.mockResolvedValue(
      resolvedBody(ids, { [itemId(3)]: "already_resolved" }),
    );
    await openBulk();
    fireEvent.click(
      screen.getByRole("button", { name: "Select all" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Resolve 5 items…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resolve 5 items" }));
    const summary = await screen.findByTestId("bulk-summary");
    expect(summary.textContent).toMatch(
      /^4 resolved, 1 already resolved elsewhere\. Overdue meal · Wed 21 Oct was left as it was\.$/,
    );
    const result = screen.getByTestId("bulk-result-list");
    expect(result.textContent).toMatch(/Already resolved/);
    expect(result.textContent?.match(/Resolved/g)?.length).toBeGreaterThanOrEqual(4);
    expect(screen.getByTestId("bulk-undo-toast").textContent).toMatch(/4 items resolved/);
  });

  it("Undo within 5 s restores all; after 5 s the button is gone", async () => {
    const ids = [itemId(1), itemId(2), itemId(3), itemId(4), itemId(5)];
    api.bulkResolveExceptions.mockResolvedValue(resolvedBody(ids));
    api.undoBulkResolveExceptions.mockResolvedValue({
      bulkId: BULK_ID,
      relationshipId: REL_ID,
      restoredCount: 5,
      items: ids.map((id) => ({ id, status: "active" })),
    });
    await openBulk();
    fireEvent.click(
      screen.getByRole("button", { name: "Select all" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Resolve 5 items…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resolve 5 items" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(document.activeElement).toBe(undo);
    fireEvent.click(undo);
    await screen.findByTestId("bulk-select-list");
    expect(api.undoBulkResolveExceptions).toHaveBeenCalledWith(
      BULK_ID,
      expect.any(String),
    );
    expect(screen.getByTestId("bulk-count").textContent).toBe("5 of 5 selected");

    // Second round: let the window pass.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: "Resolve 5 items…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resolve 5 items" }));
    await screen.findByRole("button", { name: "Undo" });
    // Let React run the passive effect that starts the 5 s window.
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(api.undoBulkResolveExceptions).toHaveBeenCalledTimes(1);
    // The footer names what is still open and leads there.
    expect(screen.getByRole("button", { name: /^Next: Meal change/ })).toBeTruthy();
  });

  it("a retry after a network failure reuses the idempotency key; a new note gets a new one", async () => {
    api.bulkResolveExceptions
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(resolvedBody([itemId(1), itemId(2)]));
    await openBulk();
    fireEvent.click(screen.getAllByRole("checkbox")[2]!);
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not resolve these items.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items" }));
    await waitFor(() => expect(api.bulkResolveExceptions).toHaveBeenCalledTimes(2));
    await screen.findByRole("alert");
    const firstKey = api.bulkResolveExceptions.mock.calls[0]![1];
    expect(api.bulkResolveExceptions.mock.calls[1]![1]).toBe(firstKey);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items" }));
    await screen.findByTestId("bulk-result-list");
    expect(api.bulkResolveExceptions.mock.calls[2]![1]).not.toBe(firstKey);
  });

  it("undo too late keeps the items resolved and says so", async () => {
    api.bulkResolveExceptions.mockResolvedValue(resolvedBody([itemId(1), itemId(2)]));
    api.undoBulkResolveExceptions.mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "undo_expired",
        message: "Undo window has passed.",
        requestId: "req-1",
      }),
    );
    await openBulk();
    fireEvent.click(screen.getAllByRole("checkbox")[2]!);
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Too late to undo. These items stay resolved.",
    );
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("a failed list refresh after Undo says so instead of failing silently", async () => {
    const ids = [itemId(1), itemId(2)];
    api.bulkResolveExceptions.mockResolvedValue(resolvedBody(ids));
    api.undoBulkResolveExceptions.mockResolvedValue({
      bulkId: BULK_ID,
      relationshipId: REL_ID,
      restoredCount: 2,
      items: ids.map((id) => ({ id, status: "active" })),
    });
    await openBulk();
    fireEvent.click(screen.getAllByRole("checkbox")[2]!);
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items…" }));
    api.listExceptions.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(screen.getByRole("button", { name: "Resolve 2 items" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await screen.findByTestId("bulk-select-list");
    expect((await screen.findByTestId("bulk-list-refresh-failed")).textContent).toBe(
      "Couldn't refresh the list.",
    );
  });

  it("the individual-only hint is count-safe", async () => {
    const { individualOnlyHint } = await import("./side-panel/bulkModel");
    const change = (n: number) =>
      openItem(n, { type: "meal_deviation", sourceEntityType: "meal_assignment" });
    expect(individualOnlyHint([openItem(1)])).toBeNull();
    expect(individualOnlyHint([change(1)])).toBe("Meal change · resolved on its own");
    expect(individualOnlyHint([change(1), change(2)])).toBe(
      "Meal change · 2 resolved on their own",
    );
  });

  it("an ended client gets no bulk action", async () => {
    api.getClientWorkspace.mockResolvedValue({
      header: {
        traineeDisplayName: "Rohan Mehta",
        clientWhatsappE164: null,
        endedAt: "2026-10-03T12:00:00.000Z",
      },
    });
    renderPanel(bulkRows());
    await screen.findByTestId("panel-readonly-line");
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(screen.queryByText("Resolve several…")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("with fewer than two compatible items there is no bulk action", async () => {
    renderPanel([
      openItem(1),
      openItem(2, { type: "meal_deviation", sourceEntityType: "meal_assignment" }),
    ]);
    await findTitle(/Missed workout 1/);
    await screen.findByRole("button", { name: "Add note" });
    expect(screen.queryByRole("button", { name: "Resolve several…" })).toBeNull();
  });
});

describe("ExceptionDrawer Nudge helper and Reminders details (Z9-14)", () => {
  const working = {
    label: "reminders_working",
    counts: { sent: 3, opened: 2, loggedAfter: 1, loggedBefore: 0 },
    quietHoursStart: null,
    quietHoursEnd: null,
  };
  beforeEach(() => {
    api.getException.mockResolvedValue(detail);
    stubWorkspaceApis();
    api.getResponsiveness.mockResolvedValue(working);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("Remind {first} has no helper caption (D-W13-21)", async () => {
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    const nudge = await screen.findByRole("button", { name: "Remind Rohan" });
    expect(screen.queryByText(/push notification/)).toBeNull();
    expect(nudge.getAttribute("aria-describedby")).toBeNull();
  });

  it("shows a quiet shape, never a stand-in name, until the client is known", async () => {
    api.getException.mockReturnValue(new Promise(() => undefined));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    const panel = await screen.findByRole("dialog");
    expect(panel.querySelector(".sp-head-wait")).toBeTruthy();
    expect(panel.textContent).not.toContain("Client");
    expect(within(panel).getByRole("status").textContent).toMatch(/^Loading/);
  });

  it("without a known client Remind reads just Remind", async () => {
    api.getClientWorkspace.mockRejectedValue(new Error("no workspace"));
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    expect(await screen.findByRole("button", { name: "Remind" })).toBeTruthy();
  });

  it("Details opens the Reminders drawer; Escape closes it, keeps the panel and returns focus", async () => {
    const onClose = vi.fn();
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={onClose} />));
    const details = await screen.findByRole("button", { name: "Details" });
    details.focus();
    fireEvent.click(details);
    await screen.findByTestId("screen-TW-31");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("screen-TW-31")).toBeNull());
    // The panel itself did not close.
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("screen-TW-05")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(details));
  });

  it("an ended client's panel has no Details link", async () => {
    api.getClientWorkspace.mockResolvedValue({
      header: {
        traineeDisplayName: "Rohan Mehta",
        clientWhatsappE164: null,
        endedAt: "2026-10-03T12:00:00.000Z",
      },
    });
    render(
      inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />),
    );
    await screen.findByTestId("panel-readonly-line");
    expect(screen.queryByRole("button", { name: "Details" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// W13-13 (D-W13-21): the app's Z14-23 review layout on web.
// ---------------------------------------------------------------------------

describe("Review panel actions per state (W13-13)", () => {
  function stubHeader(header: Record<string, unknown> = {}) {
    api.getClientWorkspace.mockResolvedValue({
      header: {
        traineeDisplayName: "Rohan Mehta",
        clientWhatsappE164: "+919812345678",
        ...header,
      },
    });
  }
  beforeEach(() => {
    stubWorkspaceApis();
    stubHeader();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  function expectNoMenuOrCaption() {
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(screen.queryByText(/push notification/)).toBeNull();
    expect(screen.queryByText(/Noted keeps it open/)).toBeNull();
    expect(screen.queryByText(/leaves Home when/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Open client" })).toBeNull();
    expect(screen.queryByText("Adjust plan")).toBeNull();
    expect(screen.queryByText("Client settings")).toBeNull();
  }

  it("open: Remind {first}, Noted, keep open, Resolve… and two text actions", async () => {
    api.getException.mockResolvedValue(activeDetail);
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    expect(await screen.findByRole("button", { name: "Remind Rohan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Noted, keep open" })).toBeTruthy();
    const resolveBtn = screen.getByRole("button", { name: "Resolve…" });
    expect(resolveBtn.className).toContain("button-primary");
    expect(screen.getByRole("button", { name: "Add note" })).toBeTruthy();
    const wa = screen.getByRole("link", { name: "WhatsApp Rohan" });
    // wa.me with the number and no template: the trainer writes and sends.
    expect(wa.getAttribute("href")).toBe("https://wa.me/919812345678");
    expect(wa.getAttribute("target")).toBe("_blank");
    expect(screen.queryByTestId("panel-noted-state")).toBeNull();
    expectNoMenuOrCaption();
  });

  it("no WhatsApp action without a number", async () => {
    stubHeader({ clientWhatsappE164: null });
    api.getException.mockResolvedValue(activeDetail);
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    await screen.findByRole("button", { name: "Remind Rohan" });
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });

  it("non-remindable types (skipped, logged later) have no Remind", async () => {
    for (const type of ["skipped_meal", "skipped_workout", "meal_logged_later"] as const) {
      api.getException.mockResolvedValue({ ...activeDetail, type });
      render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
      await screen.findByRole("button", { name: "Noted, keep open" });
      await screen.findByText("Rohan Mehta");
      expect(screen.queryByRole("button", { name: /^Remind/ })).toBeNull();
      expect(screen.getByRole("button", { name: "Resolve…" })).toBeTruthy();
      cleanup();
    }
  });

  it("a remindable type keeps Remind (control for the predicate)", async () => {
    api.getException.mockResolvedValue({ ...activeDetail, type: "overdue_meal" });
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    expect(await screen.findByRole("button", { name: "Remind Rohan" })).toBeTruthy();
  });

  it("noted: state line with Undo; Remind and Resolve… stay, Noted goes", async () => {
    api.getException.mockResolvedValue(detail); // acknowledged
    api.undoExceptionAcknowledge.mockResolvedValue({ ...activeDetail });
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    const state = await screen.findByTestId("panel-noted-state");
    expect(state.textContent).toMatch(/^Noted by you (at|on) .* · still open/);
    expect(await screen.findByRole("button", { name: /^Remind/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resolve…" }).className).toContain(
      "button-primary",
    );
    expect(screen.queryByRole("button", { name: "Noted, keep open" })).toBeNull();
    expectNoMenuOrCaption();

    api.getException.mockResolvedValue(activeDetail);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.undoExceptionAcknowledge).toHaveBeenCalledTimes(1));
    expect(api.undoExceptionAcknowledge.mock.calls[0]![0]).toBe(EXC_ID);
    expect(typeof api.undoExceptionAcknowledge.mock.calls[0]![1]).toBe("string");
    const noted = await screen.findByRole("button", { name: "Noted, keep open" });
    expect(screen.queryByTestId("panel-noted-state")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(noted));
  });

  it("Noted, keep open shows the state line (RP-02)", async () => {
    api.getException.mockResolvedValue(activeDetail);
    api.acknowledgeException.mockResolvedValue({ ...detail });
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    const noted = await screen.findByRole("button", { name: "Noted, keep open" });
    api.getException.mockResolvedValue(detail);
    fireEvent.click(noted);
    expect(await screen.findByTestId("panel-noted-state")).toBeTruthy();
    expect(api.acknowledgeException).toHaveBeenCalledTimes(1);
  });

  it("resolved: read-only outcome line, no actions", async () => {
    api.getException.mockResolvedValue(resolvedDetail("trainer"));
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    const banner = await screen.findByTestId("exception-resolve-banner");
    expect(banner.textContent).toMatch(/^Resolved by you (at|on) /);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    for (const name of [/^Remind/, /^Noted/, /^Resolve…/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expectNoMenuOrCaption();
  });

  it("ended: read-only, no actions", async () => {
    stubHeader({ endedAt: "2026-10-03T12:00:00.000Z" });
    api.getException.mockResolvedValue(activeDetail);
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    await screen.findByText(/Coaching with Rohan has ended/);
    expect(screen.getByTestId("panel-readonly-line")).toBeTruthy();
    for (const name of [/^Remind/, /^Noted/, /^Resolve…/, /^Add note/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });

  it("the avatar and name are a focusable link to the client page", async () => {
    api.getException.mockResolvedValue(activeDetail);
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={() => undefined} />));
    await screen.findByRole("button", { name: "Remind Rohan" });
    const link = screen.getByTestId("panel-client-link");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe(`/clients/${REL_ID}`);
    expect(link.textContent).toContain("Rohan Mehta");
    act(() => link.focus());
    expect(document.activeElement).toBe(link);
  });

  it("Add note opens the composer in place; saving returns with a notice; Esc backs out first", async () => {
    api.getException.mockResolvedValue(activeDetail);
    const onClose = vi.fn();
    render(inRouter(<ExceptionDrawer exceptionId={EXC_ID} onClose={onClose} />));
    fireEvent.click(await screen.findByRole("button", { name: "Add note" }));
    const stub = await screen.findByTestId("note-composer-stub");
    expect(stub.getAttribute("data-rid")).toBe(REL_ID);
    expect(screen.getByText("Add note for Rohan")).toBeTruthy();
    // Esc leaves the composer, not the panel.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByTestId("note-composer-stub")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Add note" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save stub note" }));
    expect((await screen.findByTestId("panel-note-saved")).textContent).toBe(
      "Saved privately",
    );
    expect(screen.getByRole("button", { name: "Resolve…" })).toBeTruthy();
  });
});

describe("Review pager order and all-done summary (W13-13)", () => {
  beforeEach(() => {
    stubWorkspaceApis();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("› and → walk the review order; \"n of m\" is the item's position", async () => {
    renderPanel(REVIEW_ORDER_ROWS);
    const total = REVIEW_ORDER_IDS.length;
    for (let k = 0; k < total; k += 1) {
      await screen.findByText(`${k + 1} of ${total}`);
      const expected = REVIEW_ORDER_ROWS.find((r) => r.id === REVIEW_ORDER_IDS[k])!;
      const title = await screen.findByRole("heading", {
        level: 3,
        name: new RegExp(`^${expected.summary}`),
      });
      expect(title).toBeTruthy();
      if (k === total - 1) break;
      if (k % 2 === 0) fireEvent.click(screen.getByRole("button", { name: "Next item" }));
      else fireEvent.keyDown(document, { key: "ArrowRight" });
    }
    // ‹ and ← step back the same way.
    fireEvent.click(screen.getByRole("button", { name: "Previous item" }));
    await screen.findByText(`${total - 1} of ${total}`);
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    await screen.findByText(`${total - 2} of ${total}`);
  });

  it("opening an item shows its card position", async () => {
    const k = 3;
    renderPanel(REVIEW_ORDER_ROWS, { exceptionId: REVIEW_ORDER_IDS[k] });
    expect(await screen.findByText(`${k + 1} of ${REVIEW_ORDER_IDS.length}`)).toBeTruthy();
  });

  function renderList(
    items: ExceptionDetail[],
    props: {
      nextClient?: { name: string; onOpen: () => void } | null;
      onClose?: () => void;
    } = {},
  ) {
    api.listExceptions.mockResolvedValue({ items, nextCursor: null });
    const byId = new Map(items.map((item) => [item.id, item]));
    api.getException.mockImplementation(async (id: string) => byId.get(id)!);
    return render(
      <MemoryRouter initialEntries={[`/?client=${REL_ID}`]}>
        <ExceptionDrawer
          onClose={props.onClose ?? (() => undefined)}
          nextClient={props.nextClient ?? null}
        />
      </MemoryRouter>,
    );
  }

  async function noteThenResolveLast() {
    // Item 1: Noted, keep open; item 2: Resolve, then the Undo window ends.
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    api.acknowledgeException.mockResolvedValueOnce(
      openItem(1, { status: "acknowledged", acknowledgedAt: "2026-10-22T12:10:00.000Z" }),
    );
    api.getException.mockImplementation(async (id: string) =>
      id === itemId(1)
        ? openItem(1, { status: "acknowledged", acknowledgedAt: "2026-10-22T12:10:00.000Z" })
        : openItem(2),
    );
    fireEvent.click(screen.getByRole("button", { name: "Noted, keep open" }));
    await screen.findByTestId("panel-noted-state");
    expect(screen.getByTestId("panel-more-open").textContent).toBe("1 more open for Rohan");
    expect(screen.queryByTestId("panel-all-done")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next item" }));
    expect(await findTitle(/Missed workout 2/)).toBeTruthy();
    api.acknowledgeException.mockResolvedValue(openItem(2, { status: "acknowledged" }));
    api.resolveException.mockResolvedValue(openItem(2, { status: "resolved" }));
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(screen.queryByTestId("panel-all-done")).toBeNull();
    api.getException.mockResolvedValue(
      openItem(2, { status: "resolved", resolvedAt: "2026-10-22T12:30:00.000Z", closedReason: "trainer" }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await act(async () => {
      await Promise.resolve();
    });
    vi.useRealTimers();
    return screen.findByTestId("panel-all-done");
  }

  it("all done: '1 resolved · 1 noted, still open', Next client when one is queued", async () => {
    const onOpen = vi.fn();
    renderList([openItem(1), openItem(2)], {
      nextClient: { name: "Neha Reddy", onOpen },
    });
    const summary = await noteThenResolveLast();
    expect(summary.textContent).toContain("All done for Rohan");
    expect(summary.textContent).toContain("1 resolved · 1 noted, still open");
    const next = screen.getByRole("button", { name: "Next client: Neha Reddy" });
    await waitFor(() => expect(document.activeElement).toBe(next));
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(2);
    fireEvent.click(next);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("all done without a queued client: no Next client; Close closes", async () => {
    const onClose = vi.fn();
    renderList([openItem(1), openItem(2)], { onClose });
    await noteThenResolveLast();
    expect(screen.queryByText(/Next client/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[1]!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Next client shows beside Undo once the last item is resolved, and keeps the resolve", async () => {
    const onOpen = vi.fn();
    api.acknowledgeException.mockResolvedValue(openItem(1, { status: "acknowledged" }));
    api.resolveException.mockResolvedValue(openItem(1, { status: "resolved" }));
    renderList([openItem(1)], { nextClient: { name: "Neha Reddy", onOpen } });
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resolve…" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve item" }));
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next client: Neha Reddy" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.resolveException).toHaveBeenCalledTimes(1));
  });

  it("Next client does not show while an item still waits", async () => {
    renderList([openItem(1), openItem(2)], {
      nextClient: { name: "Neha Reddy", onOpen: vi.fn() },
    });
    expect(await findTitle(/Missed workout 1/)).toBeTruthy();
    expect(screen.queryByText(/Next client/)).toBeNull();
  });

  it("Resolve several… rows name the meal and the day (read from the source when missing)", async () => {
    const meals = [1, 2, 3].map((n) =>
      openItem(n, {
        type: "overdue_meal",
        summary: "Overdue meal",
        sourceEntityType: "meal_assignment",
        sourceEntityId: `aaaaaaa${n}-0000-4000-8000-000000000000`,
        details: null,
      }),
    );
    const byAssignment: Record<string, { mealName: string; localDate: string }> = {
      "aaaaaaa1-0000-4000-8000-000000000000": { mealName: "Dinner", localDate: "2026-11-24" },
      "aaaaaaa2-0000-4000-8000-000000000000": { mealName: "Lunch", localDate: "2026-11-24" },
      "aaaaaaa3-0000-4000-8000-000000000000": { mealName: "Dinner", localDate: "2026-11-23" },
    };
    api.getMealAssignment.mockImplementation(async (id: string) => ({
      ...byAssignment[id]!,
      windowEndsAt: null,
    }));
    renderPanel(meals);
    fireEvent.click(await screen.findByRole("button", { name: "Resolve several…" }));
    const list = await screen.findByTestId("bulk-select-list");
    await waitFor(() => {
      const titles = Array.from(list.querySelectorAll(".sp-bulk-title")).map(
        (el) => el.textContent,
      );
      expect(titles).toEqual([
        "Overdue meal · Dinner · Tue 24 Nov",
        "Overdue meal · Lunch · Tue 24 Nov",
        "Overdue meal · Dinner · Mon 23 Nov",
      ]);
    });
  });

  it("Resolve several… fills every seeded row, not just the open item; a failed lookup leaves only that row short", async () => {
    // Seeded items: details null, meal_assignment source. The open item's
    // source is loaded for its own card first; every other row must still
    // be read from its assignment (W13-13 fix round 1).
    const ids = [1, 2, 3, 4].map((n) => `bbbbbbb${n}-0000-4000-8000-000000000000`);
    const meals = ids.map((id, i) =>
      openItem(i + 1, {
        type: "overdue_meal",
        summary: "Required meal still unlogged",
        sourceEntityType: "meal_assignment",
        sourceEntityId: id,
        details: null,
      }),
    );
    const byAssignment: Record<string, { mealName: string; localDate: string }> = {
      [ids[0]!]: { mealName: "Dinner", localDate: "2026-11-24" },
      [ids[1]!]: { mealName: "Snack", localDate: "2026-11-24" },
      [ids[2]!]: { mealName: "Lunch", localDate: "2026-11-24" },
    };
    api.getMealAssignment.mockImplementation(async (id: string) => {
      const meal = byAssignment[id];
      if (!meal) throw new Error("gone");
      return { ...meal, windowEndsAt: null };
    });
    renderPanel(meals);
    fireEvent.click(await screen.findByRole("button", { name: "Resolve several…" }));
    const list = await screen.findByTestId("bulk-select-list");
    await waitFor(() => {
      const titles = Array.from(list.querySelectorAll(".sp-bulk-title")).map(
        (el) => el.textContent,
      );
      expect(titles).toEqual([
        "Required meal still unlogged · Dinner · Tue 24 Nov",
        "Required meal still unlogged · Snack · Tue 24 Nov",
        "Required meal still unlogged · Lunch · Tue 24 Nov",
        "Required meal still unlogged",
      ]);
    });
    const asked = api.getMealAssignment.mock.calls.map((call) => call[0]);
    for (const id of ids) expect(asked).toContain(id);
  });
});

describe("windowLine day of the due moment (MVPF-1)", () => {
  // formatCivilDate appends the year when it differs from "now", so pin the
  // clock to 2026 and keep the expectations independent of the real date.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T09:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  // VIEWER_TZ is the runtime zone, so find the instant that reads 2:30 am on
  // the given civil day in that zone (works in UTC and Asia/Kolkata alike).
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  function instantAt(localDate: string, clock: string): string {
    const start = Date.UTC(2026, 11, 1);
    for (let i = 0; i < 6 * 24 * 4; i += 1) {
      const d = new Date(start + i * 15 * 60_000);
      if (formatLocalDate(d, tz) === localDate && formatClockTime(d.toISOString(), tz) === clock) {
        return d.toISOString();
      }
    }
    throw new Error("no instant");
  }
  const meal = (localDate: string) => ({
    sourceEntityType: "meal_assignment" as const,
    details: { localDate },
  });

  it("meal window ending after midnight names the next day", () => {
    expect(windowLine(meal("2026-12-02") as never, instantAt("2026-12-03", "2:30 am"))).toBe(
      "Due by 2:30 am Thu 3 Dec",
    );
  });

  it("meal due the same day is unchanged", () => {
    expect(windowLine(meal("2026-12-02") as never, instantAt("2026-12-02", "8:30 pm"))).toBe(
      "Due by 8:30 pm Wed 2 Dec",
    );
  });

  it("workout keeps end of the planned day", () => {
    const w = { sourceEntityType: "workout_assignment", details: { localDate: "2026-12-02" } };
    expect(windowLine(w as never, instantAt("2026-12-03", "2:30 am"))).toBe(
      "Due by end of Wed 2 Dec",
    );
  });
});
