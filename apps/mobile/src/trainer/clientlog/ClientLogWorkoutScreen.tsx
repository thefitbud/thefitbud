import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { WorkoutAssignment, WorkoutExecution } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { ListRow } from "../../components/ListRow";
import { ListSkeleton } from "../../components/ListSkeleton";
import { SectionTitle } from "../../components/Mast";
import { Screen } from "../../components/Screen";
import { Text } from "../../components/Text";
import { Ticks } from "../../components/Ticks";
import { useDiscardGuard } from "./useDiscardGuard";
import { createIdempotencyKey } from "../../lib/idempotency";
import { localDateInTimezone } from "../../lib/dates";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  SetEntryHeader,
  SetEntryRow,
  SetKeypad,
  backspace,
  draftForSet,
  pressKey,
  stepValue,
  type KeypadField,
  type SetDraft,
} from "../../workout/shared";
import {
  assignmentsOn,
  authorshipLabel,
  buildEditBody,
  buildLogBody,
  dateStrip,
  draftsFor,
  exerciseSummary,
  exercisesFromAssignment,
  exercisesFromExecution,
  filledSets,
  isEditableSet,
  isFinishedExecution,
  isNetworkError,
  loggableAssignments,
  performedAtFor,
  plannedLine,
  plannedText,
  type FormExercise,
} from "./model";
import {
  DateStrip,
  EndedView,
  ErrorBox,
  LogHeader,
  LogScope,
  MessageCard,
  NETWORK_COPY,
  ReloadButton,
  SaveButton,
} from "./meal/LogShell";
import { TileClip } from "../../components/TilePart";

type Props = {
  relationshipId: string;
  displayName: string;
  /** Ended clients are read-only (frame d5). */
  ended: boolean;
  /** The client's calendar decides "today" and the 7-day window. */
  clientZone: string;
  /** A day to open on (the Edit entry on Recent activity). */
  initialDate?: string;
  /** The workout to open on (the Edit entry on Recent activity); wins over the day's first one. */
  initialAssignmentId?: string;
  onBack: () => void;
  /** Called after a save, with the toast text. */
  onSaved: (message: string) => void;
};

type Save =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "failed"; message: string; stale: boolean };

export function ClientLogWorkoutScreen(props: Props) {
  return (
    <LogScope>
      <WorkoutLog {...props} />
    </LogScope>
  );
}

