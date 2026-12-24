import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Pressable, View } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { isEndedClient } from "./clients";
import { deviceTimeZone, formatLocalDate, formatPersonName } from "@fitbud/core";
import type { ColorTokens } from "@fitbud/ui-mobile";
import { stage1Api } from "../lib/stage1Api";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { Button } from "../components/Button";
import { FilterRow } from "../components/FilterRow";
import { Glyph, type GlyphName } from "../components/Glyph";
import { CardRow, ListScreen, PagedListFooter } from "../components/ListScreen";
import { SectionTitle } from "../components/Mast";
import { StateHero } from "../components/StateHero";
import { ClientAvatar, ClientNameLink } from "./ClientAvatar";
import { createIdempotencyKey } from "../lib/idempotency";
import { reportError } from "../lib/reportError";
import { readTrainerCache, trainerCacheEpoch, writeTrainerCache } from "./cache";
import { UpdatingLine } from "./keptTab";
import { usePagedList } from "./usePagedList";
import { NoteSheet } from "./sheets/NoteSheet";
import { ActivityMealSheet } from "./activity/ActivityMealSheet";
import {
  ClientPickerSheet,
  type ActivityClientOption,
  type ClientSearchResult,
} from "./activity/ClientPickerSheet";
import {
  ACTIVITY_FILTERS,
  activityDayLabel,
  activitySentence,
  activityTag,
  activityTimeLine,
  emptyFilterCopy,
  firstName,
  lastSevenDaysSince,
  matchesActivityFilter,
  type ActivityEventLike,
  type ActivityFilter,
  type ActivityTagKind,
} from "./activity/model";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

type ActivityFeedEvent = Awaited<
  ReturnType<ReturnType<typeof stage1Api>["getActivityFeed"]>
>["events"][number] &
  // The hand-written `stage1Api` type predates these (it is not this task's file);
  // the contract carries them (Z14-11, Z14-33).
  Pick<
    ActivityEventLike,
    "entryId" | "mealDate" | "previousKcal" | "previousAteOut" | "unread" | "notificationId"
  >;

type ActivitySnapshot = {
  events: ActivityFeedEvent[];
  nextCursor: string | null;
  savedAt: string;
};

function activityCacheKey(relationshipId: string | null | undefined): string {
  return `trainer:activity:${relationshipId ?? "all"}`;
}

type Props = {
  /** Optional fixed relationship (client workspace activity). */
  relationshipId?: string;
  clients?: ActivityClientOption[];
  /** Title row and segment bar of the Clients tab, scrolling with the feed. */
  header?: ReactNode;
  onOpenClient?: (relationshipId: string, displayName: string) => void;
  /** Avatar tap: opens the client's profile on top of this screen (Z14-19). */
  onOpenProfile?: (relationshipId: string) => void;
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
};

/** D-W14-26: 30 per page, the next one at half a screen from the end. */
const PAGE_SIZE = 30;
/** With a filter on, keep paging until this many rows match (or the end). */
const MIN_FILTERED_ROWS = 8;

function isOfflineError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof ApiClientError) return err.status === 0;
  return false;
}

type DaySection = { day: string; data: ActivityFeedEvent[] };

