import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatCivilDate, formatLocalDate } from "@fitbud/core";
import type {
  AttentionGroupsResponse,
  CoachAsk,
  RealtimeEvent,
  ReengagementCandidatesResponse,
  SubscriptionAttentionItem,
  TrainerCheckinInboxItem,
} from "@fitbud/contracts";

type AttentionGroup = AttentionGroupsResponse["groups"][number];
type AttentionGroupItem = AttentionGroup["items"][number];
import { apiClient } from "../../lib/api";
import { stage1Api } from "../../lib/stage1-api";
import { useRealtimeHints } from "../../realtime/useRealtimeHints";

/** Home poll. Paused while the tab is hidden. */
export const HOME_POLL_MS = 45_000;

/**
 * visibilitychange and focus from one return to the tab count as one refresh.
 * A return inside this window skips the refetch, but the poll must still be running.
 */
export const VISIBLE_REFRESH_GAP_MS = 2_000;

export const HOME_SECTIONS = [
  "attention",
  "asks",
  "checkins",
  "renewals",
  "gettingStarted",
  "reviewed",
] as const;

export type HomeSectionId = (typeof HOME_SECTIONS)[number];

export type GettingStartedRow = {
  id: string;
  kind: "intake" | "invite";
  name: string;
  subtitle: string;
  href?: string;
  inviteId?: string;
};

/**
 * Clients on their way to coaching: an intake to review, then invites nobody has
 * accepted. Fails only when neither list could be read. The client list it reads also gives
 * the names and the last day each client logged.
 */
export async function loadGettingStarted(timeZone: string): Promise<{
  rows: GettingStartedRow[];
  names: Array<[string, string]>;
  lastLogged: ReadonlyMap<string, string | null>;
}> {
  const rows: GettingStartedRow[] = [];
  const names: Array<[string, string]> = [];
  const lastLogged = new Map<string, string | null>();
  const [clients, invitations] = await Promise.allSettled([
    apiClient.listClients({ limit: 100 }),
    apiClient.listInvitations(),
  ]);
  if (clients.status === "rejected" && invitations.status === "rejected") throw clients.reason;
  if (clients.status === "fulfilled") {
    for (const row of clients.value.items) {
      if (row.relationshipId && row.traineeDisplayName) {
        names.push([row.relationshipId, row.traineeDisplayName]);
      }
      if (row.relationshipId && row.lastLoggedOn !== undefined) {
        lastLogged.set(row.relationshipId, row.lastLoggedOn);
      }
      if (row.status === "onboarding_submitted") {
        rows.push({
          id: `intake-${row.relationshipId}`,
          kind: "intake",
          name: row.traineeDisplayName,
          subtitle: "Intake submitted, awaiting review",
          href: `/clients/${row.relationshipId}/onboarding`,
        });
      }
    }
  }
  if (invitations.status === "fulfilled") {
    for (const inv of invitations.value.items) {
      if (inv.status !== "pending") continue;
      rows.push({
        id: `invite-${inv.id}`,
        kind: "invite",
        name: inv.recipientDisplayName || inv.recipientEmail || "Invite",
        subtitle: inv.createdAt
          ? `Invite sent ${formatCivilDate(formatLocalDate(new Date(inv.createdAt), timeZone))}, not accepted yet`
          : "Invite not accepted yet",
        inviteId: inv.id,
      });
    }
  }
  return { rows, names, lastLogged };
}

export type HomeActivityEvent = {
  id: string;
  traineeDisplayName: string | null;
  summary: string;
  occurredAt: string;
  traineeLocalTime: string | null;
};

type ReengagementCandidate = ReengagementCandidatesResponse["items"][number];

type SectionData = {
  attention: AttentionGroup[];
  reviewed: AttentionGroup[];
  asks: CoachAsk[];
  checkins: TrainerCheckinInboxItem[];
  renewals: SubscriptionAttentionItem[];
  gettingStarted: GettingStartedRow[];
};

const HOME_LOADING_KEYS = [
  "attention",
  "asks",
  "checkins",
  "renewals",
  "gettingStarted",
  "reengage",
  "activity",
] as const;

export type HomeLoadingKey = (typeof HOME_LOADING_KEYS)[number];

