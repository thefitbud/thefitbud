/**
 * TM-10a/b: Asked you detail — open ask with context, pain caution, WhatsApp.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  CoachAsk,
  MealAssignment,
  WorkoutAssignment,
  WorkoutExecution,
} from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { CompareBand } from "../../components/CompareBand";
import { DarkCard } from "../../components/DarkCard";
import { ErrorBanner } from "../../components/ErrorBanner";
import { HeaderBack } from "../../components/HeaderBack";
import { IconTile } from "../../components/IconTile";
import { ListSkeleton } from "../../components/ListSkeleton";
import { Mast } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { WhatsAppGlyph } from "../../components/m2";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { stage1Api } from "../../lib/stage1Api";
import { ReviewIdentity } from "../review/ReviewHeader";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  trainerCacheEpoch,
  writeClientMeta,
} from "../cache";
import { openContextualWhatsApp } from "../whatsapp";
import {
  askMentionsPain,
  askPainBanner,
  askQuestionQuote,
  askSubtitle,
  buildAskContext,
  coachingWeekNumber,
} from "./model";
import { createThemedStyles } from "../../providers/ThemeProvider";

type Props = {
  askId: string;
  /** Optional seed when opened from Needs you (avoids a list round-trip). */
  initialAsk?: CoachAsk | null;
  relationshipId?: string;
  displayName?: string;
  onBack: () => void;
  onAnswered?: () => void;
  /** Avatar or name tap: opens the client's profile on top (Z14-19). */
  onOpenClient?: (relationshipId: string) => void;
};

