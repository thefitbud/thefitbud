import { View } from "react-native";
import type { MealAssignment, MealComplianceLoggedItem } from "@fitbud/contracts";
import { formatCivilDate, formatClockTime, formatLocalDate, formatNumber } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { FactList } from "../../components/FactList";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { mealEditUntilLabel, type MealEditState } from "../mealActions";
import { cleanFoodLabel } from "../mealHelpers";
import { amountWithUnit, formatAmount } from "./logLines";

/** How a changed meal was logged, as the row and this sheet name it. */
export function deviationLabel(kind: string | null | undefined): string {
  if (kind === "logged_foods") return "Logged myself";
  if (kind === "restaurant") return "Ate out";
  return "Changed";
}

function itemAmount(item: MealComplianceLoggedItem): string | null {
  const serving = item.servingLabel ? cleanFoodLabel(item.servingLabel) : null;
  if (item.quantity != null && item.quantity !== 1) {
    return serving ? amountWithUnit(item.quantity, serving) : formatAmount(item.quantity);
  }
  return serving;
}

/**
 * A logged meal (opened from its card or the TR-26f toast's View): what was
 * logged, item by item, with its kcal. For 24 hours the trainee can Edit it,
 * Add photo or Remove this log (TR-07n); after that it is read only with a way
 * to ask the coach (TR-07n7). Every button comes from the server's
 * `editableUntil` / `canRemove` (`MealEditState`).
 */
export function LoggedMealSheet({
  meal,
  coachName,
  timeZone,
  waitingToSend,
  onClose,
  onClosed,
  edit,
  onEdit,
  onAddPhoto,
  onRemove,
  onAskCoach,
}: {
  meal: MealAssignment;
  coachName: string;
  timeZone: string;
  /** Saved on this phone, not sent: the server's copy is not here yet. */
  waitingToSend: boolean;
  onClose: () => void;
  /** iOS: the sheet has finished leaving (open the next screen from here). */
  onClosed?: () => void;
  edit?: MealEditState;
  onEdit?: () => void;
  onAddPhoto?: () => void;
  onRemove?: () => void;
  onAskCoach?: () => void;
}) {
  const styles = useStyles();
  const theme = useTheme();
  const compliance = meal.compliance;
  const items = compliance?.loggedItems ?? [];
  const kcal = compliance?.loggedTotals?.energyKcal ?? null;
  const totals = compliance?.loggedTotals;
  const macrosKnown =
    totals != null && (totals.proteinG != null || totals.carbsG != null || totals.fatG != null);
  const loggedDay = compliance ? formatLocalDate(new Date(compliance.loggedAt), timeZone) : null;
  const dayLead =
    loggedDay && loggedDay !== formatLocalDate(new Date(), timeZone)
      ? `${formatCivilDate(loggedDay, { includeWeekday: true })} \u00b7 `
      : "";
  const how =
    meal.status === "modified"
      ? compliance?.deviationKind === "portion_adjustment" || !compliance?.deviationKind
        ? "Changed from the plan"
        : deviationLabel(compliance.deviationKind)
      : "Eaten as planned";
  const subtitle = waitingToSend
    ? "Saved on your phone \u00b7 not sent yet"
    : compliance
      ? `${dayLead}${dayLead ? "logged" : how + " \u00b7 logged"} ${formatClockTime(
          compliance.loggedAt,
          timeZone,
        )}`
      : null;
  const coachFirst = coachName.trim().split(/\s+/)[0] || "Your coach";

  return (
    <BottomSheet
      visible
      title={cleanFoodLabel(meal.mealName)}
      subtitle={subtitle ?? undefined}
      onDismiss={onClose}
      onClosed={onClosed}
    >
      <View testID="logged-meal-sheet">
      {items.length > 0 ? (
        <FactList
          items={items.map((item) => ({
            title: cleanFoodLabel(item.name),
            caption: itemAmount(item),
            value:
              item.energyKcal != null
                ? `${formatNumber(Math.round(item.energyKcal))} kcal`
                : undefined,
          }))}
        />
      ) : compliance?.notes ? (
        <Text variant="body" tone="ink2">
          {compliance.notes}
        </Text>
      ) : null}

      {kcal != null ? (
        <View style={styles.total}>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Total</Text>
            {macrosKnown ? (
              <Text variant="caption">
                P {formatNumber(Math.round(totals?.proteinG ?? 0))} g · C{" "}
                {formatNumber(Math.round(totals?.carbsG ?? 0))} g · F{" "}
                {formatNumber(Math.round(totals?.fatG ?? 0))} g
              </Text>
            ) : null}
          </View>
          <Text variant="numberMd">{`${formatNumber(kcal)} kcal`}</Text>
        </View>
      ) : null}
      {edit?.canEdit || edit?.locked ? null : (
        <Text variant="caption" style={styles.hint}>{`${coachName} sees the changes`}</Text>
      )}

      {edit?.canEdit && edit.until ? (
        <Text variant="caption" style={styles.hint} testID="logged-meal-editable">
          {`Editable until ${mealEditUntilLabel(edit.until, timeZone)} · ${coachFirst} sees any change`}
        </Text>
      ) : null}
      {edit?.canEdit ? (
        <View style={styles.actions}>
          {onEdit ? (
            <Button label="Edit" onPress={onEdit} testID="logged-meal-edit" />
          ) : null}
          {onAddPhoto ? (
            <Button
              label="Add photo"
              variant="tint"
              onPress={onAddPhoto}
              testID="logged-meal-add-photo"
            />
          ) : null}
          {edit.canRemove && onRemove ? (
            <LinkButton
              label="Remove this log"
              danger
              onPress={onRemove}
              style={styles.center}
              testID="logged-meal-remove"
            />
          ) : null}
        </View>
      ) : null}
      {edit?.locked ? (
        <View style={styles.actions}>
          <View style={styles.lock} testID="logged-meal-locked">
            <Glyph name="lock" size={16} color={theme.colors.ink3} />
            <Text variant="caption" style={styles.flex}>
              Logged entries can be changed for 24 hours.
            </Text>
          </View>
          {onAskCoach ? (
            <Button
              label={`Ask ${coachFirst} to fix it`}
              variant="tint"
              onPress={onAskCoach}
              testID="logged-meal-ask-coach"
            />
          ) : null}
        </View>
      ) : null}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  flex: { flex: 1, minWidth: 0 },
  total: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginTop: 14,
    paddingHorizontal: 14,
  },
  hint: { marginTop: 14 },
  actions: { gap: 9, marginTop: 16 },
  center: { alignSelf: "center" },
  lock: { alignItems: "center", flexDirection: "row", gap: t.spacing.sm },
}));
