/**
 * Sheets and dialogs of the active log (Z12-45): the exercise ⋯ menu (W-09),
 * the set sheet (W-13), "Finish early?" (W-16) and the confirm dialog used by
 * Discard (W-15) and "Pick up where you left off?" (W-18).
 */
import { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { BottomSheet } from "../../../components/BottomSheet";
import { Button, type ButtonVariant } from "../../../components/Button";
import { Glyph, type GlyphName } from "../../../components/Glyph";
import { LinkButton } from "../../../components/LinkButton";
import { ListRow } from "../../../components/ListRow";
import { Text } from "../../../components/Text";
import {
  createThemedStyles,
  useTheme,
} from "../../../providers/ThemeProvider";
import {
  MAX_LOAD_KG,
  MAX_REPS,
  isBodyweightLabel,
  plainKgFromLabel,
  type SetDraft,
} from "../../../workout/shared";
import type { UnloggedExercise } from "../../workoutSession";

export {
  MODAL_CLOSE_FALLBACK_MS,
  createModalCloseGate,
  useModalCloseGate,
  type ModalCloseGate,
} from "./modalCloseGate";

/* ------------------------------------------------------- exercise menu */

export function ExerciseMenuSheet({
  visible,
  name,
  planLine,
  coachFirst,
  canSkip,
  /** False when the plan exercise has no note, muscles or equipment. */
  showHowTo = true,
  onHowTo,
  onHistory,
  onAskCoach,
  onSkip,
  onDismiss,
  onClosed,
}: {
  visible: boolean;
  name: string;
  planLine: string;
  coachFirst: string;
  /** False once nothing of the exercise is left to do. */
  canSkip: boolean;
  showHowTo?: boolean;
  onHowTo: () => void;
  onHistory: () => void;
  /** Omitted when the screen has no way to open the coach message. */
  onAskCoach?: () => void;
  onSkip: () => void;
  onDismiss: () => void;
  /** iOS: Modal finished leaving — see `useModalCloseGate`. */
  onClosed?: () => void;
}) {
  const coach = coachFirst === "your coach" ? "Your coach" : coachFirst;
  const rows: Array<{
    icon: GlyphName;
    title: string;
    subtitle?: string;
    chevron?: boolean;
    onPress: () => void;
  }> = [
    ...(showHowTo
      ? [{ icon: "play" as const, title: "How to do it", onPress: onHowTo }]
      : []),
    { icon: "clock", title: "History and records", onPress: onHistory },
    ...(onAskCoach
      ? [
          {
            icon: "message" as const,
            title: `Ask ${coachFirst === "your coach" ? "your coach" : coachFirst} about this`,
            subtitle: "Opens a WhatsApp message you send",
            onPress: onAskCoach,
          },
        ]
      : []),
    ...(canSkip
      ? [
          {
            icon: "skip" as const,
            title: "Skip exercise",
            subtitle: `${coach} sees it as skipped`,
            chevron: false,
            onPress: onSkip,
          },
        ]
      : []),
  ];
  return (
    <BottomSheet
      visible={visible}
      title={name}
      subtitle={planLine || undefined}
      onDismiss={onDismiss}
      onClosed={onClosed}
    >
      <View>
        {rows.map((row, index) => (
          <ListRow
            key={row.title}
            flush
            divider={index > 0}
            icon={(color) => <Glyph name={row.icon} color={color} size={18} />}
            title={row.title}
            subtitle={row.subtitle}
            chevron={row.chevron ?? true}
            accessibilityLabel={row.subtitle ? `${row.title}. ${row.subtitle}` : row.title}
            onPress={row.onPress}
          />
        ))}
      </View>
    </BottomSheet>
  );
}

/* ------------------------------------------------------------ set sheet */

export type SetSheetMode = "logged" | "skipped" | "pending";

function cleanLoad(text: string): string {
  const cleaned = text.replace(",", ".").replace(/[^\d.]/g, "");
  const [whole = "", ...rest] = cleaned.split(".");
  const decimals = rest.join("").slice(0, 2);
  const next = rest.length > 0 ? `${whole}.${decimals}` : whole;
  return Number(next) > MAX_LOAD_KG ? String(MAX_LOAD_KG) : next;
}

function cleanReps(text: string): string {
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  return Number(digits) > MAX_REPS ? String(MAX_REPS) : digits;
}

/**
 * W-13. A logged set: change kg and reps, or mark it not done. A skipped set:
 * log it after all. A set still to do: skip it (the swipe action of W-08, for
 * anyone who cannot swipe).
 */
export function SetSheet({
  visible,
  mode,
  title,
  detail,
  set,
  coachFirst,
  onSave,
  onMarkNotDone,
  onSkip,
  onDismiss,
  onClosed,
}: {
  visible: boolean;
  mode: SetSheetMode;
  /** "Set 2 · Romanian deadlift". */
  title: string;
  /** "Logged 42.5 kg × 10 at 6:51 pm · PR", "Skipped", "Not logged yet". */
  detail: string;
  set: {
    prescribedReps: number | null;
    prescribedLoadLabel: string | null;
    actualReps: number | null;
    actualLoadLabel: string | null;
  } | null;
  coachFirst: string;
  onSave: (draft: SetDraft) => void;
  onMarkNotDone: () => void;
  onSkip: () => void;
  onDismiss: () => void;
  /** iOS: Modal finished leaving — see `useModalCloseGate`. */
  onClosed?: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const loadLabel =
    mode === "logged"
      ? (set?.actualLoadLabel ?? set?.prescribedLoadLabel)
      : set?.prescribedLoadLabel;
  const bodyweight = isBodyweightLabel(loadLabel);
  const plainKg = plainKgFromLabel(loadLabel);
  // A load that is neither bodyweight nor one plain weight ("RPE 7") stays as it is.
  const kgEditable = !bodyweight && plainKg !== "";
  const startReps =
    mode === "logged" ? (set?.actualReps ?? set?.prescribedReps) : set?.prescribedReps;
  const [load, setLoad] = useState(plainKg);
  const [reps, setReps] = useState(startReps != null ? String(startReps) : "");
  const [focus, setFocus] = useState<"load" | "reps" | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLoad(plainKg);
    setReps(startReps != null ? String(startReps) : "");
    setFocus(null);
    // Reset only when the sheet opens on a set.
  }, [visible, title]);

  const repsValid = reps.trim() !== "" && Number(reps) >= 1;
  const loadValid = !kgEditable || (load.trim() !== "" && Number.isFinite(Number(load)));
  const coach = coachFirst === "your coach" ? "Your coach" : coachFirst;

  return (
    <BottomSheet
      visible={visible}
      title={title}
      subtitle={detail}
      onDismiss={onDismiss}
      onClosed={onClosed}
    >
      {mode !== "pending" ? (
        <>
          <View style={styles.fields}>
            {kgEditable ? (
              <View style={styles.flex1}>
                <Text variant="bodyStrong" style={styles.fieldLabel}>
                  Weight · kg
                </Text>
                <TextInput
                  accessibilityLabel="Weight you used, in kg"
                  value={load}
                  onChangeText={(text) => setLoad(cleanLoad(text))}
                  onFocus={() => setFocus("load")}
                  onBlur={() => setFocus(null)}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  selectTextOnFocus
                  maxLength={6}
                  placeholderTextColor={theme.colors.ink4}
                  style={[styles.input, focus === "load" ? styles.inputFocus : null]}
                />
              </View>
            ) : null}
            <View style={styles.flex1}>
              <Text variant="bodyStrong" style={styles.fieldLabel}>
                Reps
              </Text>
              <TextInput
                accessibilityLabel="Reps you did"
                value={reps}
                onChangeText={(text) => setReps(cleanReps(text))}
                onFocus={() => setFocus("reps")}
                onBlur={() => setFocus(null)}
                keyboardType="number-pad"
                inputMode="numeric"
                selectTextOnFocus
                maxLength={3}
                placeholderTextColor={theme.colors.ink4}
                style={[styles.input, focus === "reps" ? styles.inputFocus : null]}
              />
            </View>
          </View>
          <Text variant="caption">
            {mode === "logged"
              ? `${coach} sees the set as you last saved it.`
              : `${coach} sees it as skipped until you log it.`}
          </Text>
          <View style={styles.actions}>
            <Button
              label={mode === "logged" ? "Save changes" : "Log set"}
              disabled={!repsValid || !loadValid}
              onPress={() => onSave({ load, reps, bodyweight })}
            />
            {mode === "logged" ? (
              <Button label="Mark not done" variant="secondary" onPress={onMarkNotDone} />
            ) : null}
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          <Button label="Skip set" variant="secondary" onPress={onSkip} />
          <Button label="Keep it" variant="text" onPress={onDismiss} />
        </View>
      )}
    </BottomSheet>
  );
}

