import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import type {
  AttentionGroupsResponse,
  ExceptionDetail,
} from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { BottomSheet } from "../components/BottomSheet";
import { Button } from "../components/Button";
import { FactList } from "../components/FactList";
import { IconButton } from "../components/IconTile";
import { ListSkeleton } from "../components/ListSkeleton";
import { StateHero } from "../components/StateHero";
import { Text } from "../components/Text";
import { plannedRowsFromAssignment } from "../lib/plannedMealItems";
import { createThemedStyles } from "../providers/ThemeProvider";
import { ReviewActions } from "./review/ReviewActions";
import { ReviewCard } from "./review/ReviewCard";
import { ItemStepper, ReviewIdentity } from "./review/ReviewHeader";
import {
  buildReviewSheetCardModel,
  coachingWeekNumber,
  reviewSheetCardTitle,
  reviewSheetClientSubtitle,
  type ReviewSheetCardModel,
} from "./reviewSheetContent";
import {
  REVIEW_SHEET_BACK_LABEL,
  canGoNextReviewSheet,
  canGoPrevReviewSheet,
  reviewSheetAllResolvedTitle,
  reviewSheetSummaryLine,
  reviewSheetAllReviewed,
  reviewSheetDashStates,
  reviewSheetFooterMode,
  reviewSheetItemDate,
  reviewSheetItemOutcome,
  reviewSheetItemReviewed,
  reviewSheetNextClientLabel,
  reviewSheetResolvedBanner,
  reviewSheetResolvedRowLabel,
  reviewSheetStepLabel,
  type ReviewSheetDashState,
} from "./reviewSheetNav";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  trainerCacheEpoch,
  writeClientMeta,
} from "./cache";
import {
  loadReviewItem,
  prefetchReviewItem,
  readReviewItem,
  type ReviewItemBundle,
} from "./reviewItemCache";
import { canResolveSeveral } from "./sheets/bulkResolveModel";
import { isNudgeableExceptionType } from "./sheets/nudgeContent";

type AttentionGroupItem =
  AttentionGroupsResponse["groups"][number]["items"][number];

type ClientMeta = {
  goalShort: string | null;
  weekNumber: number | null;
  timeZone: string | null;
};

function metaFromCache(relationshipId: string | null): ClientMeta {
  const cached = relationshipId ? readClientMeta(relationshipId) : null;
  return {
    goalShort: cached?.goalShort ?? null,
    weekNumber: cached?.startedAt
      ? coachingWeekNumber(cached.startedAt)
      : (cached?.week ?? null),
    timeZone: cached?.timeZone ?? null,
  };
}

type Props = {
  visible: boolean;
  relationshipId: string | null;
  traineeDisplayName: string;
  items: ReadonlyArray<AttentionGroupItem>;
  index: number;
  offline?: boolean;
  acting?: boolean;
  /** Step back from the all-resolved summary onto an item (Undo). */
  browsingItem?: boolean;
  /** Marked reviewed or resolved in this session — banner reads "just now". */
  justResolvedIds?: ReadonlyArray<string>;
  /** Next Needs you client, when one remains. */
  nextClientName?: string | null;
  onChangeIndex: (next: number) => void;
  onBrowseItem: (index: number) => void;
  onShowSummary: () => void;
  onDismiss: () => void;
  /** "Noted, keep open": the existing acknowledge. */
  onNoted: (exceptionId: string) => void;
  onUndo: (exceptionId: string) => void;
  onNextClient: () => void;
  /** The FitBud reminder sheet for this item (never WhatsApp). */
  onNudge: (detail: ExceptionDetail, clientTimeZone: string | null) => void;
  /** The TM-04d resolve sheet for this item. */
  onResolve: (item: AttentionGroupItem) => void;
  /** Resolve several of this client's items at once, from this one. */
  onResolveSeveral: (item: AttentionGroupItem) => void;
  /** The note sheet for this client. */
  onAddNote: () => void;
  /** A wa.me chat with no template; the trainer sends it. */
  onWhatsApp: () => void;
  /** The client's profile (avatar and name). */
  onOpenProfile?: (() => void) | undefined;
  /** Sheets opened from this one (remind, resolve, note), stacked over it. */
  children?: ReactNode;
};

