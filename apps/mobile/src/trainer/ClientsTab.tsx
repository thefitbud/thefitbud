import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Pressable, View, type TextInput } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError } from "@fitbud/api-client";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import {
  deviceTimeZone,
  formatClockTime,
  formatPersonName,
  formatRelative,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { FilterRow } from "../components/FilterRow";
import { Glyph, type GlyphName } from "../components/Glyph";
import { LinkButton } from "../components/LinkButton";
import { ListScreen, PagedListFooter } from "../components/ListScreen";
import { Mast } from "../components/Mast";
import { OfflineNote } from "../components/OfflineNote";
import { SearchField } from "../components/SearchField";
import { SegmentedControl } from "../components/SegmentedControl";
import { StateHero } from "../components/StateHero";
import { StatusChip } from "../components/StatusChip";
import { reportError } from "../lib/reportError";
import { trainerWebUrl } from "../lib/legalLinks";
import { ActivityFeedScreen } from "./ActivityFeedScreen";
import { ClientAvatar } from "./ClientAvatar";
import {
  clientMetaFromDirectoryItem,
  readTrainerCache,
  trainerCacheEpoch,
  writeClientMeta,
  writeTrainerCache,
} from "./cache";
import { UpdatingLine, useRefreshWhenActive } from "./keptTab";
import { countsFromFacets } from "./clientCounts";
import type { PlanEditorTarget } from "./plan/openPlan";
import { usePagedList } from "./usePagedList";
import {
  applyClientListFilter,
  clientListQueryForChip,
  isCheckinDue,
  isEndedClient,
  mapDirectoryItemToRow,
  type ClientDirectoryRow,
  type ClientListFilter,
} from "./clients";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

type Segment = "clients" | "activity";

const FILTERS: Array<{ id: ClientListFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "needs_attention", label: "Needs attention" },
  { id: "checkin_due", label: "Check-in due" },
  { id: "onboarding", label: "Onboarding" },
  { id: "invites", label: "Invites" },
  { id: "ended", label: "Ended" },
];

type Props = {
  /** False while another tab is showing; the tab stays mounted (Z14-3). */
  active?: boolean;
  /** Bumped when a detail screen closes: refresh underneath whatever the age. */
  returnNonce?: number;
  onOpenClient: (row: ClientDirectoryRow) => void;
  /** Activity avatar tap: pushes the client's profile over this tab (Z14-19). */
  onOpenClientProfile?: (relationshipId: string) => void;
  initialSegment?: Segment;
  onOpenAsk?: (
    askId: string,
    relationshipId: string,
    displayName: string,
  ) => void;
  onOpenSession?: (
    executionId: string,
    relationshipId: string,
    displayName: string,
  ) => void;
  onEditPlan?: (target: PlanEditorTarget) => void;
};


type RosterStatus = {
  label: string;
  tone: "critical" | "attention" | "positive" | "info" | "neutral";
};
type RosterSignal = { key: string; icon: GlyphName; label: string };

/** The one status on the right of the card, and what waits, on the line below it. */
export function rowState(item: ClientDirectoryItem): {
  status: RosterStatus | null;
  signals: RosterSignal[];
} {
  if (isEndedClient(item)) {
    return { status: { label: "Ended", tone: "neutral" }, signals: [] };
  }
  if (item.status === "invited") {
    // The line under the name already says the invite is pending.
    return { status: { label: "Invited", tone: "neutral" }, signals: [] };
  }
  if (
    item.status === "onboarding_pending" ||
    item.status === "onboarding_submitted"
  ) {
    return { status: { label: "Onboarding", tone: "info" }, signals: [] };
  }

  const summary = item.attention;
  // Noted (acknowledged) items only, none open: the "Reviewed" status.
  const reviewed =
    summary != null && summary.needsYouCount === 0 && summary.notedCount > 0;
  const mostSevere = summary?.mostSevere ?? null;
  const signals: RosterSignal[] = [];

  let status: RosterStatus | null = null;
  if (reviewed) {
    status = { label: "Reviewed", tone: "neutral" };
  } else if (mostSevere === "critical") {
    status = { label: "Needs attention", tone: "critical" };
  } else if (
    summary?.hasOpenMissed ||
    item.adherenceState === "needs_attention"
  ) {
    status = { label: "Needs attention", tone: "attention" };
  } else if (item.adherenceState === "on_track") {
    status = { label: "On track", tone: "positive" };
  }
  // Paused by the trainer: reminders and automatic checks are off for this
  // client. It takes the status place unless something still needs a look.
  if (item.pausedAt) {
    if (status?.label === "Needs attention") {
      signals.push({ key: "paused", icon: "pause", label: "Paused" });
    } else {
      status = { label: "Paused", tone: "neutral" };
    }
  }

  if (summary?.hasOpenAsk) {
    signals.push({ key: "ask", icon: "message", label: "Asked you" });
  }
  if (summary?.hasOpenOffPlan) {
    signals.push({ key: "off", icon: "meal", label: "Off plan" });
  }
  const checkin = item.nextCheckin?.status;
  if (checkin === "submitted") {
    signals.push({ key: "ci", icon: "calendar", label: "Check-in to review" });
  } else if (checkin === "overdue") {
    signals.push({ key: "over", icon: "calendar", label: "Check-in overdue" });
  } else if (checkin === "due") {
    signals.push({ key: "due", icon: "calendar", label: "Check-in due" });
  } else if (item.renewalState === "due" || item.renewalState === "expired") {
    signals.push({ key: "renewal", icon: "clock", label: "Renewal due" });
  }
  // Two at most, so the line stays readable on a small phone.
  return { status, signals: signals.slice(0, 2) };
}

