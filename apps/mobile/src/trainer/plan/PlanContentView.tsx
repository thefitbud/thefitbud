import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { PlanContent } from "@fitbud/contracts";
import { formatNumber } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { DayTile } from "../../components/DayTile";
import { Glyph } from "../../components/Glyph";
import { IconTile } from "../../components/IconTile";
import { SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatRow } from "../../components/StatRow";
import { Text } from "../../components/Text";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  dailyTotalLine,
  foodPortion,
  kcalText,
  mealTotals,
  planDayRows,
  planMealRows,
  restDaysLine,
  restLine,
  setsLine,
  type PlanDayRow,
  type PlanMealRow,
} from "./planModel";

type Side = "training" | "nutrition";

/**
 * What a plan holds: the week's sessions behind Training, the day's meals
 * behind Nutrition. A row opens the session or meal in a sheet. `inSheet`
 * drops the cards when the plan itself is already on a sheet.
 */
export function PlanContentView({
  content,
  todayWeekday = null,
  inSheet = false,
  onEditSession,
  onEditMeal,
}: {
  content: PlanContent;
  /** 0 = Sunday. Fills today's tile; null where a week has no "today". */
  todayWeekday?: number | null;
  inSheet?: boolean;
  /** Open the editor on this session or meal. Left out where the plan is read-only. */
  onEditSession?: ((sessionId: string) => void) | undefined;
  onEditMeal?: ((mealId: string) => void) | undefined;
}) {
  const styles = useStyles();
  const days = planDayRows(content);
  const meals = planMealRows(content);
  const [side, setSide] = useState<Side>(days.length > 0 ? "training" : "nutrition");
  const [openDay, setOpenDay] = useState<PlanDayRow | null>(null);
  const [openMeal, setOpenMeal] = useState<PlanMealRow | null>(null);
  const Group = inSheet ? SheetGroup : CardGroup;
  const rest = restDaysLine(content);
  const total = dailyTotalLine(content);

  return (
    <View>
      {inSheet && (days.length === 0 || meals.length === 0) ? null : (
        <SegmentedControl<Side>
          options={[
            { id: "training", label: "Training" },
            { id: "nutrition", label: "Nutrition" },
          ]}
          value={side}
          onChange={setSide}
        />
      )}
      {side === "training" ? (
        <>
          <SectionTitle title="Weekly schedule" style={styles.heading} />
          <Group>
            {days.length === 0 ? (
              <Empty inSheet={inSheet}>No sessions in this plan.</Empty>
            ) : null}
            {days.map((row, index) => (
              <Row
                key={row.id}
                divider={index > 0}
                flush={inSheet}
                lead={
                  <DayTile
                    label={row.tile}
                    active={row.weekday != null && row.weekday === todayWeekday}
                  />
                }
                title={row.title}
                line={row.line}
                value={row.minutes}
                accessibilityLabel={[row.tile, row.title, row.line, row.minutes]
                  .filter(Boolean)
                  .join(", ")}
                onPress={() => setOpenDay(row)}
              />
            ))}
          </Group>
          {rest ? (
            <Text variant="caption" style={styles.foot}>
              {rest}
            </Text>
          ) : null}
        </>
      ) : (
        <>
          <SectionTitle title="Daily meals" style={styles.heading} />
          <Group>
            {meals.length === 0 ? (
              <Empty inSheet={inSheet}>No meals in this plan.</Empty>
            ) : null}
            {meals.map((row, index) => (
              <Row
                key={row.id}
                divider={index > 0}
                flush={inSheet}
                lead={<IconTile icon="meal" />}
                title={row.title}
                line={row.days ? `${row.days} · ${row.foods}` : row.foods}
                value={row.kcal}
                accessibilityLabel={[row.title, row.days, row.foods, row.kcal]
                  .filter(Boolean)
                  .join(", ")}
                onPress={() => setOpenMeal(row)}
              />
            ))}
          </Group>
          {total ? (
            <Text variant="caption" style={styles.foot}>
              {total}
            </Text>
          ) : null}
        </>
      )}
      <DaySheet
        row={openDay}
        onDismiss={() => setOpenDay(null)}
        onEdit={
          onEditSession
            ? (id) => {
                setOpenDay(null);
                onEditSession(id);
              }
            : undefined
        }
      />
      <MealSheet
        row={openMeal}
        onDismiss={() => setOpenMeal(null)}
        onEdit={
          onEditMeal
            ? (id) => {
                setOpenMeal(null);
                onEditMeal(id);
              }
            : undefined
        }
      />
    </View>
  );
}

function CardGroup({ children }: { children: ReactNode }) {
  return <Card flush>{children}</Card>;
}

function SheetGroup({ children }: { children: ReactNode }) {
  return <View>{children}</View>;
}

function Empty({ children, inSheet }: { children: string; inSheet: boolean }) {
  const styles = useStyles();
  return (
    <Text variant="body" tone="ink2" style={inSheet ? styles.emptyFlush : styles.empty}>
      {children}
    </Text>
  );
}

