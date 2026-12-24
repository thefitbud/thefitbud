import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Button } from "../../components/Button";
import { DarkCard } from "../../components/DarkCard";
import { Glyph } from "../../components/Glyph";
import { Text } from "../../components/Text";
import { CardRow, ListScreen, PagedListFooter } from "../../components/ListScreen";
import { StateHero } from "../../components/StateHero";
import { StatusChip } from "../../components/StatusChip";
import type { PagedFailure } from "../usePagedList";
import { ClientAvatar, ClientNameLink } from "../ClientAvatar";
import {
  emptyCopy,
  type CheckinListModel,
  type CheckinListRow,
  type CheckinListSegment,
} from "./model";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

type Paging = {
  loadingMore: boolean;
  failure: PagedFailure | null;
  onRetry: () => void;
  /** Called at half a screen from the end of the loaded rows (D-W14-26). */
  onEndReached: () => void;
};

type Props = {
  loading: boolean;
  model: CheckinListModel;
  segment: CheckinListSegment;
  onSegmentChange: (segment: CheckinListSegment) => void;
  onReview: (row: CheckinListRow) => void;
  onNudge: (row: CheckinListRow) => void;
  /** Swipe-right shortcut on To review (TM-05a / TM-06c). */
  onMarkReviewed?: (row: CheckinListRow) => void;
  /** Avatar tap: opens the client's profile (Z14-19). */
  onOpenClient?: (relationshipId: string) => void;
  /** Optional footer under the list (reminders paused, swipe hint). */
  footerHint?: string | null;
  /** Title row, banners: above the segment tabs, scrolling with the list. */
  header?: ReactNode;
  /**
   * A segment with more pages than are loaded counts "n+", never a partial
   * number presented as the total.
   */
  moreBySegment?: Partial<Record<CheckinListSegment, boolean>>;
  /** Paging footer and end-of-list callback for the open segment. */
  paging?: Paging;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Snackbar slot above the tab bar. */
  toast?: ReactNode;
  testID?: string;
};

export function CheckinsList({
  loading,
  model,
  segment,
  onSegmentChange,
  onReview,
  onNudge,
  onMarkReviewed,
  onOpenClient,
  footerHint,
  header,
  moreBySegment,
  paging,
  refreshing,
  onRefresh,
  toast,
  testID,
}: Props) {

  const rows =
    segment === "to_review"
      ? model.toReview
      : segment === "overdue"
        ? model.overdue
        : model.reviewed;
  const count = (n: number, more?: boolean) =>
    loading ? "" : ` · ${n}${more ? "+" : ""}`;
  const tabs = (
    <SegmentTabs>
      <Tab
        testID="checkins-segment-to-review"
        label={`To review${count(model.toReview.length, moreBySegment?.to_review)}`}
        selected={segment === "to_review"}
        onPress={() => onSegmentChange("to_review")}
      />
      <Tab
        testID="checkins-segment-overdue"
        label={`Overdue${count(model.overdue.length, moreBySegment?.overdue)}`}
        selected={segment === "overdue"}
        onPress={() => onSegmentChange("overdue")}
      />
      <Tab
        testID="checkins-segment-reviewed"
        label="Reviewed"
        selected={segment === "reviewed"}
        onPress={() => onSegmentChange("reviewed")}
      />
    </SegmentTabs>
  );
  // While a page loads or after one failed, more rows continue below the
  // last loaded one, so the card keeps its bottom edge open.
  const rowsContinue = Boolean(paging && (paging.loadingMore || paging.failure));
  return (
    <ListScreen
      v3
      title="Check-ins"
      testID={testID}
      data={loading ? [] : rows}
      keyExtractor={(row) => row.id}
      header={
        <>
          {header}
          {tabs}
        </>
      }
      empty={
        loading ? (
          <Skeleton />
        ) : rows.length === 0 && !rowsContinue ? (
          <Empty segment={segment} />
        ) : null
      }
      listFooter={
        <>
          {paging && !loading ? (
            <PagedListFooter
              loadingMore={paging.loadingMore}
              failure={paging.failure}
              onRetry={paging.onRetry}
            />
          ) : null}
          {!loading && footerHint ? (
            <FooterHint text={footerHint} />
          ) : !loading &&
            segment === "to_review" &&
            rows.length > 0 &&
            onMarkReviewed ? (
            <FooterHint text="Swipe right on a row to mark it reviewed." />
          ) : null}
        </>
      }
      footer={toast}
      footerVariant="toast"
      refreshing={refreshing}
      onRefresh={onRefresh}
      onEndReached={paging && !loading ? paging.onEndReached : undefined}
      renderItem={({ item: row, index }) => {
        // The one that has waited longest leads the list on its own card.
        const lead = segment === "to_review" && index === 0;
        const first = segment === "to_review" ? 1 : 0;
        if (lead) {
          return (
            <LeadRow
              row={row}
              onReview={onReview}
              onMarkReviewed={onMarkReviewed}
              onOpenClient={onOpenClient}
            />
          );
        }
        return (
        <CardRow first={index === first} last={index === rows.length - 1 && !rowsContinue}>
          {index > first ? <Divider /> : null}
          <Row
            row={row}
            segment={segment}
            onReview={onReview}
            onNudge={onNudge}
            onMarkReviewed={onMarkReviewed}
            onOpenClient={onOpenClient}
          />
        </CardRow>
        );
      }}
    />
  );
}

