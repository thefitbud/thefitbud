import { describe, expect, it } from "vitest";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import {
  adherenceStateLabel,
  checkinStatusLabel,
  clientDirectoryFilterKey,
  clientDirectoryFiltersFromKey,
  clientDirectoryListQuery,
  clientTaskAction,
  directoryWorkspaceHref,
  distinctGoalShorts,
  emptyClientDirectoryFilters,
  hasClientDirectoryFilters,
  onboardingStatusLabel,
  pageClientDirectory,
  parseClientDirectoryFilters,
  primaryActionForStatus,
  toggleClientDirectoryValue,
  writeClientDirectoryFilters,
  CLIENT_STATUS_FILTERS,
  type ClientDirectoryFilters,
} from "./clients";

const relationshipId = "33333333-3333-4333-8333-333333333333";
const invitationId = "06b54e81-016c-4220-a9a8-31195324669b";

function directoryItem(
  overrides: Partial<ClientDirectoryItem> = {},
): ClientDirectoryItem {
  return {
    relationshipId,
    invitationId: null,
    traineeDisplayName: "Priya Sharma",
    status: "active",
    goalShort: "Build strength",
    nextCheckin: null,
    effectivePlan: null,
    adherenceState: "on_track",
    renewalState: null,
    renewsOn: null,
    updatedAt: "2026-04-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("client directory filters", () => {
  it("keeps repeated status, adherence, and goal values and drops unknown ones", () => {
    const params = new URLSearchParams();
    params.set("q", "priya");
    params.append("status", "active");
    params.append("status", "not-a-status");
    params.append("status", "invited");
    params.append("status", "active");
    params.append("adherenceState", "needs_attention");
    params.append("adherenceState", "score");
    params.append("goal", " Build strength ");
    params.append("goal", "Build strength");
    params.append("goal", "");
    params.set("cursor", "stale-page");
    params.set("view", "roster");

    const filters = parseClientDirectoryFilters(params);

    expect(filters).toEqual({
      q: "priya",
      status: ["invited", "active"],
      adherenceState: ["needs_attention"],
      goal: ["Build strength"],
      renewal: [],
      updates: false,
      paused: false,
      sort: "recent",
      segment: "current",
    });
    expect(hasClientDirectoryFilters(filters)).toBe(true);
    expect(hasClientDirectoryFilters(emptyClientDirectoryFilters())).toBe(
      false,
    );

    const written = writeClientDirectoryFilters(params, filters);
    expect(written.get("q")).toBe("priya");
    expect(written.getAll("status")).toEqual(["invited", "active"]);
    expect(written.getAll("adherenceState")).toEqual(["needs_attention"]);
    expect(written.getAll("goal")).toEqual(["Build strength"]);
    expect(written.has("cursor")).toBe(false);
    expect(written.get("view")).toBe("roster");
  });

  it("maps status=ended to the Ended segment", () => {
    const params = new URLSearchParams("status=ended");
    const filters = parseClientDirectoryFilters(params);
    expect(filters.segment).toBe("ended");
    expect(filters.status).toEqual(["ended"]);
    const written = writeClientDirectoryFilters(new URLSearchParams(), filters);
    expect(written.get("segment")).toBe("ended");
    expect(written.getAll("status")).toEqual(["ended"]);
  });

  it("current list query never includes ended", () => {
    const query = clientDirectoryListQuery(emptyClientDirectoryFilters(), {
      limit: 30,
    });
    expect(query.status).toEqual([...CLIENT_STATUS_FILTERS]);
    expect(query.status?.includes("ended")).toBe(false);
  });

  it("round-trips a filter key and omits the cursor when a filter page starts over", () => {
    const filters: ClientDirectoryFilters = {
      q: "  ada ",
      status: ["active"],
      adherenceState: ["no_recent_data"],
      goal: ["Fat loss"],
      renewal: ["due"],
      updates: true,
      paused: true,
      sort: "name",
      segment: "current",
    };
    const key = clientDirectoryFilterKey(filters);
    expect(clientDirectoryFiltersFromKey(key)).toEqual(filters);
    expect(clientDirectoryFiltersFromKey("{")).toEqual(
      emptyClientDirectoryFilters(),
    );

    expect(
      clientDirectoryListQuery(filters, { cursor: null, limit: 30 }),
    ).toEqual({
      q: "ada",
      status: ["active"],
      adherenceState: ["no_recent_data"],
      goal: ["Fat loss"],
      renewal: ["due"],
      updates: true,
      paused: true,
      sort: "name",
      limit: 30,
    });
  });

  it("keeps sort and updates in the URL so search, filter and order survive a return", () => {
    const filters: ClientDirectoryFilters = {
      ...emptyClientDirectoryFilters(),
      q: "fat",
      updates: true,
      paused: true,
      sort: "checkin",
    };
    const params = writeClientDirectoryFilters(new URLSearchParams(), filters);
    expect(params.toString()).toBe("q=fat&updates=1&paused=1&sort=checkin");
    expect(parseClientDirectoryFilters(params)).toEqual(filters);
    // The default order stays out of the URL, and a bad value falls back to it.
    expect(
      writeClientDirectoryFilters(
        new URLSearchParams(),
        emptyClientDirectoryFilters(),
      ).toString(),
    ).toBe("");
    expect(
      parseClientDirectoryFilters(new URLSearchParams("sort=risk")).sort,
    ).toBe("recent");
    // Sorting alone is an order, not a filter.
    expect(
      hasClientDirectoryFilters({ ...emptyClientDirectoryFilters(), sort: "name" }),
    ).toBe(false);
    expect(
      hasClientDirectoryFilters({ ...emptyClientDirectoryFilters(), updates: true }),
    ).toBe(true);
  });

  it("opens the relevant task for an active client, the workspace for identity", () => {
    const base = {
      relationshipId: "rel-1",
      invitationId: null,
      status: "active" as const,
    };
    expect(clientTaskAction(base)).toEqual({
      label: "Open",
      href: "/clients/rel-1/overview",
    });
    expect(
      clientTaskAction({
        ...base,
        nextCheckin: { id: "chk-1", status: "submitted" },
      }),
    ).toEqual({
      label: "Review check-in",
      href: "/clients/rel-1/check-ins/chk-1",
    });
    expect(clientTaskAction({ ...base, attention: { needsYouCount: 2 } })).toEqual({
      label: "Review updates",
      href: "/clients/rel-1/activity",
    });
    // Not-yet-active clients keep their status action.
    expect(
      clientTaskAction({
        relationshipId: "rel-1",
        invitationId: null,
        status: "onboarding_submitted",
        attention: { needsYouCount: 3 },
      }).label,
    ).toBe("Review intake");
  });

  it("labels and primary actions match TW-06", () => {
    expect(onboardingStatusLabel("invited")).toMatch(/invited/i);
    expect(adherenceStateLabel("needs_attention")).toMatch(/attention/i);
    expect(checkinStatusLabel("submitted")).toMatch(/submitted/i);
    expect(primaryActionForStatus("invited", invitationId)).toEqual({
      label: "Resend invite",
      href: `/invitations/${invitationId}`,
    });
    expect(primaryActionForStatus("active").label).toBe("Open");
    expect(primaryActionForStatus("coaching_ready").label).toBe("Set up plan");
    expect(primaryActionForStatus("onboarding_submitted").label).toBe(
      "Review intake",
    );
  });

  it("invited rows open invitation detail, not a workspace", () => {
    expect(
      directoryWorkspaceHref({
        relationshipId: null,
        invitationId,
        status: "invited",
      }),
    ).toBe(`/invitations/${invitationId}`);
    expect(
      directoryWorkspaceHref({
        relationshipId,
        invitationId: null,
        status: "active",
      }),
    ).toBe(`/clients/${relationshipId}/overview`);
  });

  it("distinct goals ignore blanks", () => {
    expect(
      distinctGoalShorts([
        { goalShort: "Fat loss" },
        { goalShort: null },
        { goalShort: "  " },
        { goalShort: "Fat loss" },
        { goalShort: "Strength" },
      ]),
    ).toEqual(["Fat loss", "Strength"]);
  });

  it("toggle keeps canonical order", () => {
    expect(
      toggleClientDirectoryValue(CLIENT_STATUS_FILTERS, ["active"], "invited"),
    ).toEqual(["invited", "active"]);
  });

  it("pages the directory until exhausted", async () => {
    const pages = [
      {
        items: [directoryItem({ traineeDisplayName: "A" })],
        nextCursor: "c1",
      },
      {
        items: [directoryItem({ traineeDisplayName: "B" })],
        nextCursor: null,
      },
    ];
    let calls = 0;
    const items = await pageClientDirectory(async () => {
      const page = pages[calls]!;
      calls += 1;
      return page;
    });
    expect(items.map((i) => i.traineeDisplayName)).toEqual(["A", "B"]);
    expect(calls).toBe(2);
  });
});