function isOfflineError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof ApiClientError) return err.status === 0;
  return err instanceof Error && /fetch|network|offline/i.test(err.message);
}

type ClientsSnapshot = {
  /** The first page of the unfiltered roster (Z14-3); later pages are not cached. */
  items: ClientDirectoryItem[];
  nextCursor?: string | null;
  counts?: Counts;
  savedAt: string;
};

type Counts = {
  all: number;
  needs: number;
  /** Not in the API's counts: known once the whole roster has been loaded. */
  checkin: number | null;
  onboarding: number;
  invites: number;
  ended: number;
};

const EMPTY_COUNTS: Counts = {
  all: 0,
  needs: 0,
  checkin: null,
  onboarding: 0,
  invites: 0,
  ended: 0,
};

/** D-W14-26: 30 per page, the next one at half a screen from the end. */
const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_SCOPE = "Searches active, invited and ended clients.";

export function ClientsTab({
  active = true,
  returnNonce = 0,
  onOpenClient,
  onOpenClientProfile,
  initialSegment = "clients",
  onOpenAsk,
  onOpenSession,
  onEditPlan,
}: Props) {

  const styles = useStyles();
  const { api, me } = useAuth();
  const trainerZone = deviceTimeZone();
  const [segment, setSegment] = useState<Segment>(initialSegment);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [picked, setChip] = useState<ClientListFilter>("all");
  // The filters are hidden while searching, and the search covers everyone, so
  // a filter picked before it must not narrow the results.
  const chip = searchTerm.trim() ? "all" : picked;
  // Z14-3: paint the last roster at once; the first load refreshes underneath.
  const [initialSnapshot] = useState(() =>
    readTrainerCache<ClientsSnapshot>("trainer:clients"),
  );
  const [counts, setCounts] = useState<Counts>(
    initialSnapshot?.counts ?? EMPTY_COUNTS,
  );
  const countsRef = useRef(counts);
  countsRef.current = counts;
  const lastLoadedAt = useRef(0);
  const [offlineAt, setOfflineAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const searchRef = useRef<TextInput>(null);

  // The search box debounces; chips and the segment apply at once.
  useEffect(() => {
    if (query === searchTerm) return;
    const handle = setTimeout(() => setSearchTerm(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query, searchTerm]);

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const cacheEpoch = trainerCacheEpoch();
      const unfiltered = chip === "all" && searchTerm.trim().length === 0;
      try {
        const page = await api.listClients({
          ...clientListQueryForChip(chip, searchTerm),
          limit: PAGE_SIZE,
          ...(cursor ? { cursor } : {}),
        });
        for (const item of page.items) {
          if (item.relationshipId) {
            writeClientMeta(
              item.relationshipId,
              clientMetaFromDirectoryItem(item),
              cacheEpoch,
            );
          }
        }
        // Chip counts come from the facets every page carries.
        const fromFacets = page.facets ? countsFromFacets(page.facets) : null;
        if (fromFacets) {
          setCounts((prev) => ({ ...prev, ...fromFacets }));
        }
        if (cursor === null) {
          setOfflineAt(null);
          lastLoadedAt.current = Date.now();
          if (unfiltered) {
            writeTrainerCache(
              "trainer:clients",
              {
                items: page.items,
                nextCursor: page.nextCursor,
                counts: { ...countsRef.current, ...fromFacets },
                savedAt: new Date().toISOString(),
              } satisfies ClientsSnapshot,
              cacheEpoch,
            );
          }
        }
        return {
          items: applyClientListFilter(page.items, chip),
          nextCursor: page.nextCursor,
        };
      } catch (err) {
        const cached = readTrainerCache<ClientsSnapshot>("trainer:clients");
        if (cursor === null && isOfflineError(err) && cached) {
          setOfflineAt(cached.savedAt);
          return {
            items: applyClientListFilter(cached.items, chip),
            nextCursor: null,
          };
        }
        throw err;
      }
    },
    [api, chip, searchTerm],
  );

  const paged = usePagedList<ClientDirectoryItem>({
    queryKey: `${chip}|${searchTerm.trim()}`,
    fetchPage,
    getKey: (item) => item.relationshipId ?? item.invitationId ?? item.traineeDisplayName,
    initial: initialSnapshot
      ? {
          items: initialSnapshot.items,
          nextCursor: initialSnapshot.nextCursor ?? null,
        }
      : null,
    isOffline: isOfflineError,
    onError: (err, phase) => {
      if (!isOfflineError(err)) {
        reportError(phase === "first" ? "clients.load" : "clients.loadMore", err);
      }
    },
  });
  const { items, loading, refreshing } = paged;

  useRefreshWhenActive(active, lastLoadedAt, () => paged.refreshQuietly(), returnNonce);

  // The Check-in due count is not in the API's counts; it is exact once the
  // whole list is loaded, so show it only then (never a partial number).
  useEffect(() => {
    if (loading || paged.hasMore || paged.error) return;
    if (searchTerm.trim().length > 0) return;
    if (chip !== "all" && chip !== "checkin_due") return;
    const due =
      chip === "checkin_due"
        ? items.length
        : items.filter((item) => !isEndedClient(item) && isCheckinDue(item))
            .length;
    setCounts((prev) => (prev.checkin === due ? prev : { ...prev, checkin: due }));
  }, [items, loading, paged.hasMore, paged.error, chip, searchTerm]);

  useEffect(() => {
    if (searchOpen) {
      const t = setTimeout(() => searchRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [searchOpen]);

  const rows = useMemo(
    () =>
      items.map((item) => ({
        item,
        row: mapDirectoryItemToRow(item, trainerZone),
      })),
    [items, trainerZone],
  );

  const countFor = (id: ClientListFilter): number | null => {
    if (id === "all") return counts.all;
    if (id === "needs_attention") return counts.needs;
    if (id === "checkin_due") return counts.checkin;
    if (id === "onboarding") return counts.onboarding;
    if (id === "invites") return counts.invites;
    if (id === "ended") return counts.ended;
    return null;
  };

  const trainerName = me?.trainerProfile?.displayName
    ? formatPersonName(me.trainerProfile.displayName)
    : null;
  const offlineClock = offlineAt
    ? formatClockTime(offlineAt, trainerZone)
    : null;
  const eyebrow = offlineClock
    ? `As of ${offlineClock}`
    : trainerName
      ? counts.all > 0
        ? `${trainerName} · ${counts.all} active`
        : trainerName
      : counts.all > 0
        ? `${counts.all} active`
        : null;
  // A first page that failed: the old copy, only when nothing else explains it.
  const error =
    paged.error && !offlineClock ? "Couldn't load. Pull to try again." : null;

  async function copyWebLink() {
    // Dynamic import keeps expo-clipboard out of the ClientsTab module graph
    // for render tests that do not mock it.
    try {
      const { setStringAsync } = await import("expo-clipboard");
      const ok = await setStringAsync(trainerWebUrl());
      setCopied(Boolean(ok));
      if (ok) setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      reportError("clients.copy-web-link", err);
    }
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery("");
    setSearchTerm("");
  }

  if (segment === "activity") {
    const activityClients = items
      .filter((item) => item.relationshipId && !isEndedClient(item))
      .map((item) => ({
        relationshipId: item.relationshipId!,
        displayName: item.traineeDisplayName ?? "Client",
      }));
    return (
      <ActivityFeedScreen
        clients={activityClients}
        header={
          <>
            <ClientsHeader
              eyebrow="Last 7 days"
            />
            <SegmentBar segment={segment} onChange={setSegment} />
          </>
        }
        onOpenAsk={onOpenAsk}
        onOpenSession={onOpenSession}
        onEditPlan={onEditPlan}
        onOpenProfile={onOpenClientProfile}
        onOpenClient={(relationshipId, displayName) => {
          const found = items.find(
            (item) => item.relationshipId === relationshipId,
          );
          if (found) {
            onOpenClient(mapDirectoryItemToRow(found, trainerZone));
            return;
          }
          onOpenClient({
            key: `relationship:${relationshipId}`,
            kind: "relationship",
            name: displayName,
            subtitle: "",
            onboardingStatus: "coaching_ready",
            relationshipId,
            invitationId: null,
            traineeUserId: null,
            updatedAt: new Date().toISOString(),
          });
        }}
      />
    );
  }

  const header = (
    <>
      {searchOpen ? null : <ClientsHeader eyebrow={eyebrow} />}
      {searchOpen ? null : (
        <SegmentBar segment={segment} onChange={setSegment} />
      )}
      <View
        key="search"
        style={[styles.searchRow, searchOpen ? styles.searchRowOpen : null]}
      >
        <SearchField
          inputRef={searchRef}
          value={query}
          onChangeText={setQuery}
          onFocus={() => setSearchOpen(true)}
          placeholder="Search clients"
          style={styles.searchField}
        />
        {searchOpen ? (
          <LinkButton
            label="Cancel"
            accessibilityLabel="Cancel search"
            onPress={closeSearch}
          />
        ) : null}
      </View>

      {searchOpen ? null : (
        <FilterRow
          options={FILTERS.map(({ id, label }) => {
            const count = countFor(id);
            return {
              id,
              label: count == null ? label : `${label} ${count}`,
              testID: `clients-filter-${id}`,
            };
          })}
          value={picked}
          onChange={setChip}
        />
      )}

      {offlineAt ? (
        <OfflineNote
          text={`You're offline. Showing clients from ${offlineClock}.`}
        />
      ) : null}
      {error ? <ErrorBanner message={error} /> : null}
      <UpdatingLine visible={paged.updating && !refreshing && !offlineClock} />

      {searchOpen && !loading && rows.length > 0 ? (
        <Text variant="caption" style={styles.resultLabel}>
          {`${rows.length}${paged.hasMore ? "+" : ""} ${rows.length === 1 && !paged.hasMore ? "client" : "clients"}`}
        </Text>
      ) : null}
    </>
  );

  const filtered = searchTerm.trim().length > 0 || chip !== "all" || searchOpen;
  const empty = loading && rows.length === 0 ? (
    <LoadingSkeleton />
  ) : !loading && rows.length === 0 && !error ? (
    filtered ? (
      <StateHero
        icon={
          searchTerm.trim() || searchOpen
            ? "search"
            : chip === "invites"
              ? "mail"
              : "people"
        }
        title={
          searchTerm.trim()
            ? "No clients match."
            : chip === "invites"
              ? "No pending invites."
              : chip === "ended"
                ? "No ended clients."
                : "No clients match."
        }
        body={searchTerm.trim() ? SEARCH_SCOPE : undefined}
        style={styles.state}
      />
    ) : (
      <EmptyState copied={copied} onCopy={() => void copyWebLink()} />
    )
  ) : null;

  const listFooter = (
    <>
      <PagedListFooter
        loadingMore={paged.loadingMore}
        failure={paged.moreError}
        onRetry={paged.retryMore}
      />
      {searchOpen && searchTerm.trim() && rows.length > 0 ? (
        <Text variant="caption" style={styles.endedNote}>
          {SEARCH_SCOPE}
        </Text>
      ) : null}
      {chip === "ended" && rows.length > 0 && !paged.hasMore ? (
        <Text variant="caption" style={styles.endedNote}>
          Ended clients are read only. Reactivate from a client’s page.
        </Text>
      ) : null}
      {chip === "invites" && rows.length > 0 && !paged.hasMore ? (
        <Text variant="caption" style={styles.endedNote}>
          Invite new clients on FitBud web.
        </Text>
      ) : null}
    </>
  );

  return (
    <ListScreen
      v3
      title="Clients"
      data={rows}
      keyExtractor={(entry) => entry.row.key}
      header={header}
      empty={empty}
      listFooter={listFooter}
      refreshing={refreshing}
      onRefresh={paged.refresh}
      onEndReached={paged.loadMore}
      renderItem={({ item: { item, row } }) => (
        <ClientCard item={item} row={row} onOpen={onOpenClient} />
      )}
    />
  );
}

function ClientCard({
  item,
  row,
  onOpen,
}: {
  item: ClientDirectoryItem;
  row: ClientDirectoryRow;
  onOpen: (row: ClientDirectoryRow) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { status, signals } = rowState(item);
  const quiet = isEndedClient(item) || item.status === "invited";
  // Invites without a relationship are not tappable into overview.
  const canOpen = Boolean(row.relationshipId);
  const name = formatPersonName(row.name);
  const rowId = `client-row-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
  return (
    <Pressable
      testID={rowId}
      accessibilityRole={canOpen ? "button" : "text"}
      disabled={!canOpen}
      onPress={() => {
        if (canOpen) onOpen(row);
      }}
      style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
    >
      <View style={styles.rowMain}>
        <ClientAvatar
          name={row.name}
          size={38}
          tone={
            quiet
              ? { backgroundColor: colors.fill, color: colors.ink3 }
              : undefined
          }
        />
        <View style={styles.rowBody}>
          <View style={styles.nameLine}>
            <Text
              variant="bodyStrong"
              tone={quiet ? "ink2" : "ink"}
              style={styles.name}
            >
              {name}
            </Text>
            {status ? (
              <StatusChip label={status.label} tone={status.tone} />
            ) : null}
          </View>
          {row.subtitle ? (
            <Text variant="caption">{row.subtitle}</Text>
          ) : null}
        </View>
        {canOpen ? <Glyph name="next" size={18} color={colors.ink3} /> : null}
      </View>
      {signals.length > 0 ? (
        <View style={styles.rowFoot}>
          <View style={styles.signals}>
            {signals.map(({ key, icon, label }) => (
              <View key={key} style={styles.signal}>
                <Glyph name={icon} size={15} color={colors.brandInk} />
                <Text variant="caption" tone="ink2" style={styles.signalText}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
          <Text variant="caption">{formatRelative(item.updatedAt)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function ClientsHeader({ eyebrow }: { eyebrow: string | null }) {
  return <Mast plain title="Clients" subtitle={eyebrow} />;
}

function SegmentBar({
  segment,
  onChange,
}: {
  segment: Segment;
  onChange: (segment: Segment) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.segment}>
      <SegmentedControl<Segment>
        options={[
          { id: "clients", label: "Clients" },
          { id: "activity", label: "Activity" },
        ]}
        value={segment}
        onChange={onChange}
      />
    </View>
  );
}

function EmptyState({
  copied,
  onCopy,
}: {
  copied: boolean;
  onCopy: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <StateHero
      icon="people"
      title="No clients yet"
      body="Invite your first client from FitBud web. They’ll show up here once they accept."
      style={styles.state}
    >
      <Button
        label={copied ? "Copied" : "Copy web link"}
        accessibilityLabel="Copy web link"
        variant="tint"
        icon={
          <Glyph
            name={copied ? "check" : "globe"}
            size={17}
            color={colors.brandInk}
          />
        }
        onPress={onCopy}
        style={styles.copyBtn}
      />
    </StateHero>
  );
}

function LoadingSkeleton() {
  const styles = useStyles();
  return (
    <View accessibilityLabel="Loading clients">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={[styles.card, styles.rowMain]}>
          <View style={[styles.skelBlock, styles.skelAvatar]} />
          <View style={styles.skelLines}>
            <View style={[styles.skelBlock, { width: "50%", height: 14 }]} />
            <View style={[styles.skelBlock, { width: "35%", height: 11 }]} />
          </View>
          <View style={[styles.skelBlock, { width: 70, height: 24 }]} />
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  segment: { marginBottom: 12 },
  searchRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginBottom: 8,
  },
  searchRowOpen: { marginBottom: 12 },
  searchField: { flex: 1 },
  resultLabel: { marginBottom: 8, marginHorizontal: 2 },
  card: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    marginBottom: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  pressed: { opacity: 0.7 },
  rowMain: { alignItems: "center", flexDirection: "row", gap: 11 },
  rowBody: { flex: 1, gap: 1, minWidth: 0 },
  nameLine: { alignItems: "center", flexDirection: "row", gap: 8 },
  name: { flex: 1 },
  rowFoot: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    marginTop: 11,
    paddingTop: 10,
  },
  signals: { flex: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  signal: { alignItems: "center", flexDirection: "row", gap: 6 },
  signalText: { fontWeight: "600" },
  endedNote: { marginHorizontal: 2, marginTop: 4 },
  state: { paddingTop: 44 },
  copyBtn: { alignSelf: "stretch", marginTop: 18 },
  skelBlock: { backgroundColor: t.colors.skel1, borderRadius: 8 },
  skelAvatar: { borderRadius: 19, height: 38, width: 38 },
  skelLines: { flex: 1, gap: 7 },
}));
