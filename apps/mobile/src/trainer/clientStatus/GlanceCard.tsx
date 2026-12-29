import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { SectionTitle } from "../../components/Mast";
import { Sparkline } from "../../components/Sparkline";
import { Text } from "../../components/Text";
import { Ticks } from "../../components/Ticks";
import { CountsShape } from "../../components/LoadingShapes";
import { Bone } from "../../motion/Bone";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import type { DayMark, WeekDayCell } from "./model";

export type Count = { done: number; total: number };

/**
 * The client in one look: workouts this week, meals today, the latest weight
 * with its line, and the seven days underneath with the meals logged on each.
 */
export function GlanceCard({
  workouts,
  meals,
  coached = null,
  weight,
  cells,
  today,
  note,
  onOpenActivity,
  onOpenProgress,
}: {
  /** Absent for an ended client, who has no running week. */
  workouts?: Count | undefined;
  meals?: Count | undefined;
  /** Whole weeks of coaching, for an ended client. */
  coached?: number | null;
  weight: { value: string; series: readonly number[] } | null;
  cells: readonly WeekDayCell[];
  today: string;
  note?: string;
  onOpenActivity?: (() => void) | undefined;
  onOpenProgress?: () => void;
}) {
  const styles = useStyles();
  return (
    <Card>
      <SectionTitle title="At a glance" first />
      <View style={styles.trio}>
        {workouts ? (
          <Cell
            label="Workouts"
            value={workouts.total > 0 ? String(workouts.done) : "–"}
            unit={workouts.total > 0 ? ` / ${workouts.total}` : ""}
            foot={workouts.total > 0 ? "This week" : "None this week"}
            accessibilityLabel={
              workouts.total > 0
                ? `Workouts this week, ${workouts.done} of ${workouts.total}`
                : "Workouts, none planned this week"
            }
            onPress={onOpenActivity}
          >
            <Ticks thin done={workouts.done} total={workouts.total} style={styles.mark} />
          </Cell>
        ) : null}
        {meals ? (
          <Cell
            divider={workouts != null}
            label="Meals logged"
            value={meals.total > 0 ? String(meals.done) : "–"}
            unit={meals.total > 0 ? ` / ${meals.total}` : ""}
            foot={meals.total > 0 ? "Today" : "None today"}
            accessibilityLabel={
              meals.total > 0
                ? `Meals logged today, ${meals.done} of ${meals.total}`
                : "Meals, none planned today"
            }
            onPress={onOpenActivity}
          >
            <Ticks thin done={meals.done} total={meals.total} style={styles.mark} />
          </Cell>
        ) : null}
        {coached != null ? (
          <Cell
            label="Coached"
            value={String(coached)}
            unit={coached === 1 ? " week" : " weeks"}
            foot={null}
            accessibilityLabel={`Coached for ${coached} ${coached === 1 ? "week" : "weeks"}`}
          />
        ) : null}
        <Cell
          divider={workouts != null || meals != null || coached != null}
          label="Weight"
          value={weight ? weight.value : "–"}
          unit={weight ? " kg" : ""}
          foot={weight && weight.series.length > 1 ? null : weight ? "First entry" : "Not logged yet"}
          accessibilityLabel={weight ? `Latest weight, ${weight.value} kg` : "Weight, not logged yet"}
          onPress={onOpenProgress}
        >
          {weight ? <Sparkline values={weight.series} /> : null}
        </Cell>
      </View>
      {cells.length > 0 ? (
        <View style={styles.week}>
          {cells.map((cell) => (
            <DayColumn key={cell.date} cell={cell} today={cell.date === today} />
          ))}
        </View>
      ) : null}
      {note ? (
        <Text variant="caption" style={styles.note}>
          {note}
        </Text>
      ) : null}
    </Card>
  );
}

