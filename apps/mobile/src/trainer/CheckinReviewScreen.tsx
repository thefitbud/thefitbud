import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { CheckinReviewContext } from "@fitbud/contracts";
import {
  canRecordCheckinReview,
  deviceTimeZone,
  formatCivilDate,
  formatClockTime,
  formatPersonName,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ErrorBanner } from "../components/ErrorBanner";
import { Glyph } from "../components/Glyph";
import { HeaderBack } from "../components/HeaderBack";
import { ListSkeleton } from "../components/ListSkeleton";
import { Mast } from "../components/Mast";
import { Notice } from "../components/Notice";
import { Screen } from "../components/Screen";
import { Snackbar } from "../components/Snackbar";
import { StatusChip } from "../components/StatusChip";
import { createIdempotencyKey } from "../lib/idempotency";
import { reportError } from "../lib/reportError";
import { NumbersCard } from "./checkinReview/NumbersCard";
import { Photos } from "./checkinReview/Photos";
import { ReplySheet } from "./checkinReview/ReplySheet";
import { WrittenCard } from "./checkinReview/WrittenCard";
import { checkinReviewRows } from "./checkinReviewRows";
import { noteForCheckin, reviewedAtLabel } from "./checkinReview/savedReview";
import { ReviewIdentity } from "./review/ReviewHeader";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  trainerCacheEpoch,
  writeClientMeta,
  type ClientMeta,
} from "./cache";
import { coachingWeekAt } from "./checkinsList/model";
import { clientStatusApi } from "./clientStatus/api";
import { NudgeSheet } from "./sheets/NudgeSheet";
import type { NudgeTarget } from "./sheets/nudgeContent";
import { openContextualWhatsApp } from "./whatsapp";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { layout } from "../components/pagePadding";

type Props = {
  checkinId: string;
  relationshipId: string;
  onBack: (relationshipId?: string) => void;
  onOpenClient: (relationshipId: string) => void;
};

/** A real display name, or "" for none: never an empty or "Client" placeholder. */
function knownPersonName(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed || trimmed.toLowerCase() === "client") return "";
  return formatPersonName(trimmed);
}

