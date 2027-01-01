import type { EffectivePlanResponse, MealPrescription } from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import {
  dayMacrosFromScaledItems,
  formatCivilDate,
  formatHhMmTime,
  formatKcal,
  formatNumber,
} from "@fitbud/core";
import { useMemo } from "react";
import { View } from "react-native";
import type { EffectivePlanState } from "./TodayTab";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { HeaderBack } from "../components/HeaderBack";
import { IconTile } from "../components/IconTile";
import { Mast } from "../components/Mast";
import { Screen } from "../components/Screen";
import { Text } from "../components/Text";
import { weightText } from "../lib/foodServing";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { sortMealsByTime } from "./scheduledAssignments";
import { Glyph } from "../components/Glyph";
import { Bone } from "../motion/Bone";

type Props = {
  /**
   * The shell's four-state plan (CU24). `null` used to mean loading, which
   * is also what `planFromState` returns for `none` and `unavailable`, so
   * this screen spun forever after a failed load (BT15, D-W4-16).
   */
  planState: EffectivePlanState;
  /** Same handler as Today's pull-to-refresh. Required for the retry to be real. */
  onRetryPlan?: () => void;
  coachName?: string;
  onBack: () => void;
  onAskCoach?: () => void;
  /** Ignored: the overlay owns the whole screen (Z14-14). */
  insetTabBar?: boolean;
};

type Item = MealPrescription["items"][number];

function mealMacros(meal: MealPrescription) {
  const calculated = meal.items.map((item) =>
    "calculated" in item && item.calculated ? item.calculated : null,
  );
  return dayMacrosFromScaledItems(calculated);
}

/** Kcal of one food row from its own calculated nutrients; null when it has none. */
function itemKcal(item: Item): { kcal: number; unknown: boolean } | null {
  if (!("calculated" in item) || !item.calculated) return null;
  const totals = dayMacrosFromScaledItems([item.calculated]);
  return { kcal: totals.kcal, unknown: totals.unknown };
}

function itemLabel(item: Item): string {
  if ("label" in item && typeof item.label === "string" && item.label) {
    return item.label;
  }
  if ("name" in item && typeof item.name === "string" && item.name) {
    return item.name;
  }
  return "Item";
}

export function itemPortion(item: Item): string | null {
  if ("portionLabel" in item && typeof item.portionLabel === "string") {
    return item.portionLabel;
  }
  if ("serving" in item && item.serving?.label) {
    const qty =
      "snapshotKind" in item && item.snapshotKind === "calculated"
        ? item.quantityScaled / NUTRIENT_SCALE
        : 1;
    const weight = weightText(item.serving, qty);
    if (weight) return weight;
    const q =
      Math.abs(qty - 0.5) < 0.01
        ? "½"
        : Math.abs(qty - Math.round(qty)) < 0.01
          ? String(Math.round(qty))
          : qty.toFixed(2).replace(/\.?0+$/, "");
    return qty === 1 ? item.serving.label : `${q} × ${item.serving.label}`;
  }
  if ("servingLabel" in item && typeof item.servingLabel === "string") {
    return item.servingLabel;
  }
  return null;
}

/** The assigned plan on its own page, opened from Today and from Diet's book button. */
export function AssignedMealPlanScreen({
  planState,
  onRetryPlan,
  coachName = "Your coach",
  onBack,
  onAskCoach,
}: Props) {
  const coachFirst = coachName.split(/\s+/)[0] ?? coachName;
  return (
    // Dark follows the system (D-W12-12).
    <Screen
      v3
      chrome="app"
      title="Meal plan"
      mast={
        <Mast
          testID="assigned-plan-header"
          title="Meal plan"
          subtitle={`From ${coachFirst}`}
          leading={<HeaderBack label="Diet" accessibilityLabel="Back to Diet" onPress={onBack} />}
        />
      }
    >
      <View style={{ gap: 12 }}>
        <MealPlanContent
          planState={planState}
          coachName={coachName}
          onRetryPlan={onRetryPlan}
        />
        {onAskCoach ? <AskCoach coachFirst={coachFirst} onPress={onAskCoach} /> : null}
      </View>
    </Screen>
  );
}

