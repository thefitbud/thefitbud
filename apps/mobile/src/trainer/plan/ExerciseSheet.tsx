import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import type { ExerciseLibraryItem, WorkoutDay, WorkoutExercise } from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { ChoiceChips } from "../../components/ChoiceChips";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { IconTile } from "../../components/IconTile";
import { LinkButton } from "../../components/LinkButton";
import { SearchField } from "../../components/SearchField";
import { NumberBox, NumberRow, StepperRow } from "../../components/StepperRow";
import { Text } from "../../components/Text";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  equipmentText,
  exerciseLine,
  LibraryRow,
  LibraryRows,
  MUSCLE_OPTIONS,
  useExerciseLibrary,
  useLast,
  type MuscleFilter,
} from "./library";
import {
  exerciseFromLibrary,
  kgLabel,
  kgOf,
  PLAN_LIMITS,
  setsMatch,
  swapExercise,
  withSetCount,
} from "./planEdit";
import { plural, setsLine, weekdayName } from "./planModel";
import { EditFooter, SumBand } from "./SheetParts";

/** The session the exercise is in, and the exercise; none opens the library first. */
export type ExerciseTarget = { session: WorkoutDay; exercise: WorkoutExercise | null };

type Props = {
  onDismiss: () => void;
  /** `place` is where it stands in the session, 1 = first. */
  onSave: (sessionId: string, exercise: WorkoutExercise, place: number) => void;
  onRemove: (sessionId: string, exercise: WorkoutExercise) => void;
};

/**
 * One exercise: how many sets, reps and how heavy. Adding one starts in the
 * library, swapping one lists exercises that train the same movement; both
 * stay in this sheet, because iOS cannot swap two.
 */
export function ExerciseSheet({ target, ...props }: Props & { target: ExerciseTarget | null }) {
  const shown = useLast(target);
  const [opened, setOpened] = useState(0);
  const [was, setWas] = useState<ExerciseTarget | null>(null);
  if (target !== was) {
    setWas(target);
    if (target) setOpened(opened + 1);
  }
  return shown ? (
    <Sheet key={opened} visible={target != null} target={target ?? shown} {...props} />
  ) : null;
}

function Sheet({
  visible,
  target,
  onDismiss,
  onSave,
  onRemove,
}: Props & { visible: boolean; target: ExerciseTarget }) {
  const { session, exercise } = target;
  const [form, setForm] = useState(exercise);
  const [view, setView] = useState<"library" | "form" | "swap">(exercise ? "form" : "library");
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleFilter>("all");
  const total = session.exercises.length + (exercise ? 0 : 1);
  const [place, setPlace] = useState(exercise?.order ?? total);
  const where = [session.weekday == null ? null : weekdayName(session.weekday), session.name]
    .filter(Boolean)
    .join(" · ");
  const inLibrary = view === "library" || !form;

  return (
    <BottomSheet
      visible={visible}
      title={
        inLibrary ? "Add exercise" : view === "swap" ? "Swap exercise" : exercise ? "Edit exercise" : "Sets and reps"
      }
      subtitle={where}
      onDismiss={onDismiss}
      pinned={
        inLibrary ? (
          <LibrarySearch
            query={query}
            onQuery={setQuery}
            muscle={muscle}
            onMuscle={setMuscle}
          />
        ) : undefined
      }
      footer={
        view === "form" && form ? (
          <EditFooter
            disabled={!form.name.trim()}
            problem={form.name.trim() ? null : "Give the exercise a name to save it."}
            onSave={() =>
              onSave(
                session.id,
                {
                  ...form,
                  name: form.name.trim(),
                  instructions: form.instructions?.trim() || null,
                },
                place,
              )
            }
            cancelLabel={exercise ? "Cancel" : "Back to library"}
            onCancel={exercise ? onDismiss : () => setView("library")}
            removeLabel="Remove exercise"
            onRemove={exercise ? () => onRemove(session.id, exercise) : undefined}
          />
        ) : undefined
      }
    >
      {inLibrary ? (
        <Library
          query={query}
          muscle={muscle}
          enabled={visible}
          onPick={(item) => {
            setForm(exerciseFromLibrary(item, total));
            setView("form");
          }}
          onOwn={(name) => {
            setForm({
              id: createIdempotencyKey(),
              order: total,
              name,
              instructions: null,
              primaryMuscles: [],
              secondaryMuscles: [],
              equipment: [],
              difficulty: null,
              setTargets: withSetCount([], 3),
            });
            setView("form");
          }}
        />
      ) : view === "swap" ? (
        <Swap
          exercise={form}
          onBack={() => setView("form")}
          onPick={(item) => {
            setForm(swapExercise(form, item));
            setView("form");
          }}
        />
      ) : (
        <Form
          form={form}
          onChange={setForm}
          place={place}
          total={total}
          onPlace={setPlace}
          where={where}
          onSwap={form.sourceExerciseLibraryItemId ? () => setView("swap") : undefined}
        />
      )}
    </BottomSheet>
  );
}