/** The card's shape while the client loads: three figures over seven days. */
export function GlanceShape() {
  const styles = useStyles();
  return (
    <Card accessibilityLabel="At a glance, loading">
      <SectionTitle title="At a glance" first />
      <View style={[styles.trio, styles.shapeTrio]}>
        <CountsShape card={false} />
      </View>
      <View style={styles.week}>
        {[0, 1, 2, 3, 4, 5, 6].map((day) => (
          <View key={day} style={styles.day}>
            <Bone style={styles.shapeLetter} />
            <Bone style={styles.tile} />
            <Bone style={styles.shapeMeals} />
          </View>
        ))}
      </View>
    </Card>
  );
}

function Cell({
  label,
  value,
  unit,
  foot,
  divider = false,
  accessibilityLabel,
  onPress,
  children,
}: {
  label: string;
  value: string;
  unit: string;
  foot: string | null;
  divider?: boolean;
  accessibilityLabel: string;
  onPress?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const body = (
    <>
      <Text variant="caption" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="numberLg" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {value}
        <Text variant="caption">{unit}</Text>
      </Text>
      {children}
      {foot ? <Text variant="caption">{foot}</Text> : null}
    </>
  );
  const cell = [styles.cell, divider ? styles.cellRule : null];
  if (!onPress) {
    return (
      <View style={cell} accessible accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [cell, pressed ? styles.pressed : null]}
    >
      {body}
    </Pressable>
  );
}

const MARK_TEXT: Record<DayMark, string> = {
  done: "workout done",
  missed: "workout missed",
  skipped: "workout skipped",
  planned: "workout planned",
  none: "no workout",
};

/** One day: how its workout went, and a bar for each meal planned that day. */
function DayColumn({ cell, today }: { cell: WeekDayCell; today: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const meals = cell.meals;
  const [glyph, ink] = (
    {
      done: ["check", colors.onSolid],
      missed: ["close", colors.crit],
      skipped: ["skip", colors.ink2],
      planned: ["lift", colors.ink3],
      none: ["minus", colors.ink4],
    } as const
  )[cell.mark];
  return (
    <View
      style={styles.day}
      accessible
      accessibilityLabel={[
        `${cell.name}${today ? ", today" : ""}: ${MARK_TEXT[cell.mark]}`,
        meals && meals.total > 0 ? `${meals.done} of ${meals.total} meals logged` : null,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <Text
        variant="caption"
        tone={today ? "brandInk" : "ink3"}
        style={today ? styles.dayToday : null}
      >
        {cell.letter}
      </Text>
      <View
        style={[
          styles.tile,
          cell.mark === "done" ? styles.tileDone : null,
          cell.mark === "missed" ? styles.tileMissed : null,
          today && cell.mark !== "done" ? styles.tileToday : null,
        ]}
      >
        <Glyph name={glyph} size={16} color={ink} />
      </View>
      {meals && meals.total > 0 ? (
        <Ticks thin done={meals.done} total={meals.total} style={styles.meals} />
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  trio: { flexDirection: "row", marginHorizontal: -9, marginTop: 4 },
  cell: { flex: 1, gap: 4, minHeight: 82, minWidth: 0, paddingHorizontal: 9 },
  cellRule: { borderLeftColor: t.colors.line, borderLeftWidth: 1 },
  mark: { marginTop: 3 },
  pressed: { opacity: 0.6 },
  week: {
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 4,
    marginTop: 14,
    paddingTop: 13,
  },
  day: { alignItems: "center", flex: 1, gap: 5, minWidth: 0 },
  dayToday: { fontWeight: "700" },
  tile: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderColor: "transparent",
    borderRadius: 11,
    borderWidth: 1.5,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  tileDone: { backgroundColor: t.colors.solid },
  tileMissed: { backgroundColor: t.colors.critTint },
  tileToday: { borderColor: t.colors.currentEdge },
  meals: { gap: 2, width: 34 },
  note: { marginTop: 13 },
  shapeTrio: { height: 82 },
  shapeLetter: { backgroundColor: t.colors.skel1, borderRadius: 4, height: 9, marginVertical: 4, width: 9 },
  shapeMeals: { backgroundColor: t.colors.skel1, borderRadius: 3, height: 5, width: 34 },
}));
