import type { ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { StepsDaysResponse } from "@fitbud/contracts";
import { formatNumber } from "@fitbud/core";
import type { RingDatum } from "@fitbud/ui-mobile";
import { Card } from "../../components/Card";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { Ticks, Track } from "../../components/Ticks";
import { startOfWeekMonday } from "../../lib/dates";
import { FadeOnChange } from "../../motion/Reveal";
import { useGlide } from "../../motion/useGlide";
import type { StepsSyncStatus } from "../../lib/health";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

/**
 * Steps chip content (D-W9-3): read from the server, so Today does not wait
 * for native sync (Z9-10). `not_synced` is today's answer of `steps: null`;
 * `no_data` is a past day with nothing saved, which never offers "Set up";
 * `unavailable` is a request that failed, which must not claim the trainee has
 * not set steps up.
 */
export type StepsChipState =
  | { readonly status: "loading" }
  | { readonly status: "not_synced"; readonly target: number | null }
  | {
      readonly status: "synced";
      readonly steps: number;
      readonly target: number;
    }
  | { readonly status: "no_data" }
  | { readonly status: "unavailable" };

/** `GET /me/steps/days` for the week starting `weekStart`; `week` is null when it failed. */
export type StepsWeekRead = {
  readonly weekStart: string;
  readonly week: StepsDaysResponse | null;
};

/**
 * The Steps tile for a past day. A read of another week says nothing about
 * this one, so it is loading until the day's own week has answered.
 */
export function pastStepsTileState(
  read: StepsWeekRead | null,
  localDate: string,
): StepsChipState {
  if (read?.weekStart !== startOfWeekMonday(localDate)) return { status: "loading" };
  if (!read.week) return { status: "unavailable" };
  const day = read.week.days.find((item) => item.localDate === localDate);
  if (!day) return { status: "no_data" };
  return { status: "synced", steps: day.steps, target: read.week.target };
}

/**
 * What the Steps tile shows, given the phone's own sync. "Set up" is only for
 * a phone that does not share steps: while they are being read or sent the
 * tile is loading, and when they were read but the server still has none for
 * today (the upload failed) it is unavailable (D-MFX1-22).
 */
export function stepsTileState(
  chip: StepsChipState,
  sync: StepsSyncStatus["kind"],
  /** The server was asked again after the sync settled. */
  readSinceSync: boolean,
): StepsChipState {
  if (chip.status !== "not_synced") return chip;
  if (sync === "syncing") return { status: "loading" };
  if (sync === "synced" || sync === "error") {
    return { status: readSinceSync ? "unavailable" : "loading" };
  }
  return chip;
}

export type TodaySummaryProps = {
  rings: readonly RingDatum[];
  /** The day shown is today. */
  live?: boolean;
  workoutDone: number;
  workoutTotal: number;
  mealsDone: number;
  mealsTotal: number;
  steps: StepsChipState;
  /** Opens the steps setup screen from the Steps chip. */
  onOpenSteps?: () => void;
  /** Workout chip opens the Workout tab (a rest day too, D-MFX1-3). */
  onOpenWorkout?: () => void;
  /** Meals chip opens the Diet tab. */
  onOpenMeals?: () => void;
  /** The day failed to load: the Workout chip must not claim a rest day. */
  workoutUnknown?: boolean;
};

const RingFill = Animated.createAnimatedComponent(Circle);

const RING_SIZE = 112;
const RING_STROKE = 8.5;

function find(data: readonly RingDatum[], key: RingDatum["key"]) {
  return data.find((row) => row.key === key);
}

function fillFraction(logged: number, assigned: number): number {
  if (assigned <= 0 || logged <= 0) return 0;
  return Math.min(logged / assigned, 1);
}

/** Fits the number inside the ring: 27 for up to 3 characters, smaller after. */
function ringValueSize(text: string): number {
  if (text.length <= 3) return 27;
  if (text.length <= 5) return 25;
  return 20;
}

/**
 * The ring shows what was eaten; "kcal left" and the goal sit beside it
 * (TR-06a). Over the goal the line reads "kcal over" with the excess.
 */
export function kcalLeftText(
  logged: number,
  assigned: number,
  unknown = false,
): { value: string; unit: string; goal: string | null } | null {
  // Some of what was eaten has no kcal figure: "left" would be a made-up
  // number (the ring says "≥" for the same reason), so show none.
  if (assigned <= 0 || unknown) return null;
  const over = logged > assigned;
  return {
    value: formatNumber(Math.abs(assigned - logged)),
    unit: over ? "kcal over" : "kcal left",
    goal: `Goal ${formatNumber(assigned)}`,
  };
}

/** How the ring number is fitted. Native only: Expo web ignores it, so a test reads it from here. */
export const RING_NUMBER_FIT = {
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
  minimumFontScale: 0.5,
  maxFontSizeMultiplier: 1.2,
} as const;

/** Coral while the day is still being eaten; navy once it is a day to look back on. */
function KcalRing({ datum, live }: { datum: RingDatum | undefined; live: boolean }) {
  const theme = useTheme();
  const styles = useStyles();
  const logged = Math.round(datum?.logged ?? 0);
  const assigned = Math.round(datum?.assigned ?? 0);
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction = fillFraction(logged, assigned);
  const filled = useGlide(fraction);
  const prefix = datum?.unknown ? "≥ " : "";
  const label =
    assigned > 0
      ? `${prefix}${formatNumber(logged)} of ${formatNumber(assigned)} kcal`
      : `${prefix}${formatNumber(logged)} kcal`;
  return (
    <View
      style={styles.ringWrap}
      accessible
      accessibilityLabel={label}
      testID="today-kcal-ring"
    >
      <Svg width={RING_SIZE} height={RING_SIZE}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={radius}
          stroke={theme.colors.fill2}
          strokeWidth={RING_STROKE}
          fill="none"
        />
        {fraction > 0 ? (
          <RingFill
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            stroke={live ? theme.colors.coral : theme.colors.track}
            strokeWidth={RING_STROKE}
            fill="none"
            strokeDasharray={[circumference, circumference]}
            strokeDashoffset={filled.interpolate({
              inputRange: [0, 1],
              outputRange: [circumference, 0],
            })}
            strokeLinecap="round"
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          />
        ) : null}
      </Svg>
      <FadeOnChange on={label} style={[styles.ringCenter, { pointerEvents: "none" }]}>
        <Text
          variant="numberMd"
          style={{
            fontSize: ringValueSize(`${prefix}${formatNumber(logged)}`),
            lineHeight: ringValueSize(`${prefix}${formatNumber(logged)}`) + 6,
            maxWidth: RING_SIZE - 2 * RING_STROKE - 8,
            textAlign: "center",
          }}
          {...RING_NUMBER_FIT}
          testID="kcal-ring-number"
        >
          {prefix}
          {formatNumber(logged)}
        </Text>
        <Text variant="caption" tone="ink3" style={styles.ringSub}>
          kcal eaten
        </Text>
      </FadeOnChange>
    </View>
  );
}

function MacroBar({
  datum,
  label,
  color,
}: {
  datum: RingDatum | undefined;
  label: string;
  color: "protein" | "carbs" | "fat";
}) {
  const styles = useStyles();
  const logged = Math.round(datum?.logged ?? 0);
  const assigned = Math.round(datum?.assigned ?? 0);
  const prefix = datum?.unknown ? "≥ " : "";
  const value =
    assigned > 0
      ? `${prefix}${formatNumber(logged)} / ${formatNumber(assigned)} g`
      : `${prefix}${formatNumber(logged)} g`;
  return (
    <View
      style={styles.macro}
      accessible
      testID={`macro-${label.toLowerCase()}`}
      accessibilityLabel={`${label} ${prefix}${formatNumber(logged)}${assigned > 0 ? ` of ${formatNumber(assigned)}` : ""} g`}
    >
      <View style={styles.macroHead}>
        <Text variant="caption" tone="ink" style={styles.macroName}>
          {label}
        </Text>
        <FadeOnChange on={value}>
          <Text variant="caption" tone="ink" style={styles.macroValue} numberOfLines={1}>
            {value}
          </Text>
        </FadeOnChange>
      </View>
      <Track color={color} fraction={fillFraction(logged, assigned)} />
    </View>
  );
}

/**
 * The Nutrition card on Today, Diet and the coach's client page: calories eaten in the ring, the three
 * macros, and what is left of the goal underneath.
 */
export function NutritionPanel({
  rings,
  live = false,
  title = "Nutrition",
  right,
  testID,
}: {
  rings: readonly RingDatum[];
  /** The day shown is today, so the ring still fills: it is coral. */
  live?: boolean;
  title?: string;
  /** Link beside the heading. */
  right?: ReactNode;
  testID?: string;
}) {
  const styles = useStyles();
  const kcal = find(rings, "kcal");
  const left = kcalLeftText(
    Math.round(kcal?.logged ?? 0),
    Math.round(kcal?.assigned ?? 0),
    kcal?.unknown === true,
  );
  return (
    <Card testID={testID} style={styles.nutrition}>
      <SectionTitle title={title} right={right} first style={styles.nutritionHead} />
      <View style={styles.top}>
        <KcalRing datum={kcal} live={live} />
        <View style={styles.macros}>
          <MacroBar datum={find(rings, "protein")} label="Protein" color="protein" />
          <MacroBar datum={find(rings, "carbs")} label="Carbs" color="carbs" />
          <MacroBar datum={find(rings, "fat")} label="Fat" color="fat" />
        </View>
      </View>
      {left ? (
        <FadeOnChange on={left.value}>
          <Text
            variant="caption"
            style={styles.left}
            accessibilityLabel={`${left.value} ${left.unit}, ${left.goal}`}
          >
            {`${left.value} ${left.unit} · ${left.goal} kcal`}
          </Text>
        </FadeOnChange>
      ) : null}
    </Card>
  );
}

function Tile({
  icon,
  label,
  value,
  accessibilityLabel,
  done = false,
  divider = false,
  children,
  onPress,
}: {
  icon: GlyphName;
  label: string;
  value: string;
  accessibilityLabel: string;
  done?: boolean;
  divider?: boolean;
  children?: ReactNode;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const body = (
    <>
      <View style={styles.tileHead}>
        <Glyph
          name={done ? "check" : icon}
          size={15}
          color={done ? theme.colors.done : theme.colors.brandInk}
        />
        <Text variant="caption" numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text variant="numberMd" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {children}
    </>
  );
  const tileStyle = [styles.tile, divider ? styles.tileDivider : null];
  if (!onPress) {
    return (
      <View style={tileStyle} accessible accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      style={({ pressed }) => [tileStyle, pressed ? styles.pressed : null]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
    >
      {body}
    </Pressable>
  );
}

export function stepsChipText(steps: StepsChipState): {
  value: string;
  a11y: string;
} {
  switch (steps.status) {
    case "synced":
      return {
        value: formatNumber(steps.steps),
        a11y: `Steps ${formatNumber(steps.steps)} of ${formatNumber(steps.target)}`,
      };
    case "not_synced":
      // Short copy so the chip fits at 360 dp (Z12-46fu; was "Set up st…").
      // Same "Set up" label as main (#515 FitBud batch 2).
      return { value: "Set up", a11y: "Steps: set up steps" };
    case "no_data":
      return { value: "—", a11y: "No steps for this day" };
    case "unavailable":
      return { value: "—", a11y: "Steps unavailable" };
    default:
      return { value: "…", a11y: "Steps loading" };
  }
}

export function TodaySummaryCard(props: TodaySummaryProps) {
  const styles = useStyles();
  const stepsText = stepsChipText(props.steps);
  const workoutUnknown = props.workoutUnknown === true;
  const workoutRest = props.workoutTotal === 0 && !workoutUnknown;
  const workoutDone = !workoutRest && !workoutUnknown && props.workoutDone >= props.workoutTotal;
  const mealsDone = props.mealsTotal > 0 && props.mealsDone >= props.mealsTotal;
  const stepsDone =
    props.steps.status === "synced" && props.steps.steps >= props.steps.target;
  return (
    <View style={styles.stack} testID="today-summary">
      <NutritionPanel
        rings={props.rings}
        live={props.live}
        right={
          props.onOpenMeals ? (
            <LinkButton
              label="Details"
              arrow
              accessibilityLabel="Nutrition details"
              onPress={props.onOpenMeals}
            />
          ) : null
        }
      />
      <Card flush style={styles.tiles}>
        <Tile
          icon={workoutRest ? "rest" : "lift"}
          label="Workout"
          value={
            workoutUnknown
              ? "—"
              : workoutRest
                ? "Rest day"
                : `${props.workoutDone} of ${props.workoutTotal}`
          }
          accessibilityLabel={
            workoutUnknown
              ? "Workout unavailable"
              : workoutRest
                ? "Workout: rest day"
                : `Workout ${props.workoutDone} of ${props.workoutTotal}${workoutDone ? ", done" : ""}`
          }
          done={workoutDone}
          onPress={workoutUnknown ? undefined : props.onOpenWorkout}
        >
          {workoutUnknown || workoutRest ? null : (
            <Ticks
              thin
              done={props.workoutDone}
              total={props.workoutTotal}
              style={styles.tileTicks}
            />
          )}
        </Tile>
        <Tile
          divider
          icon="meal"
          label="Meals"
          value={`${props.mealsDone} of ${props.mealsTotal}`}
          accessibilityLabel={`Meals ${props.mealsDone} of ${props.mealsTotal}${mealsDone ? ", done" : ""}`}
          done={mealsDone}
          onPress={props.onOpenMeals}
        >
          <Ticks
            thin
            done={props.mealsDone}
            total={props.mealsTotal}
            style={styles.tileTicks}
          />
        </Tile>
        <Tile
          divider
          icon="run"
          label="Steps"
          value={stepsText.value}
          accessibilityLabel={stepsDone ? `${stepsText.a11y}, done` : stepsText.a11y}
          done={stepsDone}
          onPress={props.onOpenSteps}
        >
          {props.steps.status === "synced" ? (
            <Track
              fraction={fillFraction(props.steps.steps, props.steps.target)}
              style={styles.tileTicks}
            />
          ) : null}
        </Tile>
      </Card>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  stack: { gap: 12 },
  nutrition: { paddingVertical: 13 },
  nutritionHead: { marginBottom: 7 },
  top: { alignItems: "center", flexDirection: "row", gap: 16 },
  ringWrap: { height: RING_SIZE, width: RING_SIZE },
  ringCenter: {
    alignItems: "center",
    bottom: 0,
    justifyContent: "center",
    left: 0,
    paddingHorizontal: 12,
    position: "absolute",
    right: 0,
    top: 0,
  },
  ringSub: { textAlign: "center" },
  macros: { flex: 1, gap: 11 },
  macro: { gap: 5 },
  macroHead: { flexDirection: "row", gap: 8, justifyContent: "space-between" },
  macroName: { fontWeight: "700" },
  macroValue: { fontVariant: ["tabular-nums" as const] },
  left: { marginTop: 10, textAlign: "center" },
  tiles: { flexDirection: "row", paddingHorizontal: 4, paddingVertical: 10 },
  tile: { flex: 1, gap: 5, minHeight: 56, minWidth: 0, paddingHorizontal: 10 },
  tileDivider: { borderLeftColor: t.colors.line, borderLeftWidth: 1 },
  tileHead: { alignItems: "center", flexDirection: "row", gap: 4 },
  tileTicks: { marginTop: 2 },
  pressed: { opacity: 0.6 },
}));
