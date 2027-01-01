/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { watchListEnds } from "../test/listEnd";
import { MemoryRouter, useLocation } from "react-router-dom";
import { ApiClientError, USER_FACING_SERVER } from "@fitbud/api-client";

const api = vi.hoisted(() => ({ listClients: vi.fn() }));
const stage1 = vi.hoisted(() => ({ getRecentDays: vi.fn() }));
vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../lib/stage1-api", () => ({ stage1Api: stage1 }));
vi.mock("../hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));

import { ClientsPage } from "./ClientsPage";
import { localToday } from "../lib/checkinDue";
import { pickOption } from "../test/fields";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

const NOW = "2026-10-21T04:30:00.000Z";
const FACETS = {
  // Facets count every directory row, ended included (API directory).
  status: { active: 15, invited: 1, onboarding_submitted: 1, coaching_ready: 1, ended: 2 },
  adherence: { on_track: 4, needs_attention: 6, no_recent_data: 5, not_available: 3 },
  renewal: { expired: 1, due: 1, none: 18 },
};

function row(
  id: string,
  name: string,
  status: string,
  extra: Record<string, unknown> = {},
) {
  return {
    relationshipId: id,
    invitationId: null,
    traineeDisplayName: name,
    status,
    goalShort: "Lose 6 kg",
    nextCheckin: null,
    effectivePlan: null,
    adherenceState: "not_available",
    renewalState: null,
    renewsOn: null,
    updatedAt: NOW,
    ...extra,
  };
}

const CURRENT = [
  row("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Rohan Mehta", "active", {
    adherenceState: "needs_attention",
    renewalState: "expired",
  }),
];
const ENDED = [
  row("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "Kavya Nair", "ended", {
    startedAt: "2026-07-06T05:30:00.000Z",
    endedAt: "2026-10-03T06:00:00.000Z",
    effectivePlan: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", title: "Fat loss", versionNumber: 4, status: "effective" },
  }),
];

let lastSearch = "";
let lastPath = "";
function LocationProbe() {
  const location = useLocation();
  lastSearch = location.search;
  lastPath = location.pathname;
  return null;
}

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <ClientsPage />
      <LocationProbe />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  stage1.getRecentDays.mockResolvedValue({ items: [] });
  api.listClients.mockImplementation(async (query: { status?: string[] }) => ({
    items: query.status?.includes("ended") ? ENDED : CURRENT,
    facets: FACETS,
    nextCursor: null,
  }));
});

afterEach(() => {
  localStorage.clear();
  cleanup();
  vi.clearAllMocks();
});