function SegmentTabs({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {children}
    </View>
  );
}

function Divider() {
  const styles = useStyles();
  return <View style={styles.divider} />;
}

function FooterHint({ text }: { text: string }) {
  const styles = useStyles();
  return (
    <Text variant="caption" style={styles.hint}>
      {text}
    </Text>
  );
}

function Tab({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {

  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.tab, selected ? styles.tabOn : null]}
    >
      <Text style={[styles.tabText, selected ? styles.tabTextOn : null]}>
        {label}
      </Text>
    </Pressable>
  );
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
  row: CheckinListRow;
  onReview: (row: CheckinListRow) => void;
  onMarkReviewed?: ((row: CheckinListRow) => void) | undefined;
  onOpenClient?: ((relationshipId: string) => void) | undefined;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const openClient = onOpenClient
    ? () => onOpenClient(row.item.coachingRelationshipId)
    : undefined;
  return (
    <View style={styles.lead}>
      <SwipeToReview
        onReviewed={onMarkReviewed ? () => onMarkReviewed(row) : undefined}
      >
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
              <Text variant="caption" tone="heroSub">
                {row.line}
              </Text>
            </View>
            {row.age ? (
              <Text variant="caption" tone="heroSub">
                {row.age}
              </Text>
            ) : null}
          </View>
          <Pressable
            testID="checkin-row"
            accessibilityRole="button"
            accessibilityLabel={`Review ${row.name}'s check-in`}
            onPress={() => onReview(row)}
            style={({ pressed }) => [
              styles.leadButton,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text variant="body" style={styles.leadButtonText}>
              Review check-in
            </Text>
            <Glyph name="arrow" size={20} color={colors.heroBtnFg} />
          </Pressable>
        </DarkCard>
      </SwipeToReview>
    </View>
  );
}

function Row({
  row,
  segment,
  onReview,
  onNudge,
  onMarkReviewed,
  onOpenClient,
}: {
  row: CheckinListRow;
  segment: CheckinListSegment;
  onReview: (row: CheckinListRow) => void;
  onNudge: (row: CheckinListRow) => void;
  onMarkReviewed?: ((row: CheckinListRow) => void) | undefined;
  onOpenClient?: ((relationshipId: string) => void) | undefined;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const overdue = segment === "overdue";
  const reviewed = segment === "reviewed";
  const openClient = onOpenClient
    ? () => onOpenClient(row.item.coachingRelationshipId)
    : undefined;

  const content = (
    <View style={styles.row} testID={overdue ? "checkin-row" : undefined}>
      {/* The row's button lies under its content; the avatar and name are their
          own buttons above it, so no button sits inside another on web. */}
      {overdue ? null : (
        <Pressable
          testID="checkin-row"
          accessibilityRole="button"
          accessibilityLabel={
            reviewed
              ? `Open ${row.name}'s reviewed check-in`
              : `Review ${row.name}'s check-in`
          }
          onPress={() => onReview(row)}
          style={({ pressed }) => [
            StyleSheet.absoluteFill,
            pressed ? styles.rowPressed : null,
          ]}
        />
      )}
      <ClientAvatar name={row.name} size={38} onPress={openClient} />
      <View style={[styles.body, styles.passThrough]}>
        {openClient ? (
          <ClientNameLink
            name={row.name}
            variant="bodyStrong"
            onPress={openClient}
          >
            {row.name}
          </ClientNameLink>
        ) : (
          <Text variant="bodyStrong" style={styles.untouchable}>
            {row.name}
          </Text>
        )}
        <Text variant="caption" style={styles.untouchable}>
          {/* The chip carries how late it is, so overdue rows don't repeat it. */}
          {row.age && !overdue ? `${row.line} · ${row.age}` : row.line}
        </Text>
        {overdue ? (
          <View style={styles.late}>
            <StatusChip label={row.age ?? "Overdue"} tone="attention" />
          </View>
        ) : null}
      </View>
      {reviewed ? (
        <View style={styles.untouchable}>
          <StatusChip label="Reviewed" tone="positive" />
        </View>
      ) : null}
      {overdue ? null : (
        <View style={styles.untouchable}>
          <Glyph name="next" size={18} color={colors.ink3} />
        </View>
      )}
      {overdue ? (
        <Button
          label="Remind"
          variant="tint"
          size="sm"
          accessibilityLabel={`Remind ${row.name}`}
          onPress={() => onNudge(row)}
        />
      ) : null}
    </View>
  );

  return (
    <SwipeToReview
      onReviewed={
        segment === "to_review" && onMarkReviewed
          ? () => onMarkReviewed(row)
          : undefined
      }
    >
      {content}
    </SwipeToReview>
  );
}

function Empty({ segment }: { segment: CheckinListSegment }) {
  const styles = useStyles();
  const copy = emptyCopy(segment);
  return (
    <StateHero
      icon={segment === "reviewed" ? "calendar" : "check"}
      tone={segment === "reviewed" ? "brand" : "good"}
      title={copy.title}
      body={copy.body ?? undefined}
      style={styles.empty}
    />
  );
}

/** Static blocks: motion is for state change, not for waiting. */
function Skeleton() {
  const styles = useStyles();
  return (
    <View style={styles.card} accessibilityLabel="Loading check-ins">
      <Text style={styles.srOnly}>Loading check-ins…</Text>
      {[0, 1, 2, 3].map((i) => (
        <View key={i}>
          {i > 0 ? <View style={styles.divider} /> : null}
          <View style={styles.row}>
            <View style={[styles.skelAvatar, styles.block]} />
            <View style={styles.body}>
              <View style={[styles.block, { height: 14, width: "52%" }]} />
              <View
                style={[styles.block, { height: 12, width: "80%", marginTop: 8 }]}
              />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  tabs: {
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.segment,
    flexDirection: "row",
    gap: 2,
    marginBottom: 12,
    padding: 4,
  },
  tab: {
    alignItems: "center",
    borderRadius: t.radii.segment - 3,
    flex: 1,
    justifyContent: "center",
    minHeight: 40,
    paddingHorizontal: 4,
  },
  tabOn: {
    backgroundColor: t.scheme === "dark" ? t.colors.brandTint2 : t.colors.card,
    elevation: t.scheme === "dark" ? 0 : 1,
    shadowColor: `rgb(${t.colors.sh})`,
    shadowOffset: { height: 1, width: 0 },
    shadowOpacity: t.scheme === "dark" ? 0 : 0.08,
    shadowRadius: 3,
  },
  tabText: {
    color: t.colors.ink3,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  tabTextOn: { color: t.colors.brandInk },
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
    alignItems: "center",
    backgroundColor: t.colors.card,
    flexDirection: "row",
    gap: 11,
    minHeight: 66,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  body: { flex: 1, gap: 2, minWidth: 0 },
  passThrough: { pointerEvents: "box-none" },
  untouchable: { pointerEvents: "none" },
  rowPressed: { backgroundColor: t.colors.fill },
  late: { marginTop: 5 },
  pressed: { opacity: 0.6 },
  lead: { borderRadius: t.radii.card, marginBottom: 12, overflow: "hidden" },
  leadTop: { alignItems: "center", flexDirection: "row", gap: 11 },
  leadButton: {
    alignItems: "center",
    backgroundColor: t.colors.heroBtn,
    borderRadius: t.radii.button,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  leadButtonText: { color: t.colors.heroBtnFg, fontWeight: "600" },
  hint: { marginTop: 14, textAlign: "center" },
  empty: { paddingTop: 52 },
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
