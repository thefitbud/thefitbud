import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { DarkCard } from "../../components/DarkCard";
import { Glyph, RowArrow } from "../../components/Glyph";
import { HeroButton } from "../../components/HeroCard";
import { LinkButton } from "../../components/LinkButton";
import { ListScreen } from "../../components/ListScreen";
import { TilePart } from "../../components/TilePart";
import { SectionTitle } from "../../components/Mast";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ClientAvatar, ClientNameLink } from "../ClientAvatar";
import type { PagedFailure } from "../usePagedList";
import type { CheckinListModel, CheckinRow, CheckinSection } from "./model";
import { Bone } from "../../motion/Bone";

/** How a section's list stands: what is loaded, and what is left to load. */
export type SectionState = {
  loading: boolean;
  error: PagedFailure | null;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: PagedFailure | null;
  onMore: () => void;
  onRetry: () => void;
};

type Props = {
  /** Nothing to show yet: the top of the page decides where the rest lands. */
  loading: boolean;
  model: CheckinListModel;
  sections: Record<CheckinSection, SectionState>;
  /** Sections the coach has opened past their first rows. */
  opened: ReadonlySet<CheckinSection>;
  onOpenSection: (section: CheckinSection) => void;
  onReview: (row: CheckinRow) => void;
  onNudge: (row: CheckinRow) => void;
  /** Swipe-right shortcut on a check-in to review (TM-05a / TM-06c). */
  onMarkReviewed?: (row: CheckinRow) => void;
  /** Avatar or name tap: opens the client's profile (Z14-19). */
  onOpenClient?: (relationshipId: string) => void;
  /** Title row, banners. */
  header?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Snackbar slot above the tab bar. */
  toast?: ReactNode;
  testID?: string;
};

const ORDER: readonly CheckinSection[] = ["to_review", "open", "upcoming", "reviewed"];

const TITLE: Record<CheckinSection, string> = {
  to_review: "Waiting for your reply",
  open: "Due and overdue",
  upcoming: "Coming up",
  reviewed: "Reviewed",
};

const NONE: Record<CheckinSection, string> = {
  to_review: "No check-ins waiting. Nice.",
  open: "Nothing due or overdue.",
  upcoming: "Nothing scheduled.",
  reviewed: "No reviewed check-ins yet.",
};

/** Rows a section shows before "Show all", so the next section stays in reach. */
const FIRST_ROWS = 5;

type Entry =
  | { kind: "title"; id: string; section: CheckinSection }
  | { kind: "note"; id: string; section: CheckinSection }
  | { kind: "lead"; id: string; row: CheckinRow }
  | {
      kind: "row";
      id: string;
      section: CheckinSection;
      row: CheckinRow;
      first: boolean;
      last: boolean;
    }
  | { kind: "more"; id: string; section: CheckinSection; first: boolean }
  | { kind: "hint"; id: string };

function entriesOf(
  model: CheckinListModel,
  sections: Props["sections"],
  opened: Props["opened"],
): Entry[] {
  return ORDER.flatMap((section): Entry[] => {
    const state = sections[section];
    const all = model[section];
    if (all.length === 0) {
      return state.loading
        ? []
        : [
            { kind: "title", id: `${section}-title`, section },
            { kind: "note", id: `${section}-note`, section },
          ];
    }
    const lead = section === "to_review" ? all[0]! : null;
    const rest = lead ? all.slice(1) : all;
    const rows = opened.has(section) ? rest : rest.slice(0, FIRST_ROWS);
    const more = rows.length < rest.length || state.hasMore;
    return [
      { kind: "title", id: `${section}-title`, section },
      ...(lead ? [{ kind: "lead" as const, id: lead.id, row: lead }] : []),
      ...rows.map((row, index) => ({
        kind: "row" as const,
        id: row.id,
        section,
        row,
        first: index === 0,
        last: index === rows.length - 1 && !more,
      })),
      ...(more
        ? [
            {
              kind: "more" as const,
              id: `${section}-more`,
              section,
              first: rows.length === 0,
            },
          ]
        : []),
      ...(lead ? [{ kind: "hint" as const, id: "swipe-hint" }] : []),
    ];
  });
}