function LibrarySearch({
  query,
  onQuery,
  muscle,
  onMuscle,
}: {
  query: string;
  onQuery: (next: string) => void;
  muscle: MuscleFilter;
  onMuscle: (next: MuscleFilter) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.search}>
      <SearchField value={query} onChangeText={onQuery} placeholder="Search exercises" />
      <ChoiceChips
        label="Muscle"
        options={MUSCLE_OPTIONS}
        value={[muscle]}
        onToggle={onMuscle}
      />
    </View>
  );
}

function Library({
  query,
  muscle,
  enabled,
  onPick,
  onOwn,
}: {
  query: string;
  muscle: MuscleFilter;
  enabled: boolean;
  onPick: (item: ExerciseLibraryItem) => void;
  /** An exercise the library does not have, by its name. */
  onOwn: (name: string) => void;
}) {
  const styles = useStyles();
  const list = useExerciseLibrary(query, muscle, enabled);
  const own = query.trim().slice(0, 120);
  const known = list.items.some((item) => item.name.toLowerCase() === own.toLowerCase());
  return (
    <View style={styles.library}>
      <LibraryRows list={list} empty="No exercises match.">
        {(item, index) => (
          <LibraryRow
            key={item.id}
            icon="lift"
            title={item.name}
            line={exerciseLine(item)}
            divider={index > 0}
            end="plus"
            onPress={() => onPick(item)}
          />
        )}
      </LibraryRows>
      {own && !list.loading && !known ? (
        <LibraryRow
          icon="plus"
          title={`Add “${own}”`}
          line="Your own exercise, not in the library"
          divider={list.items.length > 0}
          end="plus"
          onPress={() => onOwn(own)}
        />
      ) : null}
    </View>
  );
}