/**
 * Attention review sheet (RP-01…RP-05, D-W14-29): one client's open items
 * with Remind, Noted keep open and Resolve…, moved between only by the
 * "1 of 3" stepper. Resolved items stay on the sheet (read only) for this
 * session, then the all-done summary shows.
 * The sheet follows the system theme itself.
 */
export function ReviewSheet({
  visible,
  relationshipId,
  traineeDisplayName,
  items,
  index,
  offline = false,
  acting = false,
  browsingItem = false,
  justResolvedIds = [],
  nextClientName = null,
  onChangeIndex,
  onBrowseItem,
  onShowSummary,
  onDismiss,
  onNoted,
  onUndo,
  onNextClient,
  onNudge,
  onResolve,
  onResolveSeveral,
  onAddNote,
  onWhatsApp,
  onOpenProfile,
  children,
}: Props) {
  const { api } = useAuth();
  const styles = useStyles();
  const total = items.length;
  const item = items[index] ?? null;
  const name = formatPersonName(traineeDisplayName);
  const mode = reviewSheetFooterMode(items, index, browsingItem);
  const showSummary = mode === "all_resolved";
  const reviewedFlags = items.map((entry) =>
    reviewSheetItemReviewed(entry.status),
  );
  const allReviewed = reviewSheetAllReviewed(items);
  const returnToSummary =
    allReviewed && browsingItem && !canGoNextReviewSheet(index, total);
  const canPrev = showSummary ? total > 0 : canGoPrevReviewSheet(index);
  // The stepper is the only way between items; on the summary it has nowhere
  // further to go (Next client is its own button, RP-05).
  const canNext = showSummary
    ? false
    : canGoNextReviewSheet(index, total) || returnToSummary;
  const dashes = reviewSheetDashStates(index, total, reviewedFlags);
  const label = reviewSheetStepLabel(index, total, showSummary);
  const firstName = name.split(" ")[0] || name;
  const nextClientLabel = nextClientName
    ? reviewSheetNextClientLabel(formatPersonName(nextClientName))
    : null;
  const nextStepLabel = returnToSummary ? "Done" : "Next item";
  const itemResolved = item?.status === "resolved";
  const itemReviewed = item?.status === "acknowledged";
  const nudgeable = item ? isNudgeableExceptionType(item.type) : false;

  // Z14-3: the header paints from the per-client cache at once; the workspace
  // read below only fills what the cache lacks.
  const [clientMeta, setClientMeta] = useState<ClientMeta>(() =>
    metaFromCache(relationshipId),
  );
  const [card, setCard] = useState<ReviewSheetCardModel | null>(null);
  const [detail, setDetail] = useState<ExceptionDetail | null>(null);
  const [cardLoading, setCardLoading] = useState(false);

  useEffect(() => {
    if (!visible || !relationshipId) return;
    let cancelled = false;
    const cached = readClientMeta(relationshipId);
    setClientMeta(metaFromCache(relationshipId));
    // A full entry (it has the time zone, which only a workspace read stores)
    // needs no read: the sheet never waits on the whole workspace.
    if (cached && cached.timeZone != null) return;
    const epoch = trainerCacheEpoch();
    void (async () => {
      try {
        const workspace = await api.getClientWorkspace(relationshipId);
        writeClientMeta(
          relationshipId,
          clientMetaFromWorkspaceHeader(workspace.header),
          epoch,
        );
        if (cancelled) return;
        setClientMeta({
          goalShort: workspace.header.goalShort ?? null,
          weekNumber: coachingWeekNumber(workspace.header.startedAt),
          timeZone: workspace.header.traineeTimezone ?? null,
        });
      } catch {
        // The subtitle and clock times are context: without them the sheet
        // shows the item and its actions, and nothing claims a cause.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, relationshipId, visible]);

  const itemId = item?.id ?? null;
  useEffect(() => {
    if (!visible || !item) {
      setCard(null);
      setDetail(null);
      return;
    }
    let cancelled = false;
    const timeZone = clientMeta.timeZone ?? undefined;
    const showBundle = (bundle: ReviewItemBundle) => {
      const mealKcalSum = bundle.meal
        ? plannedRowsFromAssignment(bundle.meal).reduce(
            (sum, row) => sum + (row.kcalPreview ?? 0),
            0,
          )
        : 0;
      setDetail(bundle.detail);
      setCard(
        buildReviewSheetCardModel({
          detail: bundle.detail,
          ageMinutes: item.ageMinutes,
          workout: bundle.workout,
          meal: bundle.meal,
          mealKcal: mealKcalSum > 0 ? mealKcalSum : null,
          timeZone,
        }),
      );
      setCardLoading(false);
    };
    // A seen or prefetched item shows at once (Z14-3); a stale one refreshes
    // underneath.
    const kept = readReviewItem(item.id);
    if (kept) {
      showBundle(kept.bundle);
      if (!kept.stale) return;
    } else {
      setCardLoading(true);
      setDetail((current) => (current?.id === item.id ? current : null));
    }
    void loadReviewItem(api, item.id, (loadedDetail) => {
      // The exception is in: paint the card now; the Planned row follows.
      if (cancelled || kept) return;
      showBundle({ detail: loadedDetail, workout: null, meal: null });
    }).then((bundle) => {
      if (cancelled) return;
      if (bundle) {
        showBundle(bundle);
        return;
      }
      if (kept) return;
      // A resolved item may already be gone for this trainer; the card
      // falls back to the item's own summary.
      setDetail(null);
      const localDate =
        typeof item.details?.localDate === "string"
          ? item.details.localDate
          : null;
      setCard({
        title: reviewSheetCardTitle({
          type: item.type,
          localDate,
          summary: item.summary,
        }),
        body: null,
        planned: null,
        logged: "Nothing logged",
        reminder: null,
        localDate,
        severity: item.severity,
        ageMinutes: item.ageMinutes,
      });
      setCardLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // `item` changes identity on every list update; the fetch follows its id.
  }, [api, clientMeta.timeZone, itemId, relationshipId, visible]);

  // Prefetch the next item while this one is read, so stepping on is instant.
  const nextItemId = items[index + 1]?.id ?? null;
  useEffect(() => {
    if (!visible || !nextItemId) return;
    prefetchReviewItem(api, nextItemId);
  }, [api, nextItemId, visible]);

  const subtitle = reviewSheetClientSubtitle({
    goalShort: clientMeta.goalShort,
    weekNumber: clientMeta.weekNumber,
    openCount: items.filter((entry) => entry.status !== "resolved").length,
  });
  const actionsDisabled = offline || acting;
  const canNudgeNow =
    Boolean(detail && detail.id === item?.id) && !actionsDisabled;

  return (
    <BottomSheet visible={visible} headerless onDismiss={onDismiss}>
      <ReviewIdentity
        name={name}
        subtitle={subtitle}
        onOpenProfile={onOpenProfile}
        right={
          <IconButton
            icon="close"
            tone="brand"
            accessibilityLabel="Close"
            onPress={onDismiss}
          />
        }
      />

      <View style={styles.progress}>
        <View
          style={styles.dashes}
          accessibilityRole="progressbar"
          accessibilityValue={{
            min: 1,
            max: Math.max(total, 1),
            now: showSummary
              ? Math.max(total, 1)
              : Math.min(index + 1, Math.max(total, 1)),
          }}
          accessibilityLabel={`Progress ${label}`}
        >
          {dashes.map((state, i) => (
            <View
              key={`dash-${i}`}
              style={[styles.dash, dashStyle(styles, state)]}
              testID={`review-sheet-dash-${i}-${state}`}
            />
          ))}
        </View>
        <ItemStepper
          label={label}
          canPrev={canPrev}
          canNext={canNext}
          nextLabel={nextStepLabel}
          onPrev={() => {
            if (showSummary) onBrowseItem(index);
            else onChangeIndex(index - 1);
          }}
          onNext={() => {
            if (showSummary) onNextClient();
            else if (returnToSummary) onShowSummary();
            else onChangeIndex(index + 1);
          }}
        />
      </View>

      {item && !showSummary && card ? (
        <ReviewCard card={card} noted={itemReviewed} resolved={itemResolved} />
      ) : item && !showSummary && cardLoading ? (
        <ListSkeleton label="Loading item…" rows={2} />
      ) : null}

      {mode === "empty" ? (
        <Text variant="body" tone="ink2" style={styles.empty}>
          No open items to review.
        </Text>
      ) : null}

      {item && (mode === "actions" || mode === "resolved") ? (
        <ReviewActions
          state={itemResolved ? "resolved" : itemReviewed ? "noted" : "open"}
          firstName={firstName}
          remindable={nudgeable}
          disabled={actionsDisabled}
          acting={acting}
          stateLine={
            mode === "resolved"
              ? reviewSheetResolvedBanner(
                  reviewSheetItemOutcome(item.details),
                  justResolvedIds.includes(item.id),
                  item.status,
                )
              : null
          }
          onRemind={() => {
            if (detail && canNudgeNow) onNudge(detail, clientMeta.timeZone);
          }}
          onNoted={() => onNoted(item.id)}
          onResolve={() => onResolve(item)}
          onResolveSeveral={
            canResolveSeveral(items) ? () => onResolveSeveral(item) : undefined
          }
          onUndo={itemReviewed ? () => onUndo(item.id) : undefined}
          onAddNote={onAddNote}
          onWhatsApp={onWhatsApp}
          testIdPrefix="review-sheet"
        />
      ) : null}

      {showSummary ? (
        <View testID="review-sheet-all-resolved">
          <StateHero
            icon="check"
            tone="good"
            title={reviewSheetAllResolvedTitle(firstName)}
            body={reviewSheetSummaryLine(items)}
            style={styles.done}
          />
          <FactList
            items={items.map((entry) => ({
              title: reviewSheetItemDate(entry.details) ?? entry.summary,
              value: (
                <Text variant="body" tone="ink2" style={styles.doneOutcome}>
                  {reviewSheetResolvedRowLabel(
                    reviewSheetItemOutcome(entry.details),
                    entry.status,
                  )}
                </Text>
              ),
            }))}
          />
          <View style={styles.doneActions}>
            {nextClientLabel ? (
              <Button
                arrow
                label={nextClientLabel}
                onPress={onNextClient}
                testID="review-sheet-next-client"
              />
            ) : null}
            <Button
              label={REVIEW_SHEET_BACK_LABEL}
              variant="tint"
              onPress={onDismiss}
              testID="review-sheet-back"
            />
          </View>
        </View>
      ) : null}
      {children}
    </BottomSheet>
  );
}

function dashStyle(
  styles: ReturnType<typeof useStyles>,
  state: ReviewSheetDashState,
) {
  if (state === "on") return styles.dashOn;
  if (state === "ok") return styles.dashOk;
  if (state === "seen") return styles.dashSeen;
  return null;
}

const useStyles = createThemedStyles((t) => ({
  progress: { alignItems: "center", flexDirection: "row", gap: 14, marginVertical: -4 },
  dashes: { flex: 1, flexDirection: "row", gap: 4 },
  dash: {
    backgroundColor: t.colors.fill2,
    borderRadius: 3,
    flex: 1,
    height: 6,
  },
  dashOn: { backgroundColor: t.colors.solid },
  dashSeen: { backgroundColor: t.colors.currentEdge },
  dashOk: { backgroundColor: t.colors.tickDone },
  empty: { paddingVertical: 14, textAlign: "center" },
  done: { marginBottom: 18, marginTop: 6 },
  doneOutcome: { flexShrink: 1, textAlign: "right" },
  doneActions: { gap: 9, marginTop: 16 },
}));