function AskCoach({ coachFirst, onPress }: { coachFirst: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Button
      variant="tint"
      label={`Ask ${coachFirst}`}
      accessibilityLabel={`Ask ${coachFirst} about this plan`}
      icon={<Glyph name="message" color={theme.colors.brandInk} size={18} />}
      onPress={onPress}
    />
  );
}

/** The plan itself: a day's totals, then every meal with its foods. */
export function MealPlanContent({
  planState,
  onRetryPlan,
  coachName = "Your coach",
}: Pick<Props, "planState" | "onRetryPlan" | "coachName">) {
  const styles = useStyles();
  const effectivePlan: EffectivePlanResponse | null =
    planState.status === "loaded" ? planState.plan : null;
  const meals = sortMealsByTime(
    effectivePlan?.version?.content.mealPrescriptions ?? [],
  );
  const planTitle = effectivePlan?.plan?.title ?? "Your meal plan";
  const publishedAt = effectivePlan?.version?.publishedAt ?? effectivePlan?.version?.effectiveFrom;
  const sinceAt = effectivePlan?.version?.effectiveFrom ?? effectivePlan?.version?.publishedAt;
  const untilAt = effectivePlan?.version?.effectiveTo ?? null;
  // "Week 3 of 12" has no backend source (a plan has no length), so it is left out.
  const sinceLine = sinceAt
    ? `Since ${formatCivilDate(sinceAt.slice(0, 10))} · ${
        untilAt ? `until ${formatCivilDate(untilAt.slice(0, 10))}` : "no end date"
      }`
    : null;
  const changeNote = publishedAt
    ? `From ${formatCivilDate(publishedAt.slice(0, 10))}: your coach updated this plan.`
    : null;

  const dayTotals = useMemo(() => {
    const items = meals.flatMap((meal) =>
      meal.items.map((item) =>
        "calculated" in item && item.calculated ? item.calculated : null,
      ),
    );
    return dayMacrosFromScaledItems(items);
  }, [meals]);

  if (planState.status === "loading") {
    return (
      <View
        accessible
        accessibilityLabel="Loading meal plan"
        accessibilityState={{ busy: true }}
        testID="assigned-plan-skeleton"
        style={styles.stack}
      >
        <Bone style={[styles.bone, { height: 128 }]} />
        <Bone style={[styles.bone, { height: 150 }]} />
        <Bone style={[styles.bone, { height: 190 }]} />
      </View>
    );
  }

  if (planState.status === "unavailable") {
    return (
      <Card style={styles.centered}>
        <IconTile icon="cloudAlert" />
        <Text variant="headline" style={styles.center} accessibilityRole="header">
          Couldn&apos;t load your meal plan
        </Text>
        <Text variant="body" tone="ink3" style={styles.center}>
          Something went wrong on our side. Your Diet tab still works.
        </Text>
        {onRetryPlan ? (
          <Button
            label="Try again"
            variant="tint"
            onPress={() => {
              onRetryPlan();
            }}
            style={styles.retry}
          />
        ) : null}
      </Card>
    );
  }

  if (meals.length === 0) {
    return (
      <Card style={styles.centered}>
        <IconTile icon="meal" />
        <Text variant="headline" style={styles.center} accessibilityRole="header">
          {planTitle}
        </Text>
        <Text variant="body" tone="ink3" style={styles.center}>
          Meals from your coach&apos;s plan appear here when a plan is published.
        </Text>
      </Card>
    );
  }

  return (
    <View style={styles.stack}>
      <Card>
        <Text variant="title">{planTitle}</Text>
        {sinceLine ? <Text variant="caption">{sinceLine}</Text> : null}
        <View style={styles.stats}>
          {[
            [`${dayTotals.unknown ? "≥ " : ""}${formatNumber(dayTotals.kcal)}`, "kcal a day"],
            [`${dayTotals.proteinG} g`, "protein"],
            [String(meals.length), meals.length === 1 ? "meal" : "meals"],
          ].map(([value, label], index) => (
            <View key={label} style={[styles.stat, index > 0 ? styles.statRule : null]}>
              <Text variant="numberMd" numberOfLines={1} adjustsFontSizeToFit>
                {value}
              </Text>
              <Text variant="caption">{label}</Text>
            </View>
          ))}
        </View>
        {changeNote ? (
          <View style={styles.change}>
            <Text variant="caption" style={styles.flex}>
              <Text variant="caption" tone="ink" style={styles.strong}>
                What changed
              </Text>{" "}
              · {changeNote}
            </Text>
          </View>
        ) : null}
      </Card>

      {meals.map((meal) => {
        const macros = mealMacros(meal);
        const timeLabel = meal.localTime ? formatHhMmTime(meal.localTime) : null;
        return (
          <Card key={meal.id}>
            <View style={styles.mealHead}>
              <View style={styles.flex}>
                <Text variant="bodyStrong">
                  {[meal.name, timeLabel].filter(Boolean).join(" · ")}
                </Text>
                <Text variant="caption">
                  {`P ${macros.proteinG} · C ${macros.carbsG} · F ${macros.fatG} g`}
                </Text>
              </View>
              <Text variant="bodyStrong">
                {macros.unknown ? "≥ " : ""}
                {formatNumber(Math.round(macros.kcal))} kcal
              </Text>
            </View>
            {meal.items.map((item, index) => {
              const kcal = itemKcal(item);
              const portion = itemPortion(item);
              return (
                <View key={`${meal.id}-${index}`} style={styles.food}>
                  <View style={styles.flex}>
                    <Text variant="body">{itemLabel(item)}</Text>
                    {portion ? <Text variant="caption">{portion}</Text> : null}
                  </View>
                  {kcal ? (
                    <Text variant="caption">
                      {kcal.unknown ? "≥ " : ""}
                      {formatNumber(Math.round(kcal.kcal))} kcal
                    </Text>
                  ) : null}
                </View>
              );
            })}
            {meal.instructions ? (
              <View style={styles.note}>
                <Text variant="caption" tone="brandInk" style={styles.strong}>
                  From {coachName.split(/\s+/)[0]}
                </Text>
                <Text variant="body">{meal.instructions}</Text>
              </View>
            ) : null}
          </Card>
        );
      })}
      <View style={styles.dayTotal}>
        <Text variant="caption">Day total</Text>
        <Text variant="caption" tone="ink" style={styles.strong}>
          {dayTotals.unknown ? "≥ " : ""}
          {formatKcal(dayTotals.kcal, false)}
        </Text>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  stack: { gap: t.layout.block },
  flex: { flex: 1, minWidth: 0 },
  strong: { fontWeight: "600" },
  bone: { backgroundColor: t.colors.skel1, borderRadius: t.radii.card },
  centered: { alignItems: "center", gap: 10, paddingVertical: 32 },
  center: { textAlign: "center" },
  retry: { alignSelf: "stretch", marginTop: 8 },
  stats: { flexDirection: "row", marginTop: 14 },
  stat: { flex: 1, gap: 3, minWidth: 0, paddingRight: 8 },
  statRule: { borderLeftColor: t.colors.line, borderLeftWidth: 1, paddingLeft: 10 },
  change: {
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    marginTop: 14,
    paddingTop: 12,
  },
  mealHead: { alignItems: "center", flexDirection: "row", gap: 10, paddingBottom: 12 },
  food: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
  },
  note: {
    backgroundColor: t.colors.fill,
    borderRadius: 14,
    gap: 2,
    padding: 12,
  },
  dayTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
}));