export function ActivityFeedScreen({
  relationshipId: lockedRid,
  clients = [],
  header,
  onOpenClient,
  onOpenProfile,
  onOpenAsk,
  onOpenSession,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const s1 = stage1Api(api);
  const zone = deviceTimeZone();
  const today = formatLocalDate(new Date(), zone);
  // Z14-3: paint the last first page at once, refresh underneath.
  const [initialSnapshot] = useState(() =>
    readTrainerCache<ActivitySnapshot>(activityCacheKey(lockedRid)),
  );
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [clientFilter, setClientFilter] = useState<ActivityClientOption | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mealEvent, setMealEvent] = useState<ActivityEventLike | null>(null);
  const [noteFor, setNoteFor] = useState<{
    relationshipId: string;
    displayName: string;
  } | null>(null);
  // Z14-33: entries whose dot the trainer has cleared by opening them.
  const [seenEntries, setSeenEntries] = useState<ReadonlySet<string>>(new Set());
  const [noteActing, setNoteActing] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const activeRid = lockedRid ?? clientFilter?.relationshipId;

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const cacheEpoch = trainerCacheEpoch();
      const page = await s1.getActivityFeed({
        limit: PAGE_SIZE,
        ...(cursor ? { cursor } : {}),
        rid: activeRid,
        since: lastSevenDaysSince(),
      });
      if (cursor === null) {
        writeTrainerCache(
          activityCacheKey(activeRid),
          {
            events: page.events,
            nextCursor: page.nextCursor,
            savedAt: new Date().toISOString(),
          } satisfies ActivitySnapshot,
          cacheEpoch,
        );
      }
      return { items: page.events, nextCursor: page.nextCursor };
    },
    [activeRid, s1],
  );

  const paged = usePagedList<ActivityFeedEvent>({
    queryKey: activeRid ?? "all",
    fetchPage,
    getKey: (event) => event.id,
    initial: initialSnapshot
      ? {
          items: initialSnapshot.events,
          nextCursor: initialSnapshot.nextCursor,
        }
      : null,
    isOffline: isOfflineError,
    onError: (err, phase) => {
      if (phase === "first") {
        setLoadError(
          userFacingMessage(err, { fallback: "Could not load activity." }),
        );
      }
      if (!isOfflineError(err)) reportError("activity.load", err);
    },
  });
  const { items: events, loading, refreshing } = paged;
  const shownError = paged.error ? loadError : null;

  const filtered = useMemo(
    () => events.filter((event) => matchesActivityFilter(event, filter)),
    [events, filter],
  );

  // A filter narrows what is loaded; keep paging so a quiet filter still
  // fills the screen (each cursor is asked for once).
  const { hasMore, loadingMore, moreError, loadMore } = paged;
  useEffect(() => {
    if (filter === "all" || loading) return;
    if (filtered.length >= MIN_FILTERED_ROWS || !hasMore) return;
    if (loadingMore || moreError) return;
    loadMore();
  }, [filter, loading, filtered.length, hasMore, loadingMore, moreError, loadMore]);

  const sections = useMemo<DaySection[]>(() => {
    const map = new Map<string, ActivityFeedEvent[]>();
    for (const event of filtered) {
      const day = event.occurredAt.slice(0, 10);
      const bucket = map.get(day) ?? [];
      bucket.push(event);
      map.set(day, bucket);
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([day, data]) => ({ day, data }));
  }, [filtered]);

  const empty = emptyFilterCopy({
    filter,
    clientFirstName: clientFilter
      ? firstName(clientFilter.displayName)
      : null,
  });

  async function saveNote(input: { body: string; visibility: "private" | "client" }) {
    if (!noteFor) return;
    setNoteActing(true);
    setNoteError(null);
    try {
      await api.createTrainerNote(
        noteFor.relationshipId,
        {
          body: input.body,
          visibility: input.visibility,
        },
        createIdempotencyKey(),
      );
      setNoteFor(null);
    } catch (err) {
      if (!(err instanceof ApiClientError)) reportError("activity.note", err);
      setNoteError(
        userFacingMessage(err, {
          fallback: "Couldn't save the note. Try again.",
        }),
      );
    } finally {
      setNoteActing(false);
    }
  }

  // Z14-33: the picker searches every client on the server, first page only.
  const searchClients = useCallback(
    async (q: string): Promise<ClientSearchResult> => {
      try {
        const page = await api.listClients({ q, limit: 20 });
        return {
          kind: "ok",
          clients: page.items
            .filter((item) => item.relationshipId && !isEndedClient(item))
            .map((item) => ({
              relationshipId: item.relationshipId!,
              displayName: item.traineeDisplayName ?? "Client",
            })),
        };
      } catch (err) {
        if (isOfflineError(err)) return { kind: "offline" };
        reportError("activity.clientSearch", err);
        return { kind: "error" };
      }
    },
    [api],
  );

  function openEvent(event: ActivityFeedEvent) {
    const type = event.type.toLowerCase();
    const name = event.traineeDisplayName ?? "Client";
    if (event.unread && event.entryId) {
      const entryId = event.entryId;
      setSeenEntries((prev) => new Set(prev).add(entryId));
      if (event.notificationId) {
        // The dot is already cleared; a failure only leaves the inbox row unread.
        void s1.markNotificationRead(event.notificationId).catch((err: unknown) => {
          if (!isOfflineError(err)) reportError("activity.markRead", err);
        });
      }
    }
    if (type.includes("meal")) {
      setMealEvent(event);
      return;
    }
    if (type.includes("workout") && onOpenSession) {
      const executionId = event.id.startsWith("workout:")
        ? event.id.slice("workout:".length)
        : null;
      if (executionId) {
        onOpenSession(executionId, event.relationshipId, name);
        return;
      }
    }
    if (
      (type.includes("ask") || type.includes("coach_ask")) &&
      onOpenAsk
    ) {
      const askId = event.id.startsWith("ask:")
        ? event.id.slice("ask:".length)
        : null;
      if (askId) {
        onOpenAsk(askId, event.relationshipId, name);
        return;
      }
    }
    onOpenClient?.(event.relationshipId, name);
  }

  const listHeader = (
    <>
      {header}
      {shownError ? <ErrorBanner message={shownError} /> : null}
      {lockedRid ? null : (
        <View style={styles.scope}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter by client"
            onPress={() => setPickerOpen(true)}
            style={({ pressed }) => [
              styles.scopeOpen,
              pressed ? styles.pressed : null,
            ]}
          >
            <Glyph name="people" size={18} color={colors.brandInk} />
            <Text variant="body" style={styles.scopeText}>
              {clientFilter
                ? formatPersonName(clientFilter.displayName)
                : "All clients"}
            </Text>
            {clientFilter ? null : (
              <Glyph name="down" size={18} color={colors.ink3} />
            )}
          </Pressable>
          {clientFilter ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear client filter"
              onPress={() => setClientFilter(null)}
              style={({ pressed }) => [
                styles.scopeClear,
                pressed ? styles.pressed : null,
              ]}
            >
              <Glyph name="close" size={18} color={colors.ink2} />
            </Pressable>
          ) : null}
        </View>
      )}
      <FilterRow
        options={ACTIVITY_FILTERS}
        value={filter}
        onChange={setFilter}
      />
      <UpdatingLine visible={paged.updating && !refreshing} />
    </>
  );

  const emptyState =
    loading && events.length === 0 ? (
      <View style={styles.card} accessibilityLabel="Loading activity">
        {[0, 1, 2, 3].map((i) => (
          <View key={i}>
            {i > 0 ? <View style={styles.divider} /> : null}
            <View style={styles.row}>
              <View style={[styles.block, styles.skelAvatar]} />
              <View style={styles.skelLines}>
                <View style={[styles.block, { height: 14, width: "74%" }]} />
                <View style={[styles.block, { height: 12, width: "42%" }]} />
              </View>
            </View>
          </View>
        ))}
      </View>
    ) : filtered.length === 0 && !hasMore ? (
      <StateHero
        icon="clock"
        title={empty.title}
        body={empty.body ?? undefined}
        style={styles.state}
      >
        {filter !== "all" || clientFilter ? (
          <Button
            label="Clear filters"
            variant="tint"
            onPress={() => {
              setFilter("all");
              setClientFilter(null);
            }}
            style={styles.clear}
          />
        ) : null}
      </StateHero>
    ) : null;

  return (
    <>
      <ListScreen<ActivityFeedEvent, { day: string }>
        v3
        title="Activity"
        sections={sections}
        keyExtractor={(event) => event.id}
        header={listHeader}
        empty={emptyState}
        listFooter={
          <PagedListFooter
            loadingMore={loadingMore}
            failure={moreError}
            onRetry={paged.retryMore}
          />
        }
        refreshing={refreshing}
        onRefresh={paged.refresh}
        onEndReached={loadMore}
        renderSectionHeader={({ section }) => (
          <View style={styles.dayHeader}>
            <SectionTitle title={activityDayLabel(section.day, today)} first />
          </View>
        )}
        renderItem={({ item: event, index, section }) => (
          <CardRow
            first={index === 0}
            last={index === section.data.length - 1}
          >
            {index > 0 ? <View style={styles.divider} /> : null}
            <EventRow
              event={event}
              unread={
                event.unread === true &&
                !(event.entryId && seenEntries.has(event.entryId))
              }
              onPress={() => openEvent(event)}
              onOpenProfile={
                onOpenProfile
                  ? () => onOpenProfile(event.relationshipId)
                  : undefined
              }
            />
          </CardRow>
        )}
      />

      <ClientPickerSheet
        visible={pickerOpen}
        clients={clients}
        onSearch={lockedRid ? undefined : searchClients}
        selectedId={clientFilter?.relationshipId ?? null}
        onSelect={setClientFilter}
        onDismiss={() => setPickerOpen(false)}
      />

      <ActivityMealSheet
        visible={mealEvent != null}
        event={mealEvent}
        api={api}
        zone={zone}
        onDismiss={() => setMealEvent(null)}
        onOpenClient={() => {
          if (!mealEvent) return;
          const rid = mealEvent.relationshipId;
          const name = mealEvent.traineeDisplayName ?? "Client";
          setMealEvent(null);
          onOpenClient?.(rid, name);
        }}
        onAddNote={() => {
          if (!mealEvent) return;
          setNoteFor({
            relationshipId: mealEvent.relationshipId,
            displayName: mealEvent.traineeDisplayName ?? "Client",
          });
          setMealEvent(null);
        }}
      />

      <NoteSheet
        visible={noteFor != null}
        traineeDisplayName={noteFor?.displayName ?? "Client"}
        acting={noteActing}
        errorMessage={noteError}
        onDismiss={() => {
          setNoteFor(null);
          setNoteError(null);
        }}
        onSave={(input) => void saveNote(input)}
      />
    </>
  );
}