/* --------------------------------------------------------- finish early */

const RPE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const RPE_ANCHORS: Record<number, string> = {
  1: "Very easy",
  5: "Hard",
  10: "Max effort",
};

/** W-16: what is not logged, with "Go to" for each exercise. */
export function FinishSheet({
  visible,
  unlogged,
  notLogged,
  total,
  coachFirst,
  requireRpe,
  sessionRpe,
  onPickRpe,
  onGoTo,
  onFinish,
  onDismiss,
  onClosed,
}: {
  visible: boolean;
  unlogged: readonly UnloggedExercise[];
  notLogged: number;
  total: number;
  coachFirst: string;
  requireRpe: boolean;
  sessionRpe: number | null;
  onPickRpe: (value: number) => void;
  onGoTo: (row: UnloggedExercise) => void;
  onFinish: () => void;
  onDismiss: () => void;
  /** iOS: Modal finished leaving — see `useModalCloseGate`. */
  onClosed?: () => void;
}) {
  const styles = useStyles();
  const early = notLogged > 0;
  const coach = coachFirst === "your coach" ? "Your coach" : coachFirst;
  return (
    <BottomSheet
      visible={visible}
      title={early ? "Finish early?" : "Finish workout?"}
      subtitle={
        early
          ? `${notLogged} of ${total} sets aren’t logged. ${coach} will see which sets you did.`
          : undefined
      }
      onDismiss={onDismiss}
      onClosed={onClosed}
    >
      {early ? (
        <View style={styles.group}>
          {unlogged.map((row, index) => (
            <View
              key={row.exerciseExecutionId}
              style={[styles.feRow, index > 0 ? styles.rule : null]}
            >
              <View style={styles.flex1}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {row.name}
                </Text>
                <Text variant="caption">
                  {row.detail}
                </Text>
              </View>
              <LinkButton
                label="Go to"
                accessibilityLabel={`Go to ${row.name}`}
                onPress={() => onGoTo(row)}
              />
            </View>
          ))}
        </View>
      ) : null}
      {requireRpe ? (
        <View>
          <Text variant="bodyStrong" style={styles.fieldLabel}>
            How hard was the session?
          </Text>
          <View style={styles.rpeRow}>
            {RPE_VALUES.map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: sessionRpe === value }}
                accessibilityLabel={`RPE ${value}${RPE_ANCHORS[value] ? ` · ${RPE_ANCHORS[value]}` : ""}`}
                onPress={() => onPickRpe(value)}
                style={[styles.rpeChip, sessionRpe === value ? styles.rpeChipOn : null]}
              >
                <Text
                  style={[
                    styles.rpeText,
                    sessionRpe === value ? styles.rpeTextOn : null,
                  ]}
                >
                  {value}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text variant="caption" style={styles.topGap}>
            1 · Very easy … 10 · Max effort
          </Text>
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={early ? "Finish anyway" : "Finish workout"}
          disabled={requireRpe && sessionRpe == null}
          onPress={onFinish}
        />
        <Button label="Keep going" variant="secondary" onPress={onDismiss} />
      </View>
    </BottomSheet>
  );
}

/* --------------------------------------------------------------- dialog */

export type DialogAction = {
  label: string;
  variant?: ButtonVariant;
  onPress: () => void;
};

/** A question with its answers (W-15, W-18), drawn as the prototype's sheet. */
export function ConfirmDialog({
  visible,
  title,
  body,
  actions,
  onDismiss,
  onClosed,
}: {
  visible: boolean;
  title: string;
  body: string;
  actions: readonly DialogAction[];
  /** Hardware back, Close and a tap outside. */
  onDismiss: () => void;
  /** iOS: Modal finished leaving — see `useModalCloseGate`. */
  onClosed?: () => void;
}) {
  const styles = useStyles();
  return (
    <BottomSheet visible={visible} title={title} onDismiss={onDismiss} onClosed={onClosed}>
      <Text variant="body" tone="ink2">
        {body}
      </Text>
      <View style={styles.actions}>
        {actions.map((action) => (
          <Button
            key={action.label}
            label={action.label}
            variant={action.variant ?? "primary"}
            onPress={action.onPress}
          />
        ))}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  flex1: { flex: 1, minWidth: 0 },
  topGap: { marginTop: 4 },
  group: {
    backgroundColor: t.colors.inset,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    paddingHorizontal: t.layout.tileInset,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  fields: { flexDirection: "row", gap: 10 },
  fieldLabel: { fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    color: t.colors.ink,
    fontSize: 20,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
    height: 50,
    paddingHorizontal: 14,
    textAlign: "center",
  },
  inputFocus: { borderColor: t.colors.brand, borderWidth: 2 },
  actions: { gap: 8, marginTop: 4 },
  feRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 60,
    paddingVertical: 10,
  },
  rpeRow: { flexDirection: "row", gap: 4 },
  rpeChip: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 11,
    flex: 1,
    height: t.touchTarget,
    justifyContent: "center",
  },
  rpeChipOn: { backgroundColor: t.colors.solid },
  rpeText: {
    color: t.colors.brandInk,
    fontSize: 13,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
  },
  rpeTextOn: { color: t.colors.onSolid },
}));