function Row({
  lead,
  title,
  line,
  value,
  divider,
  flush,
  accessibilityLabel,
  onPress,
}: {
  lead: ReactNode;
  title: string;
  line: string;
  value: string | null;
  divider: boolean;
  flush: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        flush ? styles.flush : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {divider ? <View style={[styles.rule, flush ? styles.ruleFlush : null]} /> : null}
      {lead}
      <View style={styles.copy}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" numberOfLines={2}>
          {line}
        </Text>
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <Glyph name="next" size={18} color={colors.ink3} />
    </Pressable>
  );
}

/** One session: the coach's note, then each exercise with its sets. */
function DaySheet({
  row,
  onDismiss,
  onEdit,
}: {
  row: PlanDayRow | null;
  onDismiss: () => void;
  onEdit?: ((id: string) => void) | undefined;
}) {
  const styles = useStyles();
  // The last session stays drawn while the sheet slides away.
  const [shown, setShown] = useState(row);
  if (row && row !== shown) setShown(row);
  const day = shown?.day;
  return (
    <BottomSheet
      visible={row != null}
      title={shown ? `${shown.tile} · ${shown.title}` : undefined}
      subtitle={[shown?.minutes, shown?.line].filter(Boolean).join(" · ")}
      onDismiss={onDismiss}
      footer={
        onEdit && shown ? (
          <Button label="Edit session" variant="tint" onPress={() => onEdit(shown.id)} />
        ) : undefined
      }
    >
      {day?.instructions ? (
        <Notice icon="note" text={day.instructions} style={styles.note} />
      ) : null}
      {day?.exercises.length === 0 ? (
        <Text variant="body" tone="ink2">
          No exercises in this session.
        </Text>
      ) : null}
      {[...(day?.exercises ?? [])]
        .sort((a, b) => a.order - b.order)
        .map((exercise, index) => (
          <View key={exercise.id} style={[styles.item, index > 0 ? styles.itemRule : null]}>
            <View style={styles.copy}>
              <Text variant="bodyStrong">{exercise.name}</Text>
              <Text variant="caption">{setsLine(exercise.setTargets)}</Text>
            </View>
            {restLine(exercise) ? (
              <Text variant="caption">{restLine(exercise)}</Text>
            ) : null}
          </View>
        ))}
    </BottomSheet>
  );
}

/** One meal: its kcal and macros, then each food with its portion. */
function MealSheet({
  row,
  onDismiss,
  onEdit,
}: {
  row: PlanMealRow | null;
  onDismiss: () => void;
  onEdit?: ((id: string) => void) | undefined;
}) {
  const styles = useStyles();
  const [shown, setShown] = useState(row);
  if (row && row !== shown) setShown(row);
  const meal = shown?.meal;
  const totals = meal ? mealTotals([meal]) : null;
  const least = totals?.unknown ? "≥ " : "";
  return (
    <BottomSheet
      visible={row != null}
      title={shown?.title}
      subtitle={shown?.days ?? "Every day"}
      onDismiss={onDismiss}
      footer={
        onEdit && shown ? (
          <Button label="Edit meal" variant="tint" onPress={() => onEdit(shown.id)} />
        ) : undefined
      }
    >
      {meal && totals && meal.items.length > 0 ? (
        <View style={styles.totals}>
          <Text variant="numberLg">{kcalText(totals)}</Text>
          <StatRow
            style={styles.macros}
            items={[
              { label: "Protein", value: `${least}${formatNumber(totals.proteinG)}`, unit: " g" },
              { label: "Carbs", value: `${least}${formatNumber(totals.carbsG)}`, unit: " g" },
              { label: "Fat", value: `${least}${formatNumber(totals.fatG)}`, unit: " g" },
            ]}
          />
        </View>
      ) : null}
      {meal?.instructions ? (
        <Notice icon="note" text={meal.instructions} style={styles.note} />
      ) : null}
      {meal?.items.length === 0 ? (
        <Text variant="body" tone="ink2">
          No foods in this meal.
        </Text>
      ) : null}
      {(meal?.items ?? []).map((item, index) => (
        <View
          key={`${item.name}-${index}`}
          style={[styles.item, index > 0 ? styles.itemRule : null]}
        >
          <View style={styles.copy}>
            <Text variant="bodyStrong">{cleanFoodLabel(item.name)}</Text>
            <Text variant="caption">{foodPortion(item)}</Text>
          </View>
          <Text style={styles.value}>
            {kcalText(mealTotals([{ ...meal!, items: [item] }]))}
          </Text>
        </View>
      ))}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  heading: { marginTop: 17 },
  foot: { marginHorizontal: 2, marginTop: 10 },
  empty: { padding: 15 },
  emptyFlush: { paddingVertical: 12 },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 64,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  flush: { paddingHorizontal: 0 },
  rule: {
    backgroundColor: t.colors.line,
    height: 1,
    left: 13,
    position: "absolute",
    right: 13,
    top: 0,
  },
  ruleFlush: { left: 0, right: 0 },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  value: { fontSize: 13, fontVariant: ["tabular-nums"], fontWeight: "600", lineHeight: 18 },
  note: { marginBottom: 12 },
  totals: { backgroundColor: t.colors.inset, borderRadius: 16, marginBottom: 12, padding: 14 },
  macros: { marginTop: 11 },
  item: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 58,
    paddingVertical: 10,
  },
  itemRule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
}));