export function CheckinReviewScreen({
  checkinId,
  relationshipId,
  onBack,
  onOpenClient,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  // D-W3b-11 (b): trainer screens display in the device zone (resolver).
  const zone = deviceTimeZone();
  const [context, setContext] = useState<CheckinReviewContext | null>(null);
  // Z14-3: the header paints from the per-client cache at once.
  const [meta] = useState(() =>
    relationshipId ? readClientMeta(relationshipId) : null,
  );
  // MFX-11: no known name stays "" (never a "Client" placeholder or "?" avatar).
  const [name, setNameState] = useState(() => knownPersonName(meta?.name));
  // The name is read inside `load` through a ref, so a name that settles late
  // never changes `load`'s identity and never triggers a second fetch.
  const nameRef = useRef(name);
  const setName = useCallback((next: string) => {
    nameRef.current = next;
    setNameState(next);
  }, []);
  // An ended client's check-in is read, never answered (D-MFX1-49).
  const [ended, setEnded] = useState(() => hasEnded(meta));
  const [note, setNote] = useState("");
  const [alsoMarkReviewed, setAlsoMarkReviewed] = useState(true);
  const [replyOpen, setReplyOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [weekNumber, setWeekNumber] = useState<number | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(
    meta?.whatsappE164 ?? null,
  );
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  // Set once the review is recorded, so a retry sends only the note.
  const reviewSaved = useRef(false);
  // One key per action: a retry after a lost answer never saves it twice.
  const keys = useRef({
    mark: createIdempotencyKey(),
    review: createIdempotencyKey(),
    note: createIdempotencyKey(),
  });

  const load = useCallback(async () => {
    setError(null);
    const cacheEpoch = trainerCacheEpoch();
    try {
      // Z14-3: with the client known up front, the header read runs beside the
      // check-in read instead of after it; a full cache entry needs no read.
      const cachedMeta = relationshipId ? readClientMeta(relationshipId) : null;
      const workspaceNeeded =
        Boolean(relationshipId) && cachedMeta?.timeZone == null;
      const earlyWorkspace = workspaceNeeded
        ? api.getClientWorkspace(relationshipId).then(
            (workspace) => ({ workspace }) as const,
            (workspaceError: unknown) => ({ workspaceError }) as const,
          )
        : null;
      const result = await api.getCheckinReviewContext(checkinId);
      // A known name shows the body now; otherwise the labelled skeleton stays
      // until the name read settles, so the body never paints without a header.
      if (nameRef.current) setContext(result);
      const rid = relationshipId || result.checkin.coachingRelationshipId;
      const at = Date.parse(result.checkin.localDate + "T12:00:00Z");
      if (cachedMeta && !workspaceNeeded) {
        setName(knownPersonName(cachedMeta.name));
        setWhatsapp(cachedMeta.whatsappE164 ?? null);
        setWeekNumber(coachingWeekAt(cachedMeta.startedAt, at));
        setEnded(hasEnded(cachedMeta));
      } else if (rid) {
        const read =
          (await earlyWorkspace) ??
          (await api.getClientWorkspace(rid).then(
            (workspace) => ({ workspace }) as const,
            (workspaceError: unknown) => ({ workspaceError }) as const,
          ));
        if ("workspace" in read) {
          const header = read.workspace.header;
          const fresh = clientMetaFromWorkspaceHeader(header);
          writeClientMeta(rid, fresh, cacheEpoch);
          setEnded(hasEnded(fresh));
          setName(knownPersonName(header.traineeDisplayName));
          setWhatsapp(header.clientWhatsappE164 ?? null);
          setWeekNumber(coachingWeekAt(header.startedAt, at));
        } else {
          reportError("checkinReview.workspace", read.workspaceError);
        }
      }
      setContext(result);
      setOffline(false);
    } catch (err) {
      const network =
        err instanceof TypeError ||
        (err instanceof ApiClientError && err.status === 0) ||
        (err instanceof Error && /fetch|network|offline/i.test(err.message));
      if (network) {
        setOffline(true);
        setError(null);
      } else if (err instanceof ApiClientError && err.status === 409) {
        setError(
          nameRef.current
            ? `${nameRef.current.split(" ")[0]}'s check-in changed. Pull to reload.`
            : "This check-in changed. Pull to reload.",
        );
      } else {
        if (!(err instanceof ApiClientError))
          reportError("checkinReview.load", err);
        setError(
          userFacingMessage(err, {
            fallback: "Couldn't load. Pull to try again.",
          }),
        );
      }
    } finally {
      setLoading(false);
    }
  }, [api, checkinId, relationshipId, setName]);

  useEffect(() => {
    void load();
  }, [load]);

  const reviewed =
    Boolean(context?.checkin.review) || context?.checkin.status === "reviewed";
  const hasName = name.length > 0;
  const first = name.split(" ")[0] || "them";
  const savedNote = context
    ? noteForCheckin(context.previousNotes, checkinId)
    : null;
  const savedReview = context?.checkin.review ?? null;
  const canReview = context && !ended
    ? canRecordCheckinReview({
        recordStatus: context.checkin.recordStatus,
        hasReview: Boolean(context.checkin.review),
      })
    : false;
  const notSubmittedLine =
    context && !reviewed && context.checkin.recordStatus !== "submitted"
      ? notSubmittedText(context.checkin)
      : null;
  const rows = context
    ? checkinReviewRows({
        fields: context.pinnedForm.fields,
        answers: context.checkin.answers,
        measurements: context.measurements,
      })
    : { ratings: [], measures: [], texts: [] };

  function writeNote(value: string) {
    keys.current.review = createIdempotencyKey();
    keys.current.note = createIdempotencyKey();
    setNote(value);
  }

  function saveError(err: unknown, fallback: string): string {
    if (err instanceof ApiClientError && err.status === 409 && err.code !== "RELATIONSHIP_ENDED") {
      return `${first}'s check-in changed. Pull to reload.`;
    }
    if (!(err instanceof ApiClientError)) reportError("checkinReview.save", err);
    return userFacingMessage(err, { fallback });
  }

  async function markReviewed() {
    if (!context || reviewed || offline || !canReview) return;
    setActing(true);
    setError(null);
    try {
      await api.recordCheckinReview(
        checkinId,
        { outcome: "acknowledged", notes: null },
        keys.current.mark,
      );
      reviewSaved.current = true;
      setToast("Review saved");
      await load();
    } catch (err) {
      setError(saveError(err, "Couldn't save the review. Try again."));
    } finally {
      setActing(false);
    }
  }

  async function sendReply() {
    const body = note.trim();
    if (!context || offline || !body || acting) return;
    setActing(true);
    setReplyError(null);
    setError(null);
    try {
      if (alsoMarkReviewed && !reviewed && !reviewSaved.current && canReview) {
        await api.recordCheckinReview(
          checkinId,
          { outcome: "acknowledged", notes: body },
          keys.current.review,
        );
        reviewSaved.current = true;
      }
      const rid = relationshipId || context.checkin.coachingRelationshipId;
      await api.createTrainerNote(
        rid,
        { body, visibility: "client", checkinId },
        keys.current.note,
      );
      setReplyOpen(false);
      writeNote("");
      setToast(`Reply sent · shared with ${first}`);
      await load();
    } catch (err) {
      if (reviewSaved.current) {
        void load();
        if (!(err instanceof ApiClientError))
          reportError("checkinReview.save", err);
        setReplyError("Review saved. The note wasn't shared.");
      } else {
        setReplyError(saveError(err, "Couldn't send the reply. Try again."));
      }
    } finally {
      setActing(false);
    }
  }

  const profileId =
    relationshipId || context?.checkin.coachingRelationshipId || "";
  const openProfile = profileId ? () => onOpenClient(profileId) : undefined;
  const submitted = context?.checkin.submittedAt;
  const weekPart =
    weekNumber != null && weekNumber > 0
      ? `Week ${weekNumber}`
      : "Week check-in";
  const subtitle = context
    ? [
        weekPart,
        submitted
          ? `sent ${formatCivilDate(context.checkin.localDate)}, ${formatClockTime(submitted, zone)}`
          : context.checkin.status === "overdue"
            ? `was due ${formatCivilDate(context.checkin.localDate)}`
            : formatCivilDate(context.checkin.localDate),
        ...(context.checkin.review
          ? [`reviewed ${formatCivilDate(context.checkin.review.createdAt.slice(0, 10))}`]
          : []),
      ].join(" · ")
    : "";
  const navTitle =
    reviewed && weekNumber != null && weekNumber > 0
      ? `Check-in · week ${weekNumber}`
      : "Check-in";
  const nudgeTarget: NudgeTarget | null = context
    ? {
        relationshipId:
          relationshipId || context.checkin.coachingRelationshipId,
        activityType: "checkin",
        activityId: context.checkin.id,
        kindLabel: "Check-in",
        sourceName: null,
        dayLabel:
          formatCivilDate(context.checkin.localDate).split(/\s+/)[0] ?? null,
      }
    : null;

  const workoutNow = context ? context.recentWorkoutAdherence.completed : 0;
  const workoutTotal = context
    ? context.recentWorkoutAdherence.completed +
      context.recentWorkoutAdherence.missed +
      context.recentWorkoutAdherence.pending
    : 0;

  const written = rows.texts.filter((item) => isWritten(context, item.fieldId));
  const picked = rows.texts.filter((item) => !isWritten(context, item.fieldId));
  const showActions = Boolean(context) && !reviewed && !notSubmittedLine && canReview;
  // After a half-saved reply the review is in but the message is not.
  const unsentReply = reviewed && !savedNote && note.trim().length > 0;
  const eyebrow = context
    ? `${context.currentConfiguration?.checkinCadence === "weekly" ? "Weekly check-in" : "Check-in"} · ${formatCivilDate(context.checkin.localDate)}`
    : "";
  // A short chip: the date would push into the name on a small phone.
  const chip = reviewed ? (
    <StatusChip tone="positive" label="Reviewed" />
  ) : ended ? null : context?.checkin.status === "overdue" ? (
    <StatusChip tone="attention" label="Overdue" />
  ) : canReview ? (
    <StatusChip tone="info" label="To review" />
  ) : null;
  const openReply = () => setReplyOpen(true);

  const footer = showActions ? (
    <View style={styles.footer}>
      <Button
        label="Reply"
        icon={<Glyph name="message" size={17} color={colors.onSolid} />}
        disabled={offline || acting}
        onPress={openReply}
        style={styles.footerButton}
      />
      <Button
        label="Mark reviewed"
        variant="tint"
        disabled={offline || acting}
        onPress={() => void markReviewed()}
        style={styles.footerButton}
      />
    </View>
  ) : undefined;

  return (
    <Screen
      v3
      title="Check-in"
      chrome="app"
      showHeader={false}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
      footer={footer}
    >
      <Mast
        plain
        title={navTitle}
        leading={
          <HeaderBack
            label={hasName ? first : null}
            onPress={() => onBack(context?.checkin.coachingRelationshipId)}
          />
        }
      />

      <View style={styles.body}>
        {toast ? (
          <Snackbar
            leadingCheck
            message={toast}
            onDismiss={() => setToast(null)}
          />
        ) : null}
        {offline ? (
          <Notice
            icon="cloudAlert"
            text="You’re offline. You can read this check-in, but replying and reviewing need a connection."
          />
        ) : null}
        {ended ? <Notice icon="lock" text="Coaching has ended. This check-in is read only." /> : null}
        {error ? <ErrorBanner message={error} /> : null}
        {replyError && !replyOpen ? <ErrorBanner message={replyError} /> : null}
        {loading && !context ? (
          <ListSkeleton label="Loading check-in" rows={4} />
        ) : null}
        {!loading && !context ? (
          <Button
            label="Try again"
            variant="secondary"
            onPress={() => {
              void load();
            }}
          />
        ) : null}

        {hasName ? (
          <ReviewIdentity
            name={name}
            subtitle={subtitle}
            onOpenProfile={openProfile}
            right={chip}
          />
        ) : context && !loading ? (
          <View style={styles.anonymous}>
            <Text variant="caption" style={styles.anonymousText}>
              {subtitle}
            </Text>
            {chip}
          </View>
        ) : null}

        {notSubmittedLine ? (
          <Card style={styles.pending}>
            <Text variant="headline">{`${first} has started but not sent it`}</Text>
            <Text variant="caption">{notSubmittedLine}</Text>
            {ended ? null : (
              <>
                <Button
                  label="Remind"
                  icon={<Glyph name="bell" size={17} color={colors.onSolid} />}
                  disabled={offline}
                  onPress={() => {
                    if (nudgeTarget) {
                      setNudgeOpen(true);
                      return;
                    }
                    void openContextualWhatsApp({
                      phoneE164: whatsapp,
                      draftText: `Hi ${first}, just a reminder to send your FitBud check-in when you can.`,
                    });
                  }}
                  style={styles.remind}
                />
                <Text variant="caption" style={styles.center}>
                  {`Sends ${first} a push notification.`}
                </Text>
              </>
            )}
          </Card>
        ) : null}

        {context && !notSubmittedLine && written.length > 0 ? (
          <WrittenCard
            eyebrow={eyebrow}
            texts={written}
            replyLabel={showActions || unsentReply ? `Reply to ${first}` : undefined}
            replyDisabled={offline || acting}
            onReply={openReply}
          />
        ) : null}

        {reviewed && (savedNote || savedReview?.notes) ? (
          <Card style={styles.replyCard}>
            <Text variant="bodyStrong">Your reply</Text>
            <Text variant="body">{savedNote?.body ?? savedReview?.notes}</Text>
            {savedNote?.visibility === "client" && savedNote.seenAt ? (
              <Text variant="caption">{`Seen by ${first}`}</Text>
            ) : savedNote?.visibility === "client" ? (
              <Text variant="caption">Shared on their Today</Text>
            ) : null}
            {savedReview ? (
              <Text variant="caption">
                {reviewedAtLabel(savedReview.createdAt, zone)}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {context && !notSubmittedLine ? (
          <>
            <NumbersCard
              measures={rows.measures}
              ratings={rows.ratings}
              answers={picked}
              workouts={{ done: workoutNow, total: workoutTotal }}
            />
            <Photos photos={context.photos} checkinId={checkinId} />
          </>
        ) : null}
      </View>

      <NudgeSheet
        visible={nudgeOpen && nudgeTarget != null}
        target={nudgeTarget}
        traineeDisplayName={name}
        clientTimeZone={null}
        trainerDisplayName={null}
        api={clientStatusApi(api)}
        onDismiss={() => setNudgeOpen(false)}
        onSent={(line) => {
          setNudgeOpen(false);
          setToast(line);
        }}
      />

      <ReplySheet
        visible={replyOpen}
        first={first}
        localDate={context?.checkin.localDate ?? null}
        texts={written}
        value={note}
        onChange={writeNote}
        alsoMarkReviewed={alsoMarkReviewed}
        canMarkReviewed={!reviewed && canReview}
        onToggleMark={setAlsoMarkReviewed}
        sending={acting}
        offline={offline}
        error={replyError}
        onSend={() => void sendReply()}
        onDismiss={() => setReplyOpen(false)}
      />
    </Screen>
  );
}

function hasEnded(client: Partial<ClientMeta> | null): boolean {
  return client?.status === "ended" || Boolean(client?.endedAt);
}

/** A typed answer, as opposed to a picked one. */
function isWritten(
  context: CheckinReviewContext | null,
  fieldId: string,
): boolean {
  const type = context?.pinnedForm.fields.find((field) => field.id === fieldId)?.type;
  return type === "short_text" || type === "long_text";
}

function notSubmittedText(checkin: CheckinReviewContext["checkin"]): string {
  return `Due ${formatCivilDate(checkin.localDate)} · not submitted yet`;
}

const useStyles = createThemedStyles(() => ({
  body: { gap: layout.block },
  footer: { flexDirection: "row", gap: 9 },
  footerButton: { flex: 1 },
  anonymous: { alignItems: "center", flexDirection: "row", gap: 12 },
  anonymousText: { flex: 1 },
  pending: { gap: 4 },
  remind: { marginTop: 10 },
  center: { textAlign: "center" },
  replyCard: { gap: 4 },
}));
