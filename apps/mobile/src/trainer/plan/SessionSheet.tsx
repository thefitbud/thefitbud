import { useState } from "react";
import { View } from "react-native";
import type { PlanContent, WorkoutDay } from "@fitbud/contracts";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { useLast } from "./library";
import { sessionOn } from "./planEdit";
import { weekdayName } from "./planModel";
import { DayChips, EditFooter, FieldLabel } from "./SheetParts";

/** A session's name, day and coach note. Its exercises are edited on the page. */
export function SessionSheet({
  session,
  isNew,
  content,
  onDismiss,
  onSave,
  onCopy,
  onRemove,
}: {
  session: WorkoutDay | null;
  isNew: boolean;
  content: PlanContent;
  onDismiss: () => void;
  onSave: (next: WorkoutDay) => void;
  /** Saves the session as it stands in the form, and a copy of it. Left out when the plan is full. */
  onCopy?: ((session: WorkoutDay) => void) | undefined;
  /** Left out when it is the last thing in the plan. */
  onRemove?: ((session: WorkoutDay) => void) | undefined;
}) {
  const shown = useLast(session);
  return (
    <>
      {shown ? (
        <Sheet
          key={shown.id}
          visible={session != null}
          session={shown}
          isNew={isNew}
          content={content}
          onDismiss={onDismiss}
          onSave={onSave}
          onCopy={onCopy}
          onRemove={onRemove}
        />
      ) : null}
    </>
  );
}

function Sheet({
  visible,
  session,
  isNew,
  content,
  onDismiss,
  onSave,
  onCopy,
  onRemove,
}: {
  visible: boolean;
  session: WorkoutDay;
  isNew: boolean;
  content: PlanContent;
  onDismiss: () => void;
  onSave: (next: WorkoutDay) => void;
  onCopy?: ((session: WorkoutDay) => void) | undefined;
  onRemove?: ((session: WorkoutDay) => void) | undefined;
}) {
  const styles = useStyles();
  const [form, setForm] = useState(session);
  const [open, setOpen] = useState(visible);
  // Opened again on the same session: start from what is stored.
  if (open !== visible) {
    setOpen(visible);
    if (visible) setForm(session);
  }
  const other = form.weekday == null ? undefined : sessionOn(content, form.weekday, form.id);
  const name = form.name.trim();
  const next: WorkoutDay = { ...form, name, instructions: form.instructions?.trim() || null };
  return (
    <BottomSheet
      visible={visible}
      title={isNew ? "Add session" : "Edit session"}
      onDismiss={onDismiss}
      footer={
        <EditFooter
          disabled={!name}
          problem={name ? null : "Give the session a name to save it."}
          onSave={() => onSave(next)}
          onCancel={onDismiss}
          removeLabel="Remove session"
          onRemove={!isNew && onRemove ? () => onRemove(session) : undefined}
        />
      }
    >
      <View>
        <Field
          label="Session name"
          value={form.name}
          placeholder="Upper body A"
          maxLength={120}
          onChangeText={(value) => setForm({ ...form, name: value })}
        />
        <FieldLabel>Day</FieldLabel>
        <DayChips
          value={form.weekday == null ? [] : [form.weekday]}
          onToggle={(weekday) => setForm({ ...form, weekday })}
          taken={(weekday) => sessionOn(content, weekday, form.id)?.name}
        />
        {other ? (
          <Text variant="caption" style={styles.hint}>
            {!isNew && session.weekday != null && session.weekday !== form.weekday
              ? `${other.name} is on ${weekdayName(form.weekday!)}. It moves to ${weekdayName(session.weekday)}.`
              : `${other.name} is already on ${weekdayName(form.weekday!)}. Both will be planned for that day.`}
          </Text>
        ) : null}
        <View style={styles.gap} />
        <Field
          label="Coach note (optional)"
          accessibilityLabel="Coach note"
          value={form.instructions ?? ""}
          placeholder="Shown above the exercises"
          multiline
          maxLength={2000}
          onChangeText={(value) => setForm({ ...form, instructions: value })}
        />
        {!isNew && onCopy ? (
          <Button
            label="Copy to another day"
            variant="tint"
            disabled={!name}
            onPress={() => onCopy(next)}
            style={styles.copy}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  hint: { marginHorizontal: 2, marginTop: 8 },
  gap: { height: 16 },
  copy: { marginTop: 8 },
}));