/** What a page says when one of its lists could not be read. */
const READ_FAILED = {
  attention: "Couldn't load needs attention",
  asks: "Couldn't load asked-coach items",
  checkins: "Couldn't load check-ins",
  renewals: "Couldn't load renewals",
  gettingStarted: "Couldn't load invites and intakes",
  reengage: "Couldn't load who to re-engage",
} as const;

/** The page's own sections start loading; the rest never do. */
function loadingFor(wantedKey: string): Record<HomeLoadingKey, boolean> {
  const wanted = wantedKey.split(",");
  return Object.fromEntries(
    HOME_LOADING_KEYS.map((key) => [key, wanted.includes(key)]),
  ) as Record<HomeLoadingKey, boolean>;
}

type RefreshOpts = { quiet?: boolean };

/**
 * Realtime hints name one Home section. Exception hints refresh attention;
 * reviewed is the acknowledged slice of that same payload, so one response
 * updates both counts. Asks, renewals and getting started have no hint type
 * and stay on the poll.
 */
export function sectionForRealtimeEvent(event: RealtimeEvent): HomeSectionId {
  switch (event.eventType) {
    case "exception_created":
    case "exception_acknowledged":
    case "exception_resolved":
    case "exception_changed":
    case "workout_execution_changed":
    case "meal_compliance_changed":
    case "effective_plan_changed":
      // A published plan changes what is expected of the client, and so the
      // derived missed/overdue exceptions. It has nothing to do with renewals,
      // which come from the subscription, not the training plan.
      return "attention";
    case "checkin_submitted":
    case "checkin_reviewed":
      return "checkins";
    default: {
      const unreachable: never = event.eventType;
      return unreachable;
    }
  }
}

function applyHolds(
  groups: AttentionGroup[],
  holds: ReadonlyMap<string, { original: AttentionGroupItem["status"] }>,
): AttentionGroup[] {
  if (holds.size === 0) return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      const hold = holds.get(item.id);
      return hold ? { ...item, status: "acknowledged" as const } : item;
    }),
  }));
}

/**
 * One fetcher per Home section. Mutations refetch only the section they
 * change; the 45s poll and a tab becoming visible refresh every section.
 * Rows held for Undo stay acknowledged across those refreshes.
 */