/** Check-ins on one page: to review, due and overdue, coming up, reviewed. */
export function CheckinsList({
  loading,
  model,
  sections,
  opened,
  onOpenSection,
  onReview,
  onNudge,
  onMarkReviewed,
  onOpenClient,
  header,
  refreshing,
  onRefresh,
  toast,
  testID,
}: Props) {
  return (
    <ListScreen
      v3
      title="Check-ins"
      testID={testID}
      data={loading ? [] : entriesOf(model, sections, opened)}
      keyExtractor={(entry) => entry.id}
      header={header}
      empty={loading ? <Skeleton /> : null}
      // The whole page while its sections are folded.
      initialNumToRender={30}
      footer={toast}
      footerVariant="toast"
      refreshing={refreshing}
      onRefresh={onRefresh}
      renderItem={({ item: entry, index }) => {
        switch (entry.kind) {
          case "title":
            return (
              <Title
                section={entry.section}
                count={model[entry.section].length}
                hasMore={sections[entry.section].hasMore}
                first={index === 0}
              />
            );
          case "note":
            return <Note section={entry.section} state={sections[entry.section]} />;
          case "lead":
            return (
              <LeadRow
                row={entry.row}
                onReview={onReview}
                onMarkReviewed={onMarkReviewed}
                onOpenClient={onOpenClient}
              />
            );
          case "more":
            return (
              <More
                section={entry.section}
                state={sections[entry.section]}
                hidden={!opened.has(entry.section)}
                total={model[entry.section].length}
                first={entry.first}
                onOpen={() => onOpenSection(entry.section)}
              />
            );
          case "hint":
            return onMarkReviewed ? <SwipeHint /> : null;
          case "row":
            return (
              <TilePart first={entry.first} last={entry.last}>
                {entry.first ? null : <Divider />}
                <Row
                  row={entry.row}
                  section={entry.section}
                  onReview={onReview}
                  onNudge={onNudge}
                  onMarkReviewed={onMarkReviewed}
                  onOpenClient={onOpenClient}
                />
              </TilePart>
            );
        }
      }}
    />
  );
}

function Title({
  section,
  count,
  hasMore,
  first,
}: {
  section: CheckinSection;
  count: number;
  hasMore: boolean;
  first: boolean;
}) {
  const styles = useStyles();
  return (
    <View testID={`checkins-section-${section}`}>
      <SectionTitle
        title={TITLE[section]}
        // Never a partial number shown as the total.
        right={count > 0 ? `${count}${hasMore ? "+" : ""}` : undefined}
        first={first}
        style={first ? undefined : styles.title}
      />
    </View>
  );
}

function Note({ section, state }: { section: CheckinSection; state: SectionState }) {
  const { colors } = useTheme();
  const styles = useStyles();
  if (state.error) {
    return (
      <Card style={styles.note}>
        <Text variant="body" tone="ink2" style={styles.noteText}>
          {state.error === "offline" ? "Reconnect to see these." : "Couldn’t load these."}
        </Text>
        <LinkButton
          label="Try again"
          accessibilityLabel={`Try again, ${TITLE[section]}`}
          onPress={state.onRetry}
        />
      </Card>
    );
  }
  return (
    <Card style={styles.note}>
      {section === "to_review" ? (
        <Glyph name="check" size={18} color={colors.done} />
      ) : null}
      <Text variant="body" tone="ink2" style={styles.noteText}>
        {NONE[section]}
      </Text>
    </Card>
  );
}

function More({
  section,
  state,
  hidden,
  total,
  first,
  onOpen,
}: {
  section: CheckinSection;
  state: SectionState;
  /** Loaded rows are still folded away. */
  hidden: boolean;
  total: number;
  first: boolean;
  onOpen: () => void;
}) {
  const styles = useStyles();
  const label = state.moreError
    ? state.moreError === "offline"
      ? "You’re offline. Try again"
      : "Couldn’t load more. Try again"
    : hidden && !state.hasMore
      ? `Show all ${total}`
      : "Show more";
  return (
    <TilePart first={first} last>
      {first ? null : <Divider />}
      <View style={styles.more}>
        <Button
          label={label}
          accessibilityLabel={`${label}, ${TITLE[section]}`}
          testID={`checkins-more-${section}`}
          variant="text"
          loading={state.loadingMore}
          onPress={hidden ? onOpen : state.moreError ? state.onRetry : state.onMore}
        />
      </View>
    </TilePart>
  );
}