function WorkoutLog({
  relationshipId,
  displayName,
  ended,
  clientZone,
  initialDate,
  initialAssignmentId,
  onBack,
  onSaved,
}: Props) {
  const { api } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const name = formatPersonName(displayName);
  const first = name.split(" ")[0] || name;
  const today = localDateInTimezone(clientZone);
  const strip = useMemo(() => dateStrip(today), [today]);
  const earliest = strip[0]!;
  const [date, setDate] = useState(
    initialDate && strip.includes(initialDate) ? initialDate : today,
  );
  const [assignments, setAssignments] = useState<WorkoutAssignment[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(initialAssignmentId ?? null);
  const [choosing, setChoosing] = useState(false);
  const [execution, setExecution] = useState<WorkoutExecution | null>(null);
  const [exercises, setExercises] = useState<FormExercise[]>([]);
  const [drafts, setDrafts] = useState<Record<string, SetDraft>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [keypad, setKeypad] = useState<{ setId: string; field: KeypadField; replace: boolean } | null>(null);
  const [save, setSave] = useState<Save>({ state: "idle" });
  const [reloadEpoch, setReloadEpoch] = useState(0);
  const idempotencyKey = useRef(createIdempotencyKey());

  const loadAssignments = useCallback(async () => {
    setLoadFailed(false);
    try {
      const page = await api.listWorkoutAssignments(relationshipId, {
        fromDate: earliest,
        toDate: today,
      });
      setAssignments(page.items);
    } catch (err) {
      reportError("client-log.assignments", err);
      setLoadFailed(true);
    }
  }, [api, relationshipId, earliest, today]);

  useEffect(() => {
    if (!ended) void loadAssignments();
  }, [ended, loadAssignments]);

  const all = useMemo(() => loggableAssignments(assignments ?? []), [assignments]);
  const offered = useMemo(() => assignmentsOn(assignments ?? [], date), [assignments, date]);
  const assignment: WorkoutAssignment | null =
    (picked ? all.find((a) => a.id === picked) : null) ?? offered[0] ?? null;
  const editing = assignment != null && isFinishedExecution(assignment);

  useEffect(() => {
    let cancelled = false;
    setExecution(null);
    setKeypad(null);
    setSave({ state: "idle" });
    // A different entry is a different logical log.
    idempotencyKey.current = createIdempotencyKey();
    if (!assignment) {
      setExercises([]);
      setDrafts({});
      return;
    }
    function show(ex: FormExercise[]) {
      setExercises(ex);
      setDrafts(draftsFor(ex));
      setOpen(ex[0]?.key ?? null);
    }
    if (assignment.execution && isFinishedExecution(assignment)) {
      setExercises([]);
      void api
        .getWorkoutExecution(assignment.execution.id)
        .then((e) => {
          if (cancelled) return;
          setExecution(e);
          show(exercisesFromExecution(e));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          reportError("client-log.execution", err);
          setSave({ state: "failed", message: "Couldn’t load this entry. Try again.", stale: true });
        });
    } else {
      show(exercisesFromAssignment(assignment));
    }
    return () => {
      cancelled = true;
    };
    // assignment identity changes with every list reload; its id is what matters
  }, [api, assignment?.id, assignment?.execution?.id, reloadEpoch]);

  function changeDraft(setId: string, patch: Partial<SetDraft>) {
    setDrafts((prev) => {
      const set = exercises.flatMap((e) => e.sets).find((s) => s.id === setId);
      if (!set) return prev;
      return { ...prev, [setId]: { ...draftForSet({ ...set, prescribedLoadLabel: set.prescribedLoadLabel }, prev), ...patch } };
    });
    if (save.state === "failed" && !save.stale) setSave({ state: "idle" });
  }

  const keyedDraft = (setId: string): SetDraft => drafts[setId] ?? { load: "", reps: "", bodyweight: false };

  function onKey(key: string) {
    if (!keypad) return;
    const d = keyedDraft(keypad.setId);
    changeDraft(keypad.setId, { [keypad.field]: pressKey(d[keypad.field], key, keypad.field, keypad.replace) });
    setKeypad({ ...keypad, replace: false });
  }
  function onBackspace() {
    if (!keypad) return;
    const d = keyedDraft(keypad.setId);
    changeDraft(keypad.setId, { [keypad.field]: backspace(d[keypad.field], keypad.replace) });
    setKeypad({ ...keypad, replace: false });
  }
  function onStep(direction: 1 | -1) {
    if (!keypad) return;
    const d = keyedDraft(keypad.setId);
    const base = keypad.field === "load" && d.load.trim() === "" ? "0" : d[keypad.field];
    changeDraft(keypad.setId, { [keypad.field]: stepValue(base, direction, keypad.field) });
    setKeypad({ ...keypad, replace: true });
  }
  function onBodyweight(bodyweight: boolean) {
    if (!keypad) return;
    changeDraft(keypad.setId, { bodyweight });
    if (!bodyweight && keypad.field === "reps") setKeypad({ ...keypad, field: "load", replace: true });
  }
  function onPrimary() {
    if (!keypad) return;
    if (keypad.field === "load") setKeypad({ ...keypad, field: "reps", replace: true });
    else setKeypad(null);
  }

  const editBody = editing && execution ? buildEditBody(exercises, drafts, execution.recordVersion) : null;
  const canSave =
    save.state !== "saving" &&
    exercises.length > 0 &&
    (editing ? editBody != null : true) &&
    !(save.state === "failed" && save.stale);

  async function doSave() {
    if (!assignment || !canSave) return;
    setSave({ state: "saving" });
    try {
      if (editing) {
        await api.editClientWorkout(execution!.id, editBody!);
        onSaved("Edited by you");
      } else {
        const performedAt = performedAtFor(date, today, clientZone, new Date());
        await api.logClientWorkout(
          assignment.id,
          buildLogBody(exercises, drafts, performedAt),
          idempotencyKey.current,
        );
        onSaved("Logged by you");
      }
    } catch (err) {
      if (isNetworkError(err)) {
        setSave({ state: "failed", message: NETWORK_COPY, stale: false });
        return;
      }
      reportError("client-log.save", err);
      if (err instanceof ApiClientError) {
        // Only a 4xx is a definite refusal (nothing was applied), so the next try is a new send.
        // A 5xx or status 0 may have been applied server-side: keep the key so a retry replays.
        if (err.status >= 400 && err.status < 500) idempotencyKey.current = createIdempotencyKey();
        setSave({
          state: "failed",
          message: `Not saved. ${userFacingMessage(err)} Your entries are still here.`,
          stale: err.code === "VERSION_CONFLICT",
        });
      } else {
        setSave({
          state: "failed",
          message: "Not saved. Something went wrong. Your entries are still here. Try again.",
          stale: false,
        });
      }
    }
  }

  const { requestBack, dialog } = useDiscardGuard(
    Object.keys(drafts).length > 0 && save.state !== "saving",
    onBack,
  );

  const header = <LogHeader title="Log workout" name={name} ended={ended} onBack={requestBack} />;

  if (ended) {
    return (
      <Screen v3 title="" showHeader={false} chrome="app">
        <EndedView header={header} first={first} noun="workouts" onBack={onBack} />
      </Screen>
    );
  }

  const keypadSet = keypad ? exercises.flatMap((e) => e.sets).find((s) => s.id === keypad.setId) : null;
  const footer =
    keypad && keypadSet ? (
      <SetKeypad
        field={keypad.field}
        setOrder={keypadSet.order}
        bodyweight={keyedDraft(keypad.setId).bodyweight}
        onBodyweightChange={onBodyweight}
        onKey={onKey}
        onBackspace={onBackspace}
        onStep={onStep}
        onPrimary={onPrimary}
        onClose={() => setKeypad(null)}
        primaryLabel={keypad.field === "load" ? "Next: reps" : "Done"}
      />
    ) : assignment && exercises.length > 0 ? (
      <SaveButton
        save={save}
        canSave={canSave}
        idleLabel={editing ? "Save changes" : "Save workout"}
        onPress={() => void doSave()}
      />
    ) : null;

  const authorship = execution ? authorshipLabel(execution) : null;
  const allSets = exercises.flatMap((e) => e.sets);
  const filled = filledSets(allSets, drafts);

  return (
    <Screen v3 title="" showHeader={false} chrome="app" footer={footer ?? undefined}>
      {header}
      {dialog}
      {save.state === "failed" ? <ErrorBox message={save.message} /> : null}
      <DateStrip
        strip={strip}
        date={date}
        zone={clientZone}
        noun="workouts"
        onPick={(d) => {
          setDate(d);
          setPicked(null);
          setChoosing(false);
        }}
      />
      <SectionTitle title="Workout" style={styles.section} />
      {loadFailed ? (
        <MessageCard title="Couldn’t load the plan">
          <Button label="Try again" variant="tint" onPress={() => void loadAssignments()} />
        </MessageCard>
      ) : assignments == null ? (
        <ListSkeleton label="Loading the plan" rows={2} />
      ) : assignment && !choosing ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose a different workout"
            disabled={all.length < 2}
            onPress={() => setChoosing(true)}
            style={[styles.card, styles.row]}
          >
            <View style={styles.flex}>
              <Text variant="title">{assignment.workoutDayName}</Text>
              <Text variant="caption">
                Planned for {formatCivilDate(assignment.localDate)} · {assignment.workoutDay.exercises.length}{" "}
                {assignment.workoutDay.exercises.length === 1 ? "exercise" : "exercises"}
                {authorship ? ` · ${authorship}` : ""}
              </Text>
            </View>
            {all.length > 1 ? <Glyph name="down" size={20} color={colors.ink} /> : null}
          </Pressable>
          {editing && !execution && save.state !== "failed" ? (
            <View style={styles.progress}>
              <ListSkeleton label="Loading what was logged" rows={3} />
            </View>
          ) : null}
          {editing && execution && exercises.length === 0 ? (
            <View style={styles.progress}>
              <MessageCard title="No sets to edit" body="This workout is marked done, with no sets recorded." />
            </View>
          ) : null}
          {exercises.length > 0 ? (
            <>
              <View style={styles.progress}>
                <View style={styles.progressHead}>
                  <Text variant="headline">Sets filled in</Text>
                  <Text variant="caption">
                    {filled} of {allSets.length}
                  </Text>
                </View>
                <Ticks done={filled} total={allSets.length} tone={filled === allSets.length ? "good" : "brand"} />
              </View>
              <SectionTitle title="Exercises" right={editing ? undefined : "Prefilled from the plan"} />
            </>
          ) : null}
          {exercises.map((ex, index) => (
            <ExerciseCard
              key={ex.key}
              index={index + 1}
              exercise={ex}
              expanded={open === ex.key}
              drafts={drafts}
              activeSetId={keypad?.setId ?? null}
              activeField={keypad?.field ?? null}
              onToggle={() => setOpen(open === ex.key ? null : ex.key)}
              onOpenField={(setId, field) => setKeypad({ setId, field, replace: true })}
            />
          ))}
        </>
      ) : choosing || all.length > 0 ? (
        !choosing ? (
          <MessageCard
            title={`Nothing planned on ${formatCivilDate(date)}`}
            body={`Pick another day, or choose a workout from ${first}’s current plan.`}
          >
            <Button label="Choose a workout" variant="tint" onPress={() => setChoosing(true)} />
          </MessageCard>
        ) : (
          <View style={styles.list}>
            <TileClip>
              <Text variant="headline" accessibilityRole="header" style={styles.listTitle}>
                Choose a workout
              </Text>
              {all.map((a, index) => {
                const line = `Planned for ${formatCivilDate(a.localDate)}${isFinishedExecution(a) ? " · already logged" : ""}`;
                return (
                  <ListRow
                    key={a.id}
                    divider={index > 0}
                    icon={(color) => <Glyph name="lift" size={18} color={color} />}
                    title={a.workoutDayName}
                    subtitle={line}
                    accessibilityLabel={`${a.workoutDayName}, ${line}`}
                    onPress={() => {
                      setPicked(a.id);
                      setChoosing(false);
                    }}
                  />
                );
              })}
            </TileClip>
          </View>
        )
      ) : (
        <MessageCard
          title={`Nothing planned on ${formatCivilDate(date)}`}
          body="There is no workout to log in the last 7 days."
        />
      )}
      {save.state === "failed" && save.stale ? (
        <ReloadButton
          onPress={() => {
            setSave({ state: "idle" });
            void loadAssignments();
            setReloadEpoch((n) => n + 1);
          }}
        />
      ) : null}
    </Screen>
  );
}

