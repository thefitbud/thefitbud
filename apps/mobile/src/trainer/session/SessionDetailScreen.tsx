/**
 * TM-11a/b: trainer view of a finished trainee workout (sets vs plan).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  CoachAsk,
  WorkoutAssignment,
  WorkoutExecution,
} from "@fitbud/contracts";
import { deviceTimeZone,
  formatLocalDate,
  formatPersonName,
} from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { DarkCard } from "../../components/DarkCard";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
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
import { NoteSheet, type NoteSaveInput } from "../sheets/NoteSheet";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  trainerCacheEpoch,
  writeClientMeta,
} from "../cache";
import { openContextualWhatsApp } from "../whatsapp";
import {
  earlyFinishBanner,
  sessionExerciseCards,
  sessionMetrics,
  sessionNoteText,
  sessionStatus,
  sessionStatusLabel,
  sessionSubtitle,
} from "./model";
import { ExerciseCard } from "./ExerciseCard";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { layout } from "../../components/pagePadding";

type Props = {
  executionId: string;
  relationshipId?: string;
  displayName?: string;
  onBack: () => void;
  /** Avatar or name tap: opens the client's profile on top (Z14-19). */
  onOpenClient?: (relationshipId: string) => void;
};

export function SessionDetailScreen({
  executionId,
  relationshipId: ridProp,
  displayName: nameProp,
  onBack,
  onOpenClient,
}: Props) {

  const { colors } = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const s1 = stage1Api(api);
  const zone = deviceTimeZone();
  const today = formatLocalDate(new Date(), zone);
  const [execution, setExecution] = useState<WorkoutExecution | null>(null);
  const [assignment, setAssignment] = useState<WorkoutAssignment | null>(null);
  const [askExerciseIds, setAskExerciseIds] = useState<Set<string>>(new Set());
  // Z14-3: the header paints from the per-client cache at once.
  const [meta] = useState(() => (ridProp ? readClientMeta(ridProp) : null));
  const [name, setName] = useState(
    nameProp?.trim() || (meta?.name ? formatPersonName(meta.name) : "Client"),
  );
  const [whatsapp, setWhatsapp] = useState<string | null>(
    meta?.whatsappE164 ?? null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteActing, setNoteActing] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // One key per note: a retry after a lost answer never saves it twice.
  const noteKey = useRef({ note: "", key: createIdempotencyKey() });

  const load = useCallback(async () => {
    setError(null);
    const cacheEpoch = trainerCacheEpoch();
    try {
      // The header read starts beside the execution read when the client is
      // known up front; a full cache entry needs none.
      const knownMeta = ridProp ? readClientMeta(ridProp) : null;
      const earlyWorkspace =
        ridProp && knownMeta?.timeZone == null
          ? api.getClientWorkspace(ridProp).then(
              (ws) => ({ ws }) as const,
              (workspaceError: unknown) => ({ workspaceError }) as const,
            )
          : null;
      const exec = await api.getWorkoutExecution(executionId);
      setExecution(exec);
      const rid = ridProp || exec.coachingRelationshipId;
      // One parallel round: header, assignment and both ask lists.
      const [workspaceRead, assignmentRead, openAsks, answeredAsks] =
        await Promise.all([
          knownMeta && knownMeta.timeZone != null
            ? Promise.resolve({ meta: knownMeta } as const)
            : (
                earlyWorkspace ??
                api.getClientWorkspace(rid).then(
                  (ws) => ({ ws }) as const,
                  (workspaceError: unknown) => ({ workspaceError }) as const,
                )
              ),
          api.getWorkoutAssignment(exec.assignmentId).then(
            (value) => ({ value }) as const,
            (assignmentError: unknown) => ({ assignmentError }) as const,
          ),
          s1.listCoachAsks({ status: "open" }).then(
            (value) => ({ value }) as const,
            (askError: unknown) => ({ askError }) as const,
          ),
          s1.listCoachAsks({ status: "answered" }).then(
            (value) => ({ value }) as const,
            (askError: unknown) => ({ askError }) as const,
          ),
        ]);
      let nextName = nameProp?.trim() || "Client";
      let nextWa: string | null = null;
      if ("meta" in workspaceRead) {
        nextName = nameProp?.trim() || formatPersonName(workspaceRead.meta.name ?? "Client");
        nextWa = workspaceRead.meta.whatsappE164;
      } else if ("ws" in workspaceRead) {
        const ws = workspaceRead.ws;
        writeClientMeta(rid, clientMetaFromWorkspaceHeader(ws.header), cacheEpoch);
        nextName = formatPersonName(ws.header.traineeDisplayName);
        nextWa = ws.header.clientWhatsappE164 ?? null;
      } else {
        reportError("sessionDetail.workspace", workspaceRead.workspaceError);
      }
      setName(nextName);
      setWhatsapp(nextWa);

      let nextAssignment: WorkoutAssignment | null = null;
      if ("value" in assignmentRead) {
        nextAssignment = assignmentRead.value;
      } else {
        reportError("sessionDetail.assignment", assignmentRead.assignmentError);
      }
      setAssignment(nextAssignment);

      const askIds = new Set<string>();
      if ("value" in openAsks && "value" in answeredAsks) {
        const related = [...openAsks.value.items, ...answeredAsks.value.items].filter(
          (ask: CoachAsk) => ask.relationshipId === rid,
        );
        for (const ask of related) {
          if (ask.itemType === "exercise_execution") {
            askIds.add(ask.itemId);
          }
          if (
            ask.itemType === "workout_assignment" &&
            ask.itemId === exec.assignmentId
          ) {
            for (const ex of exec.exercises) askIds.add(ex.id);
          }
        }
      } else {
        reportError(
          "sessionDetail.asks",
          "askError" in openAsks ? openAsks.askError : (answeredAsks as { askError: unknown }).askError,
        );
      }
      setAskExerciseIds(askIds);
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
          reportError("sessionDetail.load", err);
        setError(
          userFacingMessage(err, { fallback: "Couldn't load this workout." }),
        );
      }
    } finally {
      setLoading(false);
    }
  }, [api, executionId, nameProp, ridProp, s1]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const first = name.split(" ")[0] || name;
  const profileId = ridProp || execution?.coachingRelationshipId || "";
  const openProfile =
    onOpenClient && profileId ? () => onOpenClient(profileId) : undefined;
  const status = execution ? sessionStatus(execution) : "finished";
  const noteText = execution ? sessionNoteText(execution) : null;
  const metrics = useMemo(
    () => (execution ? sessionMetrics(execution) : []),
    [execution],
  );
  const cards = useMemo(
    () =>
      execution
        ? sessionExerciseCards(execution, assignment, askExerciseIds)
        : [],
    [askExerciseIds, assignment, execution],
  );
  const earlyBanner = execution
    ? earlyFinishBanner(execution, first)
    : null;
  const subtitle =
    execution && assignment
      ? sessionSubtitle({
          dayName: assignment.workoutDayName,
          localDate: assignment.localDate,
          today,
          zone,
          execution,
        })
      : "";

  async function saveNote(input: NoteSaveInput) {
    if (!execution) return;
    setNoteActing(true);
    setNoteError(null);
    const message = JSON.stringify([input.visibility, input.body]);
    if (noteKey.current.note !== message) {
      noteKey.current = { note: message, key: createIdempotencyKey() };
    }
    try {
      await api.createTrainerNote(
        execution.coachingRelationshipId,
        {
          body: input.body,
          visibility: input.visibility,
        },
        noteKey.current.key,
      );
      noteKey.current = { note: "", key: createIdempotencyKey() };
      setNoteOpen(false);
    } catch (err) {
      reportError("sessionDetail.note", err);
      setNoteError(
        userFacingMessage(err, { fallback: "Could not save note. Try again." }),
      );
    } finally {
      setNoteActing(false);
    }
  }

  const footer = (
    <View style={styles.footer}>
      <Button
        label="Add note"
        variant="tint"
        icon={<Glyph name="note" size={17} color={colors.brandInk} />}
        onPress={() => setNoteOpen(true)}
      />
      <Button
        label="Reply on WhatsApp"
        icon={<WhatsAppGlyph size={17} />}
        onPress={() =>
          void openContextualWhatsApp({
            phoneE164: whatsapp,
            draftText: `Hi ${first}, about your workout…`,
          })
        }
        style={styles.primary}
      />
    </View>
  );

  return (
    <Screen
      v3
      title="Workout"
      chrome="app"
      showHeader={false}
      footer={footer}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <Mast plain title="Workout" leading={<HeaderBack onPress={onBack} />} />
      <View style={styles.body}>
        {offline ? (
          <ErrorBanner message="You're offline. Reconnect to load this workout." />
        ) : null}
        {error ? <ErrorBanner message={error} /> : null}

        {loading && !execution ? (
          <ListSkeleton label="Loading workout" rows={4} />
        ) : !execution ? (
          <Button label="Try again" variant="secondary" onPress={() => void load()} />
        ) : (
          <>
            <ReviewIdentity name={name} subtitle={subtitle} onOpenProfile={openProfile} />
            {/* Under the name, so a long one is never crowded on a small phone. */}
            <View style={styles.chips}>
              <StatusChip
                label={sessionStatusLabel(status)}
                tone={status === "finished_early" ? "attention" : "positive"}
              />
            </View>

            {noteText ? (
              <DarkCard testID="session-trainee-note">
                <Text variant="label" tone="heroSub">{`Note from ${first}`}</Text>
                <Text selectable variant="headline" tone="heroFg" style={styles.quote}>
                  {`“${noteText}”`}
                </Text>
              </DarkCard>
            ) : null}

            <View style={styles.tiles}>
              {metrics.map((metric) => (
                <Card key={metric.id} style={styles.tile}>
                  <View
                    accessible
                    accessibilityLabel={`${metric.label} ${metric.value}`}
                  >
                    <Text variant="numberMd">{metric.value}</Text>
                    <Text variant="caption">{metric.label}</Text>
                  </View>
                </Card>
              ))}
            </View>

            {earlyBanner ? (
              <Notice icon="alert" tone="attention" text={earlyBanner} />
            ) : null}

            {cards.map((card) => (
              <ExerciseCard key={card.id} card={card} />
            ))}
          </>
        )}
      </View>

      <NoteSheet
        visible={noteOpen}
        traineeDisplayName={name}
        acting={noteActing}
        errorMessage={noteError}
        onDismiss={() => {
          setNoteOpen(false);
          setNoteError(null);
        }}
        onSave={(input) => void saveNote(input)}
      />
    </Screen>
  );
}

const useStyles = createThemedStyles(() => ({
  body: { gap: layout.block },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  quote: { marginTop: 8 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  tile: { flexBasis: "45%", flexGrow: 1 },
  footer: { flexDirection: "row", gap: 9 },
  primary: { flex: 1 },
}));