function SwipeHint() {
  const styles = useStyles();
  return (
    <Text variant="caption" style={styles.hint}>
      Swipe right on a check-in to mark it reviewed.
    </Text>
  );
}

function Divider() {
  const styles = useStyles();
  return <View style={styles.divider} />;
}

/** The swipe that marks a check-in reviewed; the same row without it elsewhere. */
function SwipeToReview({
  onReviewed,
  children,
}: {
  onReviewed?: (() => void) | undefined;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  if (!onReviewed) return <>{children}</>;
  return (
    <Swipeable
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={() => (
        <View style={styles.swipeDone}>
          <Glyph name="check" color={colors.onSolid} size={22} />
          <Text variant="bodyStrong" tone="onSolid">
            Reviewed
          </Text>
        </View>
      )}
      onSwipeableOpen={(direction) => {
        if (direction === "left") onReviewed();
      }}
    >
      {children}
    </Swipeable>
  );
}

function LeadRow({
  row,
  onReview,
  onMarkReviewed,
  onOpenClient,
}: {
  row: CheckinRow;
  onReview: (row: CheckinRow) => void;
  onMarkReviewed?: ((row: CheckinRow) => void) | undefined;
  onOpenClient?: ((relationshipId: string) => void) | undefined;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const openClient = onOpenClient ? () => onOpenClient(row.relationshipId) : undefined;
  return (
    <View style={styles.lead}>
      <SwipeToReview onReviewed={onMarkReviewed ? () => onMarkReviewed(row) : undefined}>
        <DarkCard>
          <View style={styles.leadTop}>
            <ClientAvatar name={row.name} size={38} onPress={openClient} />
            <View style={styles.body}>
              <ClientNameLink
                name={row.name}
                variant="headline"
                style={{ color: colors.heroFg }}
                onPress={openClient}
              >
                {row.name}
              </ClientNameLink>
            </View>
            {row.age ? (
              <Text variant="caption" tone="heroSub">
                {row.age}
              </Text>
            ) : null}
          </View>
          <Text variant="body" tone="heroFg" numberOfLines={4} style={styles.quote}>
            {row.line}
          </Text>
          <HeroButton
            testID="checkin-row"
            label="Review check-in"
            accessibilityLabel={`Review ${row.name}'s check-in`}
            onPress={() => onReview(row)}
          />
        </DarkCard>
      </SwipeToReview>
    </View>
  );
}

function Row({
  row,
  section,
  onReview,
  onNudge,
  onMarkReviewed,
  onOpenClient,
}: {
  row: CheckinRow;
  section: CheckinSection;
  onReview: (row: CheckinRow) => void;
  onNudge: (row: CheckinRow) => void;
  onMarkReviewed?: ((row: CheckinRow) => void) | undefined;
  onOpenClient?: ((relationshipId: string) => void) | undefined;
}) {
  const styles = useStyles();
  const openClient = onOpenClient ? () => onOpenClient(row.relationshipId) : undefined;
  // Nothing was sent yet in the two middle sections: there is no check-in to open.
  const sent = section === "to_review" || section === "reviewed";
  const openRow = sent ? () => onReview(row) : openClient;
  const late = section === "open" ? row.age : null;

  return (
    <SwipeToReview
      onReviewed={
        section === "to_review" && onMarkReviewed ? () => onMarkReviewed(row) : undefined
      }
    >
      <View style={styles.row} testID={sent ? undefined : "checkin-waiting-row"}>
        {/* The row's button lies under its content; the avatar and name are their
            own buttons above it, so no button sits inside another on web. */}
        {openRow && section !== "open" ? (
          <Pressable
            testID={sent ? "checkin-row" : undefined}
            accessibilityRole="button"
            accessibilityLabel={
              section === "to_review"
                ? `Review ${row.name}'s check-in`
                : section === "reviewed"
                  ? `Open ${row.name}'s reviewed check-in`
                  : `Open ${row.name}, ${row.line}`
            }
            onPress={openRow}
            style={({ pressed }) => [
              StyleSheet.absoluteFill,
              pressed ? styles.rowPressed : null,
            ]}
          />
        ) : null}
        <ClientAvatar name={row.name} size={38} onPress={openClient} />
        <View style={[styles.body, styles.passThrough]}>
          <View style={[styles.nameLine, styles.passThrough]}>
            <View style={[styles.name, styles.passThrough]}>
              {openClient ? (
                <ClientNameLink name={row.name} variant="bodyStrong" onPress={openClient}>
                  {row.name}
                </ClientNameLink>
              ) : (
                <Text variant="bodyStrong" style={styles.untouchable}>
                  {row.name}
                </Text>
              )}
            </View>
            {row.age && !late ? (
              <Text variant="caption" style={styles.untouchable}>
                {row.age}
              </Text>
            ) : null}
          </View>
          <Text variant="caption" numberOfLines={2} style={styles.untouchable}>
            {row.line}
          </Text>
          {late ? (
            <View style={styles.late}>
              <StatusChip label={late} tone="attention" />
            </View>
          ) : null}
        </View>
        {section === "open" ? (
          <Button
            label="Remind"
            variant="tint"
            size="sm"
            accessibilityLabel={`Remind ${row.name}`}
            onPress={() => onNudge(row)}
          />
        ) : (
          <View style={styles.untouchable}>
            <RowArrow />
          </View>
        )}
      </View>
    </SwipeToReview>
  );
}

/** The first page of rows while it loads. */
function Skeleton() {
  const styles = useStyles();
  return (
    <View style={styles.card} accessibilityLabel="Loading check-ins">
      <Text style={styles.srOnly}>Loading check-ins…</Text>
      {[0, 1, 2, 3].map((i) => (
        <View key={i}>
          {i > 0 ? <View style={styles.divider} /> : null}
          <View style={styles.row}>
            <Bone style={[styles.skelAvatar, styles.block]} />
            <View style={styles.body}>
              <Bone style={[styles.block, { height: 14, width: "52%" }]} />
              <Bone style={[styles.block, { height: 12, width: "80%", marginTop: 8 }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  title: { marginTop: t.layout.section },
  note: { alignItems: "center", flexDirection: "row", gap: 9, minHeight: 58 },
  noteText: { flex: 1 },
  hint: { marginTop: 10, textAlign: "center" },
  more: { alignItems: "center", paddingVertical: 2 },
  card: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
  },
  divider: { backgroundColor: t.colors.line, height: 1, marginHorizontal: t.layout.tileInset },
  row: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    flexDirection: "row",
    gap: 11,
    minHeight: 66,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 12,
  },
  body: { flex: 1, gap: 2, minWidth: 0 },
  nameLine: { alignItems: "center", flexDirection: "row", gap: 8 },
  name: { flex: 1, minWidth: 0 },
  passThrough: { pointerEvents: "box-none" },
  untouchable: { pointerEvents: "none" },
  rowPressed: { backgroundColor: t.colors.fill },
  late: { marginTop: 5 },
  lead: { borderRadius: t.radii.card, marginBottom: t.layout.list, overflow: "hidden" },
  leadTop: { alignItems: "center", flexDirection: "row", gap: 11 },
  quote: { marginTop: 12 },
  block: { backgroundColor: t.colors.skel1, borderRadius: 8 },
  skelAvatar: { borderRadius: 19, height: 38, width: 38 },
  srOnly: { height: 1, overflow: "hidden", position: "absolute", width: 1 },
  swipeDone: {
    alignItems: "center",
    backgroundColor: t.colors.tickDone,
    flexDirection: "row",
    gap: 8,
    justifyContent: "flex-start",
    paddingHorizontal: 16,
  },
}));