function EventRow({
  event,
  unread,
  onPress,
  onOpenProfile,
}: {
  event: ActivityFeedEvent;
  unread: boolean;
  onPress: () => void;
  onOpenProfile?: (() => void) | undefined;
}) {
  const styles = useStyles();
  const name = formatPersonName(event.traineeDisplayName ?? "Client");
  const tag = activityTag(event);
  return (
    <View style={styles.row}>
      <ClientAvatar name={name} size={38} onPress={onOpenProfile} />
      <View style={styles.body}>
        {onOpenProfile ? (
          // Z14-33: the name is its own link above the sentence, a sibling of
          // the event button (no button inside a button on web).
          <ClientNameLink
            name={name}
            variant="bodyStrong"
            onPress={onOpenProfile}
          >
            {firstName(name)}
          </ClientNameLink>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => (pressed ? styles.pressed : null)}
        >
          <Text variant="body" tone="ink2">
            {onOpenProfile ? null : (
              <Text variant="bodyStrong">{`${firstName(name)} · `}</Text>
            )}
            {activitySentence(event)}
          </Text>
          <View style={styles.foot}>
            <ActivityTag kind={tag.kind} label={tag.label} />
            <Text variant="caption" style={styles.time}>
              {activityTimeLine(event)}
            </Text>
          </View>
        </Pressable>
      </View>
      {unread ? (
        <View
          testID="activity-unread-dot"
          accessibilityLabel="Unread"
          style={styles.unreadDot}
        />
      ) : null}
    </View>
  );
}

export function ActivityTag({
  kind,
  label,
}: {
  kind: ActivityTagKind;
  label: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const tone = tagTone(kind, colors);
  return (
    <View style={[styles.tag, { backgroundColor: tone.bg }]}>
      <Glyph name={tone.icon} color={tone.fg} size={13} />
      <Text style={[styles.tagText, { color: tone.fg }]}>{label}</Text>
    </View>
  );
}

function tagTone(
  kind: ActivityTagKind,
  c: ColorTokens,
): { bg: string; fg: string; icon: GlyphName } {
  const quiet = { bg: c.fill, fg: c.ink2 };
  switch (kind) {
    case "new_best":
      return { bg: c.prTint, fg: c.pr, icon: "trophy" };
    case "ate_out":
      return { bg: c.warnTint, fg: c.warn, icon: "meal" };
    case "as_planned":
      return { bg: c.doneTint, fg: c.done, icon: "meal" };
    case "checkin":
      return { bg: c.infoTint, fg: c.info, icon: "calendar" };
    case "ask":
      return { bg: c.brandTint, fg: c.brandInk, icon: "message" };
    case "changed":
    case "change":
      return { ...quiet, icon: "swap" };
    case "edited":
      return { ...quiet, icon: "edit" };
    case "removed":
      return { ...quiet, icon: "trash" };
    case "note_seen":
      return { ...quiet, icon: "note" };
    default:
      return { ...quiet, icon: "check" };
  }
}

const useStyles = createThemedStyles((t) => ({
  scope: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line2,
    borderRadius: t.radii.button,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 8,
    minHeight: 48,
  },
  scopeOpen: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 9,
    minHeight: 46,
    paddingHorizontal: 13,
  },
  scopeText: { flex: 1, fontWeight: "600" },
  scopeClear: {
    alignItems: "center",
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  pressed: { opacity: 0.6 },
  dayHeader: { backgroundColor: t.colors.bg, paddingTop: 10 },
  card: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    overflow: "hidden",
  },
  divider: {
    backgroundColor: t.colors.line,
    height: 1,
    marginHorizontal: 13,
  },
  row: {
    flexDirection: "row",
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  body: { flex: 1, minWidth: 0 },
  unreadDot: {
    backgroundColor: t.colors.coral,
    borderRadius: 4,
    height: 8,
    marginTop: 7,
    width: 8,
  },
  foot: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 7,
  },
  tag: {
    alignItems: "center",
    borderRadius: t.radii.tag,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tagText: { fontSize: 12, fontWeight: "600", lineHeight: 17 },
  time: { flex: 1 },
  state: { paddingTop: 44 },
  clear: { alignSelf: "stretch", marginTop: 18 },
  block: { backgroundColor: t.colors.skel1, borderRadius: 8 },
  skelAvatar: { borderRadius: 19, height: 38, width: 38 },
  skelLines: { flex: 1, gap: 8, paddingVertical: 2 },
}));