function ExerciseCard({
  index,
  exercise,
  expanded,
  drafts,
  activeSetId,
  activeField,
  onToggle,
  onOpenField,
}: {
  index: number;
  exercise: FormExercise;
  expanded: boolean;
  drafts: Record<string, SetDraft>;
  activeSetId: string | null;
  activeField: KeypadField | null;
  onToggle: () => void;
  onOpenField: (setId: string, field: KeypadField) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const summary = exerciseSummary(exercise.sets);
  const total = exercise.sets.length;
  const filled = filledSets(exercise.sets, drafts);
  return (
    <View style={[styles.card, styles.exercise, expanded ? styles.exerciseOpen : null]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${exercise.name}, ${summary}, ${filled} of ${total} filled in`}
        onPress={onToggle}
        style={styles.row}
      >
        <View style={[styles.num, expanded ? styles.numOn : null]}>
          <Text variant="bodyStrong" tone={expanded ? "onSolid" : "brandInk"}>
            {String(index).padStart(2, "0")}
          </Text>
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{exercise.name}</Text>
          <Text variant="caption">{plannedLine(exercise.sets)}</Text>
          <Ticks done={filled} total={total} thin tone={filled === total ? "good" : "brand"} style={styles.ticks} />
        </View>
        <Text variant="bodyStrong">
          {filled} / {total}
        </Text>
        <Glyph name={expanded ? "up" : "down"} size={20} color={colors.ink} />
      </Pressable>
      {expanded ? (
        <View style={styles.table}>
          <SetEntryHeader secondColumnLabel="Planned" showTick={false} />
          {exercise.sets.map((set) =>
            !isEditableSet(set) ? (
              <View key={set.id} style={styles.skippedRow}>
                <Text variant="subhead" style={styles.skippedNo}>{set.order}</Text>
                <Text variant="subhead" style={styles.flex}>{plannedText(set)}</Text>
                <Text variant="subhead" style={styles.skippedTag}>
                  {set.status === "skipped" ? "Skipped" : "Not logged"}
                </Text>
              </View>
            ) : (
              <SetEntryRow
                key={set.id}
                set={{
                  id: set.id,
                  order: set.order,
                  status: "pending",
                  prescribedLoadLabel: set.prescribedLoadLabel,
                  prescribedReps: set.prescribedReps,
                }}
                isNow={false}
                editable
                filled
                draft={drafts[set.id] ?? { load: "", reps: "", bodyweight: false }}
                previousLabel={plannedText(set)}
                activeField={activeSetId === set.id ? activeField : null}
                onOpenField={(field) => onOpenField(set.id, field)}
              />
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  section: { marginTop: t.layout.section },
  flex: { flex: 1, minWidth: 0 },
  card: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
  },
  row: { alignItems: "center", flexDirection: "row", gap: 10, minHeight: 64, paddingHorizontal: t.layout.tileInset, paddingVertical: 13 },
  progress: { gap: 8, marginBottom: 8, marginTop: 16 },
  progressHead: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  exercise: { marginBottom: t.layout.list },
  exerciseOpen: { borderColor: t.colors.currentEdge },
  num: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  numOn: { backgroundColor: t.colors.solid },
  ticks: { marginTop: 6, maxWidth: 140 },
  table: { paddingBottom: 9, paddingHorizontal: 5 },
  skippedRow: { alignItems: "center", flexDirection: "row", gap: 6, marginTop: 4, minHeight: 56, paddingHorizontal: 6 },
  skippedNo: { textAlign: "center", width: 34 },
  skippedTag: { fontWeight: "600" },
  list: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
  },
  listTitle: { paddingHorizontal: t.layout.tileInset, paddingTop: 14 },
}));
