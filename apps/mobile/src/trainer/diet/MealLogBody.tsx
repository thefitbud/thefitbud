import { View } from "react-native";
import type { MealAssignment } from "@fitbud/contracts";
import { formatKcal, formatNumber } from "@fitbud/core";
import { CompareBand } from "../../components/CompareBand";
import { Glyph } from "../../components/Glyph";
import { SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Text } from "../../components/Text";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { clientEditMarker } from "../activity/model";
import { foodPortion, kcalText, mealTotals } from "../plan/planModel";
import { dietMealBadge, mealKcalPair } from "./model";

type FoodRow = { key: string; name: string; portion: string | null; kcal: string | null };

function plannedFoods(meal: MealAssignment): FoodRow[] {
  return meal.prescription.items.map((item, index) => ({
    key: `plan-${index}`,
    name: cleanFoodLabel(item.name),
    portion: foodPortion(item),
    kcal: kcalText(mealTotals([{ ...meal.prescription, items: [item] }])),
  }));
}

function loggedFoods(meal: MealAssignment): FoodRow[] {
  return (meal.compliance?.loggedItems ?? []).map((item, index) => ({
    key: `log-${index}`,
    name: cleanFoodLabel(item.name),
    portion:
      [
        item.quantity != null && item.quantity !== 1 ? `${formatNumber(item.quantity)} ×` : null,
        item.servingLabel,
      ]
        .filter(Boolean)
        .join(" ") || null,
    kcal: item.energyKcal != null ? formatKcal(Math.round(item.energyKcal)) : null,
  }));
}

/**
 * A client's meal for the coach: planned beside logged kcal, the foods of
 * each side, the client's own note and what an edit changed.
 */
export function MealLogBody({
  meal,
  displayName,
  first,
  zone,
}: {
  meal: MealAssignment;
  displayName: string;
  first: string;
  /** The client's time zone, for the time of an edit. */
  zone: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const badge = dietMealBadge(meal);
  const { logged, planned } = mealKcalPair(meal);
  const edit = clientEditMarker(meal.compliance, displayName, zone);
  const note = meal.compliance?.notes?.trim() || null;
  const ate = loggedFoods(meal);
  const plan = plannedFoods(meal);
  const asPlanned = badge.kind === "as_planned";
  const loggedText =
    badge.kind === "skipped"
      ? "Skipped"
      : logged == null
        ? badge.kind === "not_due"
          ? "Not due yet"
          : "Not logged"
        : // Only the energy is known for food eaten out: no macros were logged.
          `${formatKcal(logged)}${badge.kind === "ate_out" ? " only" : ""}`;
  return (
    <View style={styles.body}>
      <CompareBand
        planned={planned > 0 ? formatKcal(planned) : "–"}
        logged={asPlanned && logged === planned ? formatKcal(planned) : loggedText}
      />
      {edit ? (
        <View style={styles.edit} testID="diet-sheet-client-edit">
          <Glyph name="edit" size={18} color={colors.brandInk} />
          <View style={styles.flex}>
            <Text variant="bodyStrong">{edit.by}</Text>
            {edit.was ? <Text variant="caption">{edit.was}</Text> : null}
          </View>
        </View>
      ) : null}
      {note ? <Notice icon="message" text={`${first}: “${note}”`} /> : null}
      {ate.length > 0 && !asPlanned ? <Foods title={`${first} ate`} rows={ate} /> : null}
      {plan.length > 0 ? (
        <Foods title={asPlanned ? "Eaten as planned" : "On the plan"} rows={plan} />
      ) : null}
    </View>
  );
}

function Foods({ title, rows }: { title: string; rows: readonly FoodRow[] }) {
  const styles = useStyles();
  return (
    <View>
      <SectionTitle title={title} first style={styles.title} />
      {rows.map((row, index) => (
        <View key={row.key} style={[styles.row, index > 0 ? styles.rule : null]}>
          <View style={styles.flex}>
            <Text variant="bodyStrong">{row.name}</Text>
            {row.portion ? <Text variant="caption">{row.portion}</Text> : null}
          </View>
          {row.kcal ? <Text style={styles.kcal}>{row.kcal}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  body: { gap: 13 },
  flex: { flex: 1, minWidth: 0 },
  edit: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    flexDirection: "row",
    gap: 11,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 13,
  },
  title: { marginBottom: 2, marginHorizontal: 0 },
  row: { alignItems: "center", flexDirection: "row", gap: 12, minHeight: 54, paddingVertical: 8 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  kcal: { fontSize: 13, fontVariant: ["tabular-nums"], fontWeight: "600", lineHeight: 18 },
}));