describe("ClientsPage toolbar (Z8-19, D-W8-13)", () => {
  it("shows '{n} clients · {m} active' and the switch with counts beside the title", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    expect(screen.getByText("18 clients · 15 active")).toBeTruthy();

    // The switch picks the whole list, so it sits above the filters (D-WEB-7).
    const header = screen.getByRole("banner");
    const group = within(header).getByRole("radiogroup", {
      name: "Which clients to show",
    });
    const choices = within(group).getAllByRole("radio");
    expect(choices.map((c) => c.textContent)).toEqual(["Current 18", "Ended 2"]);
    expect(choices[0]!.getAttribute("aria-checked")).toBe("true");
  });

  it("lists filter options through labelFor with facet counts", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    fireEvent.click(screen.getByRole("button", { name: "Status" }));
    const labels = screen
      .getAllByRole("menuitemcheckbox")
      .map((item) => item.textContent);
    expect(labels).toEqual([
      "Invited 1",
      "Onboarding",
      "Awaiting review 1",
      "Ready to coach 1",
      "Active 15",
    ]);
  });

  it("pushes a filter pick into the URL and shows it on the button", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    fireEvent.click(screen.getByRole("button", { name: "Renewal" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Expired/ }));
    await waitFor(() => expect(lastSearch).toContain("renewal=expired"));
    expect(screen.getByRole("button", { name: "Renewal: Expired" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Clear renewal" }));
    await waitFor(() => expect(lastSearch).not.toContain("renewal="));
  });

  it("switches to Ended with the frame-140 columns and the read-only footer", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    fireEvent.click(screen.getByRole("radio", { name: "Ended 2" }));
    await screen.findByText("Kavya Nair");
    expect(lastSearch).toContain("segment=ended");
    expect(
      screen.getByRole("radio", { name: "Ended 2" }).getAttribute("aria-checked"),
    ).toBe("true");
    const headers = screen
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual([
      "Client",
      "Status",
      "Coached",
      "Last plan",
    ]);
    expect(screen.getByText("Ended Sat 3 Oct")).toBeTruthy();
    expect(
      screen.getByText(
        "Ended clients are read-only. Their history and progress stay visible.",
      ),
    ).toBeTruthy();
    // Subtitle stays the same on both segments (frames 136 and 140).
    expect(screen.getByText("18 clients · 15 active")).toBeTruthy();
  });

  it("keeps the current table columns", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    // The day heads under "Last 7 days" are for the eye; each row says its own week.
    const spoken = screen
      .getAllByRole("columnheader")
      .map((th) => (th.querySelector(".sr-only") ?? th).textContent);
    expect(spoken).toEqual([
      "Client",
      "Status",
      "Last 7 days",
      "Next check-in",
      "Plan",
      "Renewal",
    ]);
  });

  it("shows the Coached range from startedAt and endedAt, agreeing with the ended chip", async () => {
    renderAt("/clients?segment=ended&status=ended");
    const name = await screen.findByText("Kavya Nair");
    const tr = name.closest("tr") as HTMLElement;
    expect(within(tr).getByText("Ended Sat 3 Oct")).toBeTruthy();
    const coached = tr.querySelector("td.col-coached") as HTMLElement;
    expect(coached.textContent).toBe("Mon 6 Jul – Sat 3 Oct");
    expect(coached.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("leaves the Coached cell empty when startedAt is missing", async () => {
    api.listClients.mockImplementation(async () => ({
      items: [
        row("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Nikhil Joshi", "ended", {
          startedAt: null,
          endedAt: "2026-08-31T06:00:00.000Z",
        }),
      ],
      nextCursor: null,
      facets: FACETS,
    }));
    renderAt("/clients?segment=ended&status=ended");
    const name = await screen.findByText("Nikhil Joshi");
    const tr = name.closest("tr") as HTMLElement;
    expect(within(tr).getByText("Ended Mon 31 Aug")).toBeTruthy();
    const coached = tr.querySelector("td.col-coached") as HTMLElement;
    expect(coached.textContent).toBe("");
  });

  it("has exactly one search box on /clients (TWF-1 item 3)", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
  });

  it("has no button in a row: the row and the client's name both open the client (D-WEB-21)", async () => {
    api.listClients.mockImplementation(async () => ({
      items: [
        ...CURRENT,
        row("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "Vikram Singh", "coaching_ready"),
      ],
      nextCursor: null,
      facets: FACETS,
    }));
    renderAt("/clients");
    const rohan = (await screen.findByText("Rohan Mehta")).closest("tr") as HTMLElement;
    const vikram = screen.getByText("Vikram Singh").closest("tr") as HTMLElement;
    for (const tr of [rohan, vikram]) {
      expect(within(tr).queryAllByRole("button")).toHaveLength(0);
      expect(within(tr).getAllByRole("link")).toHaveLength(1);
    }
    expect(within(vikram).getByText("Intake reviewed. Set up a plan next.")).toBeTruthy();
    fireEvent.click(vikram);
    expect(lastPath).toBe("/clients/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/plan");
  });

  it("shows one status chip per client", async () => {
    renderAt("/clients");
    const tr = (await screen.findByText("Rohan Mehta")).closest("tr") as HTMLElement;
    const cell = tr.querySelector(".col-status") as HTMLElement;
    expect(cell.querySelectorAll(".status-chip")).toHaveLength(1);
    expect(cell.textContent).toContain("Needs attention");
  });

  it("asks for the week of active clients only and draws it", async () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const today = localToday();
    stage1.getRecentDays.mockResolvedValue({
      items: [
        {
          relationshipId: id,
          today,
          days: [
            {
              date: today,
              workoutState: "completed",
              workoutLabel: "Push",
              mealsLogged: 1,
              mealsPlanned: 4,
            },
          ],
        },
      ],
    });
    api.listClients.mockImplementation(async () => ({
      items: [
        ...CURRENT,
        row("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "Vikram Singh", "onboarding_pending"),
      ],
      nextCursor: null,
      facets: FACETS,
    }));
    renderAt("/clients");
    await waitFor(() => expect(stage1.getRecentDays).toHaveBeenCalledWith([id]));
    const tr = screen.getByText("Rohan Mehta").closest("tr") as HTMLElement;
    await waitFor(() =>
      expect(within(tr).getByRole("img", { name: /^Workouts/ })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Nutrition" }));
    expect(within(tr).getByRole("img", { name: /^Meals/ })).toBeTruthy();
    expect(within(tr).queryByRole("img", { name: /^Workouts/ })).toBeNull();
  });
});

describe("ClientsPage updates, sort and row targets", () => {
  it("sends Updates and Sort to the list query and keeps them in the URL", async () => {
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    const updates = screen.getByRole("button", { name: "Updates" });
    expect(updates.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(updates);
    await waitFor(() => expect(lastSearch).toContain("updates=1"));
    expect(
      screen.getByRole("button", { name: "Updates" }).getAttribute("aria-pressed"),
    ).toBe("true");
    await waitFor(() =>
      expect(api.listClients).toHaveBeenLastCalledWith(
        expect.objectContaining({ updates: true }),
      ),
    );

    pickOption(screen.getByRole("combobox", { name: "Sort" }), "name");
    await waitFor(() => expect(lastSearch).toContain("sort=name"));
    await waitFor(() =>
      expect(api.listClients).toHaveBeenLastCalledWith(
        expect.objectContaining({ updates: true, sort: "name" }),
      ),
    );

    // Clear resets the filter and keeps the chosen order.
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(lastSearch).not.toContain("updates="));
    expect(lastSearch).toContain("sort=name");
  });

  it("restores search, filter and order from the URL on return", async () => {
    renderAt("/clients?q=rohan&updates=1&sort=checkin");
    await screen.findByText("Rohan Mehta");
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("rohan");
    expect(
      screen.getByRole("button", { name: "Updates" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("combobox", { name: "Sort" }).dataset.value).toBe("checkin");
  });

  it("says a sent check-in is ready to review", async () => {
    api.listClients.mockImplementation(async () => ({
      items: [
        row("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Rohan Mehta", "active", {
          nextCheckin: {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            localDate: "2026-10-21",
            status: "submitted",
          },
        }),
      ],
      nextCursor: null,
      facets: FACETS,
    }));
    renderAt("/clients");
    const tr = (await screen.findByText("Rohan Mehta")).closest("tr") as HTMLElement;
    expect(within(tr).getByText("Ready to review")).toBeTruthy();
  });

  it("marks a paused client in words and filters to paused clients", async () => {
    api.listClients.mockImplementation(async (query: { paused?: boolean }) => ({
      items: [
        row("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Rohan Mehta", "active", {
          pausedAt: "2026-10-20T04:00:00.000Z",
        }),
        ...(query.paused
          ? []
          : [row("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "Vikram Singh", "active")]),
      ],
      nextCursor: null,
      facets: FACETS,
    }));
    renderAt("/clients");
    const rohan = (await screen.findByText("Rohan Mehta")).closest("tr") as HTMLElement;
    expect(within(rohan).getByText("Paused")).toBeTruthy();
    const vikram = (await screen.findByText("Vikram Singh")).closest("tr") as HTMLElement;
    expect(within(vikram).queryByText("Paused")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Paused" }));
    await waitFor(() => expect(lastSearch).toContain("paused=1"));
    await waitFor(() => expect(screen.queryByText("Vikram Singh")).toBeNull());
    expect(api.listClients).toHaveBeenLastCalledWith(
      expect.objectContaining({ paused: true }),
    );
  });

  it("opens the workspace overview when the identity is clicked", async () => {
    renderAt("/clients");
    fireEvent.click(await screen.findByText("Rohan Mehta"));
    expect(lastPath).toBe("/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/overview");
  });
});

describe("ClientsPage states (Z12-3)", () => {
  it("shows a centred filtered-empty card with helper and keeps the toolbar", async () => {
    api.listClients.mockImplementation(async () => ({
      items: [],
      nextCursor: null,
      facets: FACETS,
    }));
    renderAt("/clients?adherenceState=no_recent_data&renewal=due");
    const empty = await screen.findByTestId("clients-empty");
    expect(empty.textContent).toContain("No clients match these filters");
    expect(empty.textContent).toContain(
      "Try fewer filters, or clear them to see everyone.",
    );
    expect(screen.getByTestId("filter-bar")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Adherence: No recent data" }).className,
    ).toContain("has-selection");
    expect(
      screen.getByRole("button", { name: "Renewal: Due" }).className,
    ).toContain("has-selection");
    fireEvent.click(within(empty).getByRole("button", { name: "Clear filters" }));
    await waitFor(() => {
      expect(lastSearch).not.toContain("adherenceState=");
      expect(lastSearch).not.toContain("renewal=");
    });
  });

  it("offers only filters that can apply to ended clients, and says when there are none", async () => {
    api.listClients.mockImplementation(async (query: { status?: string[] }) => ({
      items: query.status?.includes("ended") ? [] : CURRENT,
      nextCursor: null,
      facets: { status: { active: 3, ended: 0 }, adherence: {}, renewal: {} },
    }));
    renderAt("/clients?renewal=expired");
    await screen.findByText("Rohan Mehta");
    fireEvent.click(await screen.findByRole("radio", { name: /^Ended/ }));
    expect(await screen.findByText("No ended clients")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
    const filters = within(screen.getByRole("group", { name: "Filters" }));
    expect(filters.getByRole("button", { name: /Goal/ })).toBeTruthy();
    for (const gone of [/Status/, /Adherence/, /Renewal/, "Updates", "Paused"]) {
      expect(filters.queryByRole("button", { name: gone })).toBeNull();
    }
    expect(lastSearch).not.toContain("renewal");
  });

  it("hides the filter bar on true empty and shows the icon tile CTA", async () => {
    api.listClients.mockImplementation(async () => ({
      items: [],
      nextCursor: null,
      facets: { status: { ended: 0 }, adherence: {}, renewal: {} },
    }));
    renderAt("/clients");
    const empty = await screen.findByTestId("clients-empty");
    expect(empty.textContent).toContain("No clients yet");
    expect(empty.textContent).toContain(
      "Invite your first client to start coaching.",
    );
    expect(screen.queryByTestId("filter-bar")).toBeNull();
    expect(
      screen.getAllByRole("link", { name: /Add client/i }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      document.querySelector(".clients-count")?.textContent?.trim(),
    ).toBe("No clients yet");
    // TWF2-4a: the empty view shows one Primary (the empty state's), header one is Secondary.
    expect(document.querySelectorAll(".ui-btn-primary")).toHaveLength(1);
    expect(empty.querySelector("a.ui-btn-primary")).toBeTruthy();
    expect(document.querySelector(".clients-header a.ui-btn-secondary")).toBeTruthy();
    expect(document.querySelector(".button-primary")).toBeNull();
  });

  it("centres ErrorState with Retry and Email support on list failure", async () => {
    api.listClients.mockRejectedValue(
      new ApiClientError({
        code: "INTERNAL",
        message: "Please retry in a moment.",
        requestId: "req-z12-3-error",
        status: 500,
      }),
    );
    renderAt("/clients");
    const panel = await screen.findByTestId("error-state");
    expect(panel.textContent).toContain("Couldn't load your clients");
    expect(panel.textContent).toContain(USER_FACING_SERVER);
    expect(panel.textContent).toContain("Request id: req-z12-3-error");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Email support/i })).toBeTruthy();
    expect(panel.closest(".clients-state-mount")).toBeTruthy();
    // Frame 139 keeps the toolbar above the error card.
    expect(screen.getByTestId("filter-bar")).toBeTruthy();
  });
});

describe("ClientsPage pages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads more clients as the end comes into view, once, and retries", async () => {
    const ends = watchListEnds();
    let fail!: (err: Error) => void;
    const next = row("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Isha Rao", "active");
    let pages = 0;
    api.listClients.mockImplementation(async (query: { cursor?: string; limit?: number }) => {
      // The goal options page through the directory on their own, with another page size.
      if (query.limit !== 30) return { items: CURRENT, facets: FACETS, nextCursor: null };
      if (query.cursor) {
        pages += 1;
        if (pages === 1) return new Promise((_, reject) => (fail = reject));
        return { items: [...CURRENT, next], facets: FACETS, nextCursor: null };
      }
      return { items: CURRENT, facets: FACETS, nextCursor: "c1" };
    });
    renderAt("/clients");
    await screen.findByText("Rohan Mehta");
    await waitFor(() => expect(ends.watching).toBe(1));
    ends.reach(3);
    expect(pages).toBe(1);
    await act(async () => fail(new Error("boom")));
    ends.reach();
    expect(pages).toBe(1);
    expect(screen.getByRole("alert").textContent).not.toContain("boom");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Isha Rao");
    expect(pages).toBe(2);
    expect(screen.getAllByText("Rohan Mehta")).toHaveLength(1);
  });
});