export function AskDetailScreen({
  askId,
  initialAsk = null,
  relationshipId: ridProp,
  displayName: nameProp,
  onBack,
  onAnswered,
  onOpenClient,
}: Props) {

  const styles = useStyles();
  const { api } = useAuth();
  const s1 = stage1Api(api);
  const [ask, setAsk] = useState<CoachAsk | null>(initialAsk);
  // Z14-3: the header paints from the per-client cache at once.
  const [meta] = useState(() => (ridProp ? readClientMeta(ridProp) : null));
  const [name, setName] = useState(
    nameProp?.trim() || (meta?.name ? formatPersonName(meta.name) : "Client"),
  );
  const [whatsapp, setWhatsapp] = useState<string | null>(
    meta?.whatsappE164 ?? null,
  );
  const [goalShort, setGoalShort] = useState<string | null>(
    meta?.goalShort ?? null,
  );
  const [weekNumber, setWeekNumber] = useState<number | null>(
    meta?.startedAt ? coachingWeekNumber(meta.startedAt) : (meta?.week ?? null),
  );
  const [assignment, setAssignment] = useState<WorkoutAssignment | null>(null);
  const [execution, setExecution] = useState<WorkoutExecution | null>(null);
  const [meal, setMeal] = useState<MealAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  // A retry after a lost answer never records it twice.
  const answerKey = useRef(createIdempotencyKey());

  const load = useCallback(async () => {
    setError(null);
    const cacheEpoch = trainerCacheEpoch();
    try {
      // The header read starts beside the ask lookup when the client is known
      // up front (always, except a cold push); a full cache entry needs none.
      const knownMeta = ridProp ? readClientMeta(ridProp) : null;
      const earlyWorkspace =
        ridProp && knownMeta?.timeZone == null
          ? api.getClientWorkspace(ridProp).then(
              (ws) => ({ ws }) as const,
              (workspaceError: unknown) => ({ workspaceError }) as const,
            )
          : null;
      let found = initialAsk?.id === askId ? initialAsk : null;
      if (!found) {
        const open = await s1.listCoachAsks({ status: "open" });
        found = open.items.find((item) => item.id === askId) ?? null;
      }
      if (!found) {
        const answered = await s1.listCoachAsks({ status: "answered" });
        found = answered.items.find((item) => item.id === askId) ?? null;
      }
      if (!found) {
        setAsk(null);
        setError("This ask is no longer available.");
        setOffline(false);
        return;
      }
      setAsk(found);

      const rid = ridProp || found.relationshipId;
      let nextName = nameProp?.trim() || "Client";
      let nextWa: string | null = null;
      let nextGoal: string | null = null;
      let nextWeek: number | null = null;
      if (knownMeta && knownMeta.timeZone != null) {
        nextName = nameProp?.trim() || formatPersonName(knownMeta.name ?? "Client");
        nextWa = knownMeta.whatsappE164;
        nextGoal = knownMeta.goalShort;
        nextWeek = coachingWeekNumber(knownMeta.startedAt);
      } else {
        const read =
          (await earlyWorkspace) ??
          (await api.getClientWorkspace(rid).then(
            (ws) => ({ ws }) as const,
            (workspaceError: unknown) => ({ workspaceError }) as const,
          ));
        if ("ws" in read) {
          const ws = read.ws;
          writeClientMeta(rid, clientMetaFromWorkspaceHeader(ws.header), cacheEpoch);
          nextName = formatPersonName(ws.header.traineeDisplayName);
          nextWa = ws.header.clientWhatsappE164 ?? null;
          nextGoal = ws.header.goalShort ?? null;
          nextWeek = coachingWeekNumber(ws.header.startedAt);
        } else {
          reportError("askDetail.workspace", read.workspaceError);
        }
      }
      setName(nextName);
      setWhatsapp(nextWa);
      setGoalShort(nextGoal);
      setWeekNumber(nextWeek);

      let nextAssignment: WorkoutAssignment | null = null;
      let nextExecution: WorkoutExecution | null = null;
      let nextMeal: MealAssignment | null = null;
      try {
        if (
          found.itemType === "workout_assignment" ||
          found.itemType === "exercise_execution"
        ) {
          if (found.itemType === "workout_assignment") {
            nextAssignment = await api.getWorkoutAssignment(found.itemId);
          } else if (found.itemDate) {
            const page = await api.listWorkoutAssignments(rid, {
              fromDate: found.itemDate,
              toDate: found.itemDate,
            });
            for (const item of page.items) {
              if (!item.execution?.id) continue;
              try {
                const exec = await api.getWorkoutExecution(item.execution.id);
                if (exec.exercises.some((ex) => ex.id === found.itemId)) {
                  nextAssignment = item;
                  nextExecution = exec;
                  break;
                }
              } catch {
                /* try next */
              }
            }
            if (!nextAssignment && page.items[0]) {
              nextAssignment = page.items[0]!;
            }
          }
          if (nextAssignment?.execution?.id && !nextExecution) {
            nextExecution = await api.getWorkoutExecution(
              nextAssignment.execution.id,
            );
          }
        } else if (found.itemType === "meal_assignment") {
          nextMeal = await api.getMealAssignment(found.itemId);
        }
      } catch (sourceError) {
        reportError("askDetail.source", sourceError);
      }
      setAssignment(nextAssignment);
      setExecution(nextExecution);
      setMeal(nextMeal);
      setOffline(false);
    } catch (err) {
      const network =
        err instanceof TypeError ||
        (err instanceof ApiClientError && err.status === 0) ||
        (err instanceof Error && /fetch|network|offline/i.test(err.message));
      if (network) {
        setOffline(true);
        setError(null);
      } else {
        if (!(err instanceof ApiClientError))
          reportError("askDetail.load", err);
        setError(userFacingMessage(err, { fallback: "Couldn't load this ask." }));
      }
    } finally {
      setLoading(false);
    }
  }, [api, askId, initialAsk, nameProp, ridProp, s1]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const answered = ask?.status === "answered";
  const pain = ask ? askMentionsPain(ask) : false;
  const first = name.split(" ")[0] || name;
  const profileId = ridProp || ask?.relationshipId || "";
  const openProfile =
    onOpenClient && profileId ? () => onOpenClient(profileId) : undefined;
  const context = useMemo(
    () =>
      ask
        ? buildAskContext({ ask, assignment, execution, meal })
        : { about: "—", loggedSoFar: null, plan: null },
    [ask, assignment, execution, meal],
  );
  const subtitle = ask
    ? askSubtitle({
        goalShort,
        weekNumber,
        lastAskedAt: ask.lastAskedAt,
      })
    : "";

  async function markAnswered() {
    if (!ask || answered || offline || acting) return;
    setActing(true);
    setError(null);
    try {
      const updated = await (
        s1.answerCoachAsk as unknown as (
          id: string,
          body: { note?: string | null },
          idempotencyKey: string,
        ) => Promise<CoachAsk>
      )(ask.id, { note: null }, answerKey.current);
      setAsk(updated);
      onAnswered?.();
    } catch (err) {
      reportError("askDetail.markAnswered", err);
      setError(
        userFacingMessage(err, { fallback: "Couldn't mark answered. Try again." }),
      );
    } finally {
      setActing(false);
    }
  }

  const footer =
    ask && !answered ? (
      <View style={styles.footer}>
        <Button
          label="Mark answered"
          variant="tint"
          disabled={acting || offline}
          onPress={() => void markAnswered()}
        />
        <Button
          label="Reply on WhatsApp"
          icon={<WhatsAppGlyph size={17} />}
          onPress={() =>
            void openContextualWhatsApp({
              phoneE164: whatsapp,
              draftText: `Hi ${first}, about your question on FitBud…`,
            })
          }
          style={styles.reply}
        />
      </View>
    ) : null;

  const food = ask?.itemType === "meal_assignment";

  return (
    <Screen
      v3
      title="Asked you"
      chrome="app"
      showHeader={false}
      footer={footer ?? undefined}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <Mast plain title="Asked you" leading={<HeaderBack onPress={onBack} />} />
      <View style={styles.body}>
        {offline ? (
          <ErrorBanner message="You're offline. Reconnect to load this ask." />
        ) : null}
        {error ? <ErrorBanner message={error} /> : null}
        {answered ? (
          <Notice icon="check" tone="good" text="Answered." />
        ) : null}

        {loading && !ask ? (
          <ListSkeleton label="Loading question" rows={3} />
        ) : ask ? (
          <>
            <ReviewIdentity name={name} subtitle={subtitle} onOpenProfile={openProfile} />
            <View style={styles.chips}>
              {pain ? <StatusChip label="Mentions pain" tone="critical" /> : null}
              <StatusChip
                label={answered ? "Answered" : "Asked you"}
                tone={answered ? "positive" : "info"}
              />
            </View>

            <DarkCard>
              <Text variant="label" tone="heroSub">{`${first} asked`}</Text>
              <Text variant="title" tone="heroFg" style={styles.quote}>
                {askQuestionQuote(ask)}
              </Text>
            </DarkCard>

            {pain ? <ErrorBanner message={askPainBanner()} /> : null}

            <Card>
              <View style={styles.about}>
                <IconTile icon={food ? "meal" : "lift"} />
                <View style={styles.aboutText}>
                  <Text variant="caption">About</Text>
                  <Text variant="bodyStrong">{context.about}</Text>
                </View>
              </View>
              {context.plan && context.loggedSoFar ? (
                <CompareBand
                  planned={context.plan}
                  logged={context.loggedSoFar}
                  loggedLabel="Logged so far"
                  style={styles.band}
                />
              ) : context.plan ? (
                <ContextRow label="Plan" value={context.plan} />
              ) : context.loggedSoFar ? (
                <ContextRow label="Logged so far" value={context.loggedSoFar} />
              ) : null}
            </Card>
          </>
        ) : null}
      </View>
    </Screen>
  );
}

function ContextRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text variant="caption">{label}</Text>
      <Text variant="bodyStrong" style={styles.rowValue}>
        {value}
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  body: { gap: t.layout.block },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  quote: { marginTop: 8 },
  about: { alignItems: "center", flexDirection: "row", gap: 11 },
  aboutText: { flex: 1, gap: 1, minWidth: 0 },
  band: { marginTop: 12 },
  row: {
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginTop: 12,
    paddingTop: 12,
  },
  rowValue: { flex: 1, textAlign: "right" },
  footer: { flexDirection: "row", gap: 9 },
  reply: { flex: 1.5 },
}));