export function useHomeSections(options: {
  timeZone: string;
  /** The sections a page shows; the others are never asked for. Default: all of them. */
  only?: readonly HomeLoadingKey[];
}) {
  const { timeZone } = options;
  const wantedKey = (options.only ?? HOME_LOADING_KEYS).join(",");
  const [groups, setGroups] = useState<AttentionGroup[]>([]);
  const [coachAsks, setCoachAsks] = useState<CoachAsk[]>([]);
  const [reengage, setReengage] = useState<ReengagementCandidate[]>([]);
  const [renewals, setRenewals] = useState<SubscriptionAttentionItem[]>([]);
  const [checkins, setCheckins] = useState<TrainerCheckinInboxItem[]>([]);
  const [activity, setActivity] = useState<HomeActivityEvent[]>([]);
  const [gettingStarted, setGettingStarted] = useState<GettingStartedRow[]>([]);
  const [lastLogged, setLastLogged] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [nameByRid, setNameByRid] = useState<Map<string, string>>(new Map());
  // D-TWLAT-1: each section settles on its own request. Nothing gates on all.
  const [sectionLoading, setSectionLoading] = useState<
    Record<HomeLoadingKey, boolean>
  >(() => loadingFor(wantedKey));
  /** Why a list could not be read, for the lists whose last loud read failed. */
  const [failures, setFailures] = useState<Partial<Record<keyof typeof READ_FAILED, unknown>>>({});
  const sectionErrors = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(failures).map((key) => [key, READ_FAILED[key as keyof typeof READ_FAILED]]),
      ) as Partial<Record<keyof typeof READ_FAILED, string>>,
    [failures],
  );

  const groupsRef = useRef(groups);
  const asksRef = useRef(coachAsks);
  const checkinsRef = useRef(checkins);
  const renewalsRef = useRef(renewals);
  const gettingStartedRef = useRef(gettingStarted);
  const holdsRef = useRef(
    new Map<string, { original: AttentionGroupItem["status"] }>(),
  );
  const groupsRequestRef = useRef<ReturnType<
    typeof stage1Api.getAttentionGroups
  > | null>(null);
  const inflightRef = useRef(new Map<HomeSectionId, Promise<void>>());
  const rerunRef = useRef(new Set<HomeSectionId>());
  const allInflightRef = useRef<Promise<void> | null>(null);
  const allRerunRef = useRef(false);

  const requestGroups = useCallback(() => {
    if (!groupsRequestRef.current) {
      groupsRequestRef.current = stage1Api.getAttentionGroups().finally(() => {
        groupsRequestRef.current = null;
      });
    }
    return groupsRequestRef.current;
  }, []);

  const mergeNames = useCallback((entries: Iterable<[string, string]>) => {
    const list = [...entries];
    if (list.length === 0) return;
    setNameByRid((prev) => {
      const next = new Map(prev);
      for (const [id, name] of list) next.set(id, name);
      return next;
    });
  }, []);

  const adoptGroups = useCallback(
    (next: AttentionGroup[]) => {
      const held = applyHolds(next, holdsRef.current);
      groupsRef.current = held;
      setGroups(held);
      mergeNames(
        held.map((group) => [group.relationshipId, group.traineeDisplayName]),
      );
    },
    [mergeNames],
  );

  const noteFailure = useCallback((key: keyof typeof READ_FAILED, reason: unknown) => {
    setFailures((prev) => ({ ...prev, [key]: reason }));
  }, []);
  const clearFailure = useCallback((key: keyof typeof READ_FAILED) => {
    setFailures((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const refreshSection = useCallback(
    async (section: HomeSectionId, opts?: RefreshOpts): Promise<void> => {
      const existing = inflightRef.current.get(section);
      if (existing) {
        rerunRef.current.add(section);
        await existing;
        if (rerunRef.current.has(section)) {
          rerunRef.current.delete(section);
          await refreshSection(section, opts);
        }
        return;
      }

      const quiet = opts?.quiet === true;
      const run = (async () => {
        try {
          await loadSection(section, quiet);
        } finally {
          inflightRef.current.delete(section);
        }
      })();
      inflightRef.current.set(section, run);
      await run;

      async function loadSection(id: HomeSectionId, isQuiet: boolean): Promise<void> {
        const key = id === "reviewed" ? "attention" : id;
        try {
          await readSection(key);
          clearFailure(key);
        } catch (err) {
          // The rows already on screen stay: clearing them would read as all clear.
          if (!isQuiet) noteFailure(key, err);
        }
      }

      async function readSection(id: Exclude<HomeSectionId, "reviewed">): Promise<void> {
        if (id === "attention") {
          adoptGroups((await requestGroups()).groups);
        } else if (id === "asks") {
          const res = (await stage1Api.listCoachAsks({ status: "open" })) as {
            items: CoachAsk[];
          };
          asksRef.current = res.items;
          setCoachAsks(res.items);
        } else if (id === "checkins") {
          const res = await apiClient.listTrainerCheckinInbox();
          const submitted = res.items.filter((item) => item.checkin.status === "submitted");
          checkinsRef.current = submitted;
          setCheckins(submitted);
        } else if (id === "renewals") {
          const res = await apiClient.listSubscriptionAttention();
          renewalsRef.current = res.items;
          setRenewals(res.items);
        } else {
          const found = await loadGettingStarted(timeZone);
          gettingStartedRef.current = found.rows;
          setGettingStarted(found.rows);
          mergeNames(found.names);
          setLastLogged(found.lastLogged);
        }
      }
    },
    [adoptGroups, clearFailure, mergeNames, noteFailure, requestGroups, timeZone],
  );

  const loadActivity = useCallback(async () => {
    try {
      const res = (await stage1Api.getActivityFeed({ limit: 8, changes: true })) as {
        events: HomeActivityEvent[];
      };
      setActivity(res.events.slice(0, 6));
    } catch {
      // Keep the previous feed. A failed refetch must not blank the section.
    }
  }, []);

  const loadReengage = useCallback(
    async (isQuiet: boolean) => {
      try {
        const res = await stage1Api.getReengagementCandidates();
        setReengage(res.items);
        clearFailure("reengage");
      } catch (err) {
        // Keep the previous candidates. A failed refetch must not blank the section.
        if (!isQuiet) noteFailure("reengage", err);
      }
    },
    [clearFailure, noteFailure],
  );

  const refreshAll = useCallback(
    async (opts?: { quiet?: boolean }): Promise<void> => {
      const quiet = opts?.quiet === true;
      if (allInflightRef.current) {
        // A quiet refresh (poll, tab shown, focus) joins the one in flight:
        // it would fetch the same data. A loud Retry runs again afterwards.
        if (quiet) {
          await allInflightRef.current;
          return;
        }
        allRerunRef.current = true;
        await allInflightRef.current;
        if (allRerunRef.current) {
          allRerunRef.current = false;
          await refreshAll({ quiet: false });
        }
        return;
      }
      const run = (async () => {
        if (!quiet) {
          setSectionLoading(loadingFor(wantedKey));
          setFailures({});
        }
        // Each loader clears only its own flag when it settles, so a slow
        // section never holds the others on a skeleton.
        const settle = (key: HomeLoadingKey, work: Promise<void>) =>
          work.finally(() => {
            if (!quiet) setSectionLoading((prev) => ({ ...prev, [key]: false }));
          });
        const loaders: Record<HomeLoadingKey, () => Promise<void>> = {
          attention: () => refreshSection("attention", { quiet }),
          asks: () => refreshSection("asks", { quiet }),
          checkins: () => refreshSection("checkins", { quiet }),
          renewals: () => refreshSection("renewals", { quiet }),
          gettingStarted: () => refreshSection("gettingStarted", { quiet }),
          activity: loadActivity,
          reengage: () => loadReengage(quiet),
        };
        const wanted = wantedKey.split(",") as HomeLoadingKey[];
        await Promise.all(wanted.map((key) => settle(key, loaders[key]())));
      })();
      allInflightRef.current = run;
      try {
        await run;
      } finally {
        allInflightRef.current = null;
      }
    },
    [loadActivity, loadReengage, refreshSection, wantedKey],
  );

  useEffect(() => {
    let stopped = false;
    let timer: number | null = null;
    let visibleCoalesce: Promise<void> | null = null;
    // visibilitychange and focus usually both fire when the trainer comes
    // back to the tab, not always in the same task. One refresh covers both.
    let lastVisibleRefreshAt = Number.NEGATIVE_INFINITY;

    const stopPoll = () => {
      if (timer != null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const startPoll = () => {
      stopPoll();
      if (document.hidden) return;
      timer = window.setInterval(() => {
        if (stopped || document.hidden) return;
        void refreshAll({ quiet: true });
      }, HOME_POLL_MS);
    };

    const refreshBecauseVisible = () => {
      if (stopped || document.hidden) {
        stopPoll();
        return;
      }
      if (visibleCoalesce) return;
      if (Date.now() - lastVisibleRefreshAt < VISIBLE_REFRESH_GAP_MS) {
        // Hide already cleared the interval. Skipping the refetch must not
        // leave the 45s poll stopped until a later return outside this window.
        startPoll();
        return;
      }
      visibleCoalesce = Promise.resolve().then(() => {
        visibleCoalesce = null;
        if (stopped || document.hidden) return;
        lastVisibleRefreshAt = Date.now();
        startPoll();
        return refreshAll({ quiet: true });
      });
    };

    void refreshAll({ quiet: false }).finally(() => {
      if (!stopped) startPoll();
    });

    const onVisibility = () => {
      if (document.hidden) {
        stopPoll();
        return;
      }
      refreshBecauseVisible();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refreshBecauseVisible);
    return () => {
      stopped = true;
      stopPoll();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refreshBecauseVisible);
    };
  }, [refreshAll]);

  const relationshipIds = useMemo(() => [...nameByRid.keys()], [nameByRid]);

  useRealtimeHints(apiClient, relationshipIds, (event) => {
    // Callers that invoke the hint with no payload (the row-selection tests)
    // still refresh attention, which is what that quiet refetch displayed.
    const section = event ? sectionForRealtimeEvent(event) : "attention";
    void refreshSection(section);
  });

  const readSection = useCallback(
    <S extends HomeSectionId>(section: S): SectionData[S] => {
      switch (section) {
        case "attention":
        case "reviewed":
          return groupsRef.current as SectionData[S];
        case "asks":
          return asksRef.current as SectionData[S];
        case "checkins":
          return checkinsRef.current as SectionData[S];
        case "renewals":
          return renewalsRef.current as SectionData[S];
        case "gettingStarted":
          return gettingStartedRef.current as SectionData[S];
        default: {
          const unreachable: never = section;
          return unreachable;
        }
      }
    },
    [],
  );

  const writeSection = useCallback(
    <S extends HomeSectionId>(section: S, value: SectionData[S]) => {
      switch (section) {
        case "attention":
        case "reviewed": {
          const next = value as AttentionGroup[];
          groupsRef.current = next;
          setGroups(next);
          return;
        }
        case "asks": {
          const next = value as CoachAsk[];
          asksRef.current = next;
          setCoachAsks(next);
          return;
        }
        case "checkins": {
          const next = value as TrainerCheckinInboxItem[];
          checkinsRef.current = next;
          setCheckins(next);
          return;
        }
        case "renewals": {
          const next = value as SubscriptionAttentionItem[];
          renewalsRef.current = next;
          setRenewals(next);
          return;
        }
        case "gettingStarted": {
          const next = value as GettingStartedRow[];
          gettingStartedRef.current = next;
          setGettingStarted(next);
          return;
        }
        default: {
          const unreachable: never = section;
          return unreachable;
        }
      }
    },
    [],
  );

  const mutateSection = useCallback(
    async <S extends HomeSectionId>(
      section: S,
      optimistic: (prev: SectionData[S]) => SectionData[S],
      commit: () => Promise<unknown>,
    ): Promise<void> => {
      const snapshot = readSection(section);
      writeSection(section, optimistic(snapshot));
      try {
        await commit();
      } catch (err) {
        writeSection(section, snapshot);
        throw err;
      }
      await refreshSection(section);
    },
    [readSection, refreshSection, writeSection],
  );

  const holdException = useCallback(
    (exceptionId: string) => {
      if (!holdsRef.current.has(exceptionId)) {
        let original: AttentionGroupItem["status"] = "active";
        for (const group of groupsRef.current) {
          const item = group.items.find((candidate) => candidate.id === exceptionId);
          if (item) {
            original = item.status;
            break;
          }
        }
        holdsRef.current.set(exceptionId, { original });
      }
      adoptGroups(groupsRef.current);
    },
    [adoptGroups],
  );

  const releaseException = useCallback((exceptionId: string) => {
    const hold = holdsRef.current.get(exceptionId);
    if (!hold) return;
    holdsRef.current.delete(exceptionId);
    const next = groupsRef.current.map((group) => ({
      ...group,
      items: group.items.map((item) =>
        item.id === exceptionId ? { ...item, status: hold.original } : item,
      ),
    }));
    groupsRef.current = next;
    setGroups(next);
  }, []);

  /** Drop an Undo hold without restoring the previous status (the write landed). */
  const clearHold = useCallback((exceptionId: string) => {
    holdsRef.current.delete(exceptionId);
  }, []);

  const counts = useMemo(
    () => ({
      attention: groups.filter((group) =>
        group.items.some(
          (item) => item.status === "detected" || item.status === "active",
        ),
      ).length,
      asks: coachAsks.length,
      checkins: checkins.length,
      renewals: renewals.length,
      gettingStarted: gettingStarted.length,
      reviewed: groups.filter((group) =>
        group.items.some((item) => item.status === "acknowledged"),
      ).length,
    }),
    [groups, coachAsks, checkins, renewals, gettingStarted],
  );

  return {
    groups,
    coachAsks,
    reengage,
    renewals,
    checkins,
    activity,
    gettingStarted,
    nameByRid,
    lastLogged,
    // The attention list is "not loaded" only while there is nothing to show.
    // A loud re-run (a second mount in development, a Retry that joined a run
    // in flight) sets the flag again, and that must not swap rows already on
    // screen for the skeleton: a click that began on a row would lose it.
    loading: sectionLoading.attention && groups.length === 0,
    sectionLoading,
    sectionErrors,
    failures,
    counts,
    refreshAll,
    refreshSection,
    refreshReengage: () => loadReengage(false),
    mutateSection,
    holdException,
    releaseException,
    clearHold,
  };
}