function Swap({
  exercise,
  onBack,
  onPick,
}: {
  exercise: WorkoutExercise;
  onBack: () => void;
  onPick: (item: ExerciseLibraryItem) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [items, setItems] = useState<ExerciseLibraryItem[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const id = exercise.sourceExerciseLibraryItemId;
  useEffect(() => {
    if (!id) return;
    let live = true;
    setFailed(null);
    api.getExerciseAlternatives(id).then(
      (result) => {
        if (live) setItems(result.items);
      },
      (err: unknown) => {
        reportError("plan-editor.alternatives", err);
        if (live) setFailed(userFacingMessage(err, { fallback: "Couldn't load other exercises." }));
      },
    );
    return () => {
      live = false;
    };
  }, [api, id, attempt]);
  const kept = exercise.setTargets.some((set) => set.loadLabel)
    ? "Sets and reps stay. The weight is cleared, so set it again."
    : "Sets and reps stay.";
  return (
    <View>
      <SumBand
        over="Instead of"
        title={exercise.name}
        under={`${setsLine(exercise.setTargets)}. ${kept}`}
      />
      {failed ? (
        <View style={styles.state}>
          <Text variant="body" tone="ink2">
            {failed}
          </Text>
          <LinkButton label="Try again" onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : items == null ? (
        <Text variant="body" tone="ink2" style={styles.state} accessibilityLiveRegion="polite">
          Loading exercises that train the same movement…
        </Text>
      ) : items.length === 0 ? (
        <Text variant="body" tone="ink2" style={styles.state}>
          The library has no other exercise for this movement.
        </Text>
      ) : (
        items.map((item, index) => (
          <LibraryRow
            key={item.id}
            icon="swap"
            title={item.name}
            line={equipmentText(item.equipment)}
            divider={index > 0}
            onPress={() => onPick(item)}
          />
        ))
      )}
      <LinkButton label={`Keep ${exercise.name}`} onPress={onBack} style={styles.link} />
    </View>
  );
}

function Form({
  form,
  onChange,
  place,
  total,
  onPlace,
  where,
  onSwap,
}: {
  form: WorkoutExercise;
  onChange: (next: WorkoutExercise) => void;
  place: number;
  total: number;
  onPlace: (next: number) => void;
  where: string;
  onSwap?: (() => void) | undefined;
}) {
  const styles = useStyles();
  const sets = [...form.setTargets].sort((a, b) => a.order - b.order);
  // Sets that already differ open one by one, so nothing is evened out unasked.
  const [each, setEach] = useState(() => !setsMatch(sets));
  const first = sets[0];
  const every = (patch: Partial<(typeof sets)[number]>) =>
    onChange({ ...form, setTargets: sets.map((set) => ({ ...set, ...patch })) });
  const reps = sets.reduce((sum, set) => sum + (set.reps ?? 0), 0);

  return (
    <View>
      {form.sourceExerciseLibraryItemId ? (
        <View style={styles.identity}>
          <IconTile icon="lift" />
          <View style={styles.copy}>
            <Text variant="bodyStrong">{form.name}</Text>
            {exerciseLine(form) ? (
              <Text variant="caption">{exerciseLine(form)}</Text>
            ) : null}
          </View>
          {onSwap ? (
            <LinkButton
              label="Swap"
              arrow
              accessibilityLabel={`Swap ${form.name}`}
              onPress={onSwap}
              style={styles.link}
            />
          ) : null}
        </View>
      ) : (
        <Field
          label="Exercise name"
          value={form.name}
          maxLength={120}
          onChangeText={(name) => onChange({ ...form, name })}
        />
      )}

      {each ? (
        <>
          {sets.map((set, index) => (
            <View key={set.id} style={styles.setRow}>
              <Text variant="bodyStrong" style={styles.setName}>{`Set ${index + 1}`}</Text>
              <View style={styles.setValues}>
                <NumberBox
                  label={`Set ${index + 1} reps`}
                  value={set.reps}
                  min={1}
                  max={100}
                  onChange={(value) =>
                    onChange({
                      ...form,
                      setTargets: sets.map((item) =>
                        item.id === set.id ? { ...item, reps: value } : item,
                      ),
                    })
                  }
                />
                <Text variant="caption">reps</Text>
                <SetWeight
                  label={`Set ${index + 1} weight in kg`}
                  value={set.loadLabel}
                  onChange={(loadLabel) =>
                    onChange({
                      ...form,
                      setTargets: sets.map((item) =>
                        item.id === set.id ? { ...item, loadLabel } : item,
                      ),
                    })
                  }
                />
                <RemoveSet
                  label={`Remove set ${index + 1}`}
                  disabled={sets.length === 1}
                  onPress={() =>
                    onChange({
                      ...form,
                      setTargets: sets
                        .filter((item) => item.id !== set.id)
                        .map((item, order) => ({ ...item, order: order + 1 })),
                    })
                  }
                />
              </View>
            </View>
          ))}
          <View style={styles.setLinks}>
            <LinkButton
              label="+ Add set"
              disabled={sets.length >= PLAN_LIMITS.sets}
              onPress={() =>
                onChange({ ...form, setTargets: withSetCount(sets, sets.length + 1) })
              }
              style={styles.link}
            />
            <LinkButton
              label="Same for every set"
              onPress={() => {
                every({
                  reps: first?.reps ?? null,
                  loadLabel: first?.loadLabel ?? null,
                  restSeconds: first?.restSeconds ?? null,
                });
                setEach(false);
              }}
              style={styles.link}
            />
          </View>
        </>
      ) : (
        <>
          <NumberRow
            label="Sets"
            value={sets.length}
            max={PLAN_LIMITS.sets}
            required
            onChange={(count) =>
              onChange({ ...form, setTargets: withSetCount(sets, count ?? 1) })
            }
          />
          <NumberRow
            divider
            label="Reps per set"
            value={first?.reps ?? null}
            start={10}
            max={100}
            onChange={(value) => every({ reps: value })}
          />
          <Weight
            value={first?.loadLabel ?? null}
            onChange={(loadLabel) => every({ loadLabel })}
          />
          <LinkButton label="Set each one" onPress={() => setEach(true)} style={styles.link} />
        </>
      )}
      <NumberRow
        divider
        label="Rest · sec"
        value={first?.restSeconds ?? null}
        start={60}
        step={15}
        min={0}
        max={600}
        onChange={(value) => every({ restSeconds: value })}
      />
      {total > 1 ? (
        <StepperRow
          divider
          label="Order"
          lessLabel="Earlier in the session"
          moreLabel="Later in the session"
          onLess={place > 1 ? () => onPlace(place - 1) : undefined}
          onMore={place < total ? () => onPlace(place + 1) : undefined}
        >
          {`${place} of ${total}`}
        </StepperRow>
      ) : null}
      <View style={styles.gap} />
      <SumBand
        over={where}
        title={setsLine(sets)}
        under={reps > 0 ? `${plural(reps, "rep")} across all sets` : null}
      />
      <View style={styles.gap} />
      <Field
        label="Instructions (optional)"
        accessibilityLabel="Instructions"
        value={form.instructions ?? ""}
        placeholder="How to do it, what to watch"
        multiline
        maxLength={2000}
        onChangeText={(instructions) => onChange({ ...form, instructions })}
      />
    </View>
  );
}

/** Kilos with steps, or a few words ("Bodyweight", "Moderate") where kilos don't fit. */
function Weight({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const styles = useStyles();
  const [words, setWords] = useState(() => Boolean(value?.trim()) && kgOf(value) == null);
  if (!words) {
    const kg = kgOf(value);
    return (
      <>
        <NumberRow
          divider
          label="Weight · kg"
          value={kg}
          step={2.5}
          start={5}
          min={0.5}
          max={500}
          decimals
          onChange={(next) => onChange(next == null ? null : kgLabel(next))}
        />
        <ChoiceChips
          label="Weight in words"
          style={styles.words}
          options={[
            { id: "Bodyweight", label: "Bodyweight" },
            { id: "", label: "Other…" },
          ]}
          value={[]}
          onToggle={(label) => {
            onChange(label || null);
            setWords(true);
          }}
        />
      </>
    );
  }
  return (
    <View style={styles.weightWords}>
      <Field
        label="Weight"
        value={value ?? ""}
        placeholder="Bodyweight, light band, moderate"
        maxLength={80}
        onChangeText={(text) => onChange(text || null)}
      />
      <LinkButton
        label="Use kg"
        onPress={() => {
          onChange(null);
          setWords(false);
        }}
        style={styles.link}
      />
    </View>
  );
}

/** A set's weight: kilos to type, or the words it already has. */
function SetWeight({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const styles = useStyles();
  if (value?.trim() && kgOf(value) == null) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${value}. Change to kg`}
        onPress={() => onChange(null)}
        style={styles.setWords}
      >
        <Text variant="caption" tone="ink" numberOfLines={2}>
          {value}
        </Text>
      </Pressable>
    );
  }
  return (
    <>
      <NumberBox
        label={label}
        value={kgOf(value)}
        min={0.5}
        max={500}
        decimals
        onChange={(next) => onChange(next == null ? null : kgLabel(next))}
      />
      <Text variant="caption">kg</Text>
    </>
  );
}

function RemoveSet({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.remove, disabled ? styles.faded : null]}
    >
      <Glyph name="close" size={16} color={colors.ink2} />
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  search: { gap: 9 },
  library: { minHeight: 320 },
  state: { gap: 6, paddingVertical: 14 },
  link: { minHeight: 44 },
  identity: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    marginBottom: 6,
  },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  setRow: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    columnGap: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  setName: { minWidth: 44 },
  setValues: { alignItems: "center", flexDirection: "row", gap: 6 },
  setWords: {
    justifyContent: "center",
    maxWidth: 96,
    minHeight: t.touchTarget,
    minWidth: t.touchTarget,
  },
  setLinks: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  remove: {
    alignItems: "center",
    height: t.touchTarget,
    justifyContent: "center",
    marginRight: -10,
    width: 40,
  },
  faded: { opacity: 0.35 },
  words: { justifyContent: "flex-end", marginBottom: 8 },
  weightWords: { borderTopColor: t.colors.line, borderTopWidth: 1, paddingTop: 12 },
  gap: { height: 14 },
}));
