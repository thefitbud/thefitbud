import { View } from "react-native";
import { mealTimeLabel } from "./today/mealTime";
import type { MealAssignment } from "@fitbud/contracts";
import { formatKcal } from "@fitbud/core";
import { BottomSheet } from "../components/BottomSheet";
import { Button } from "../components/Button";
import { CoachNoteCard } from "../components/CoachNoteCard";
import { FactList } from "../components/FactList";
import { Text } from "../components/Text";
import { plannedRowsFromAssignment } from "../lib/plannedMealItems";
import { createThemedStyles } from "../providers/ThemeProvider";
import { amountWithUnit } from "./food/logLines";
import { cleanFoodLabel } from "./mealHelpers";
import { nutrientsFromMealPrescription } from "./nutrition";

/**
 * Read-only planned meal detail (TR-07j without its actions; D-W12-7, Z12-39).
 *
 * Opened from a planned meal on a future day: what the coach planned, item by
 * item, and nothing to log. It takes the host screen's theme rather than
 * opting in to the system scheme on its own, so it always matches the screen
 * under it.
 */
export function PlannedMealSheet({
  meal,
  coachName,
  onClose,
  actions,
}: {
  meal: MealAssignment;
  coachName: string;
  timeZone: string;
  onClose: () => void;
  /**
   * TR-07j: a meal that is open to log offers both actions here. Left out on a
   * future day and for a meal whose window has not opened (read-only).
   */
  actions?: { onEaten: () => void; onDifferent: () => void };
}) {
  const styles = useStyles();
  const rows = plannedRowsFromAssignment(meal);
  const macros = nutrientsFromMealPrescription(meal);
  // A meal with no listed foods (instructions only) has no totals to show.
  const kcalKnown = rows.length > 0 && (!macros.unknown || macros.kcal > 0);
  const subtitle = [
    mealTimeLabel(meal) ? `Planned for ${mealTimeLabel(meal)}` : "Planned",
    kcalKnown ? formatKcal(macros.kcal) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const instructions = meal.prescription.instructions?.trim();

  return (
    <BottomSheet
      visible
      title={cleanFoodLabel(meal.mealName)}
      subtitle={subtitle}
      onDismiss={onClose}
    >
      {rows.length > 0 ? (
        <FactList
          items={rows.map((row) => ({
            title: row.label,
            caption: amountWithUnit(row.quantity, row.unitLabel),
            value: row.kcalPreview != null ? formatKcal(row.kcalPreview) : undefined,
          }))}
        />
      ) : null}
      {instructions ? (
        <View style={styles.note}>
          <CoachNoteCard coachName={coachName} note={instructions} />
        </View>
      ) : null}

      <Text variant="caption" style={styles.foot}>
        {kcalKnown
          ? `P ${macros.protein} g · C ${macros.carbs} g · F ${macros.fat} g · from ${coachName}’s plan`
          : `From ${coachName}’s plan`}
      </Text>
      {actions ? (
        <View style={styles.actions}>
          <Button label="Eaten as planned" onPress={actions.onEaten} />
          <Button label="Something different" variant="tint" onPress={actions.onDifferent} />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  note: { marginTop: 10 },
  foot: { marginTop: 12 },
  actions: { gap: 9, marginTop: 16 },
}));
