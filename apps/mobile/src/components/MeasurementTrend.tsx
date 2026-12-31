import { useMemo, useState, type ReactNode } from "react";
import { Platform, ScrollView, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import type { Measurement, MeasurementType } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { addDays, localDateInTimezone } from "../lib/dates";
import { DrawAcross } from "../motion/DrawAcross";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { BottomSheet } from "./BottomSheet";
import { Card } from "./Card";
import { LinkButton } from "./LinkButton";
import { SegmentedControl } from "./SegmentedControl";
import { Text } from "./Text";

const BODY_TYPES: MeasurementType[] = [
  "body_weight_kg",
  "waist_cm",
  "hip_cm",
  "chest_cm",
];

export function measurementLabel(type: MeasurementType): string {
  if (type === "body_weight_kg") return "Weight";
  if (type === "waist_cm") return "Waist";
  if (type === "hip_cm") return "Hip";
  if (type === "chest_cm") return "Chest";
  return "Measurement";
}

export function civilFromObservedAt(iso: string, timeZone: string): string {
  return localDateInTimezone(timeZone, new Date(iso));
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatDeltaKg(delta: number): string {
  const abs = formatKg(Math.abs(delta));
  if (delta > 0) return `+${abs} kg`;
  if (delta < 0) return `−${abs} kg`;
  return "0 kg";
}

function formatDeltaCm(delta: number): string {
  const abs = formatKg(Math.abs(delta));
  if (delta > 0) return `+${abs} cm`;
  if (delta < 0) return `−${abs} cm`;
  return "0 cm";
}

export function latestOfType(
  measurements: readonly Measurement[],
  type: MeasurementType,
): Measurement | null {
  const rows = measurements
    .filter((m) => m.type === type)
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  return rows[0] ?? null;
}

/**
 * One point per civil day: the last reading of the day wins. Two weigh-ins on
 * one day would otherwise draw two dots on one date and collide as React keys.
 */
export function weightSeriesLast12Weeks(
  measurements: readonly Measurement[],
  timeZone: string,
  type: MeasurementType = "body_weight_kg",
): Array<{ date: string; value: number }> {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 84);
  const cutoffIso = cutoff.toISOString();
  return measurements
    .filter(
      (m) => m.type === type && m.observedAt >= cutoffIso,
    )
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
    .reduce<Array<{ date: string; value: number }>>((days, m) => {
      const date = civilFromObservedAt(m.observedAt, timeZone);
      const last = days[days.length - 1];
      if (last && last.date === date) last.value = m.value;
      else days.push({ date, value: m.value });
      return days;
    }, []);
}

/**
 * Left edge of the start-marker pill: centred on the marker, then clamped so
 * the pill stays inside [0, chartWidth - pillWidth]. Before the pill has been
 * measured (pillWidth 0) it is only kept off the left edge.
 */
export function clampMarkerLeft(
  markerX: number,
  pillWidth: number,
  chartWidth: number,
): number {
  const centred = markerX - pillWidth / 2;
  const max = Math.max(0, chartWidth - pillWidth);
  return Math.min(Math.max(0, centred), max);
}

/** SVG text does not inherit the app's font on web. */
const CHART_FONT = Platform.OS === "web" ? "Inter, system-ui, sans-serif" : undefined;

const CHART_PAD_LEFT = 8;
const CHART_LABEL_CHAR = 6.4;
const CHART_LABEL_GAP = 10;

/** "77", "76.5": one decimal at most, no trailing ".0" (never rounds 76.5 to 77). */
export function formatChartTick(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * The plot's horizontal box inside a measured container. The right gutter is
 * sized from the widest y label so the labels sit inside the SVG at any
 * width (320 to 430 pt) and are never clipped.
 */
export function weightChartBox(width: number, labels: string[]) {
  const widest = Math.max(1, ...labels.map((l) => l.length));
  const padRight = Math.ceil(widest * CHART_LABEL_CHAR) + CHART_LABEL_GAP;
  const padLeft = CHART_PAD_LEFT;
  const labelX = width - 2;
  return {
    padLeft,
    padRight,
    plotWidth: Math.max(1, width - padLeft - padRight),
    labelX,
    /** Left edge of the widest label's text. */
    labelLeft: labelX - Math.ceil(widest * CHART_LABEL_CHAR),
    plotRight: width - padRight,
  };
}

const RANGES = [
  { id: "2w", label: "2W", days: 14 },
  { id: "1m", label: "1M", days: 31 },
  { id: "3m", label: "3M", days: 84 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

/** The points from the last `days` days before today. */
function withinDays<T extends { date: string }>(points: T[], today: string, days: number): T[] {
  const from = addDays(today, -days);
  return points.filter((p) => p.date >= from);
}

/** One measurement over the chosen range: dashed guides, soft area, last point marked. */
export function TrendChart({
  series,
  label,
  marker,
  emptyText = "Log another entry to see a trend.",
}: {
  series: ReadonlyArray<{ date: string; value: number }>;
  /** "Weight trend" */
  label: string;
  /** A dated line across the chart, drawn only when it falls inside the range. */
  marker?: { date: string; label: string };
  emptyText?: string;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const [pillWidth, setPillWidth] = useState(0);
  const [measured, setMeasured] = useState(0);
  // Until the first layout pass, draw at a typical phone width; it is replaced
  // by the measured width straight away.
  const width = measured > 0 ? measured : 329;
  const height = 128;
  const chartBottom = 116;
  const chartTop = 14;

  if (series.length < 2) {
    return (
      <View style={[styles.chartEmpty, { height }]}>
        <Text variant="caption">{emptyText}</Text>
      </View>
    );
  }

  const values = series.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const tickValues = max === min ? [max] : [max, (max + min) / 2, min];
  const box = weightChartBox(width, tickValues.map(formatChartTick));
  const { padLeft, plotWidth } = box;
  const yOf = (value: number) =>
    chartBottom - 14 - ((value - min) / range) * (chartBottom - 14 - chartTop);

  const points = series.map((p, i) => ({
    x: padLeft + (i / (series.length - 1)) * plotWidth,
    y: yOf(p.value),
    ...p,
  }));
  const last = points[points.length - 1]!;
  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${last.x.toFixed(1)},${chartBottom} L${points[0]!.x.toFixed(1)},${chartBottom} Z`;

  // Only when it falls inside the range shown.
  const markAt =
    marker && marker.date > points[0]!.date && marker.date <= last.date
      ? points.find((p) => p.date >= marker.date)
      : undefined;
  // With many entries only the ends are marked, so the line stays readable.
  const dots = points.length <= 12 ? points : [points[0]!, last];

  return (
    <View
      style={styles.chartWrap}
      onLayout={(e) => setMeasured(Math.floor(e.nativeEvent.layout.width))}
    >
      {marker && markAt ? (
        <View
          style={[styles.chartMarker, { left: clampMarkerLeft(markAt.x, pillWidth, width) }]}
          onLayout={(e) => setPillWidth(e.nativeEvent.layout.width)}
          accessibilityLabel={marker.label}
        >
          <Text style={styles.chartMarkerText}>
            {`${marker.label} · ${formatCivilDate(marker.date)}`}
          </Text>
        </View>
      ) : null}
      <DrawAcross left={0} width={box.plotRight + 7} color={theme.colors.card}>
        <Svg width={width} height={height} accessibilityLabel={label}>
          <Defs>
            <LinearGradient id="trendArea" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={theme.colors.brandTint2} />
              <Stop offset="1" stopColor={theme.colors.card} />
            </LinearGradient>
          </Defs>
          {tickValues.map((value) => (
            <Line
              key={`grid-${value}`}
              x1={padLeft}
              x2={box.plotRight}
              y1={yOf(value)}
              y2={yOf(value)}
              stroke={theme.colors.line2}
              strokeDasharray="3 5"
            />
          ))}
          <Path d={areaPath} fill="url(#trendArea)" />
          {markAt ? (
            <Line
              x1={markAt.x}
              x2={markAt.x}
              y1={chartTop - 4}
              y2={chartBottom}
              stroke={theme.colors.track}
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
          ) : null}
          <Path
            d={linePath}
            fill="none"
            stroke={theme.colors.brand}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {dots.map((p) => (
            <Circle
              key={`pt-${p.date}`}
              cx={p.x}
              cy={p.y}
              r={p === last ? 6 : 4.5}
              fill={p === last ? theme.colors.coral : theme.colors.brand}
              stroke={theme.colors.card}
              strokeWidth={2}
            />
          ))}
          {tickValues.map((value) => (
            <SvgText
              key={`lbl-${value}`}
              x={box.labelX}
              y={yOf(value) + 4}
              fontSize={11}
              fontFamily={CHART_FONT}
              fill={theme.colors.ink3}
              fontWeight="500"
              textAnchor="end"
            >
              {formatChartTick(value)}
            </SvgText>
          ))}
        </Svg>
      </DrawAcross>
      <View style={styles.chartEnds}>
        <Text variant="caption">{shortDate(points[0]!.date)}</Text>
        <Text variant="caption">{shortDate(last.date)}</Text>
      </View>
    </View>
  );
}

/** "10 Dec": the chart's two ends. */
function shortDate(date: string): string {
  return formatCivilDate(date).split(" ").slice(1).join(" ");
}

/**
 * Weight and body measurements over time: pick the measurement and the range,
 * read the latest value, the change over that range, and every entry behind it.
 */
export function MeasurementTrendCard({
  measurements,
  metric,
  onMetricChange,
  timeZone,
  today,
  started,
  badge,
}: {
  measurements: readonly Measurement[];
  metric: MeasurementType;
  onMetricChange: (next: MeasurementType) => void;
  timeZone: string;
  /** Civil date in `timeZone`. */
  today: string;
  /** Marks the day coaching started. */
  started?: { at: string; label: string };
  /** Who logged the latest entry. */
  badge?: (entry: Measurement) => ReactNode;
}) {
  const styles = useStyles();
  const [pickedRange, setPickedRange] = useState<RangeId | null>(null);
  const [entriesOpen, setEntriesOpen] = useState(false);
  // Weight and waist always; hip and chest once there is an entry for them.
  const metrics = BODY_TYPES.filter(
    (type) =>
      type === "body_weight_kg" ||
      type === "waist_cm" ||
      latestOfType(measurements, type) != null,
  );
  const latest = latestOfType(measurements, metric);
  const series = useMemo(
    () => weightSeriesLast12Weeks(measurements, timeZone, metric),
    [measurements, metric, timeZone],
  );
  // A month by default; a wider range when a month holds too little to draw.
  const range: RangeId =
    pickedRange ?? (withinDays(series, today, 31).length >= 2 ? "1m" : "3m");
  const shown = withinDays(series, today, RANGES.find((r) => r.id === range)!.days);
  const unit = metric === "body_weight_kg" ? "kg" : "cm";
  const change =
    shown.length >= 2
      ? {
          text:
            unit === "kg"
              ? formatDeltaKg(shown[shown.length - 1]!.value - shown[0]!.value)
              : formatDeltaCm(shown[shown.length - 1]!.value - shown[0]!.value),
          since: formatCivilDate(shown[0]!.date),
        }
      : null;
  return (
    <Card style={styles.card}>
      <SegmentedControl
        options={metrics.map((type) => ({ id: type, label: measurementLabel(type) }))}
        value={metric}
        onChange={(next) => {
          onMetricChange(next);
          setPickedRange(null);
        }}
      />
      <View style={styles.valueRow}>
        <Text variant="numberXl">
          {latest ? formatKg(latest.value) : "—"}
          {latest ? <Text variant="body">{` ${unit}`}</Text> : null}
        </Text>
        <View style={styles.rangeSeg}>
          <SegmentedControl
            options={RANGES.map(({ id, label }) => ({ id, label }))}
            value={range}
            onChange={setPickedRange}
          />
        </View>
      </View>
      {latest && badge ? badge(latest) : null}
      <TrendChart
        series={shown}
        label={`${measurementLabel(metric)} trend`}
        marker={
          started
            ? { date: civilFromObservedAt(started.at, timeZone), label: started.label }
            : undefined
        }
      />
      <View style={styles.changeRow}>
        <Text variant="bodyStrong" style={styles.flex}>
          {change ? change.text : latest ? "First entry logged" : "Nothing logged yet"}
          {change ? <Text variant="caption">{` since ${change.since}`}</Text> : null}
        </Text>
        {latest ? <LinkButton label="View entries" onPress={() => setEntriesOpen(true)} /> : null}
      </View>
      <BottomSheet
        visible={entriesOpen}
        title={`${measurementLabel(metric)} entries`}
        onDismiss={() => setEntriesOpen(false)}
      >
        <ScrollView style={styles.entries}>
          {[...series].reverse().map((entry, index) => (
            <View key={entry.date} style={[styles.entry, index > 0 ? styles.entryRule : null]}>
              <Text variant="body">{formatCivilDate(entry.date)}</Text>
              <Text variant="bodyStrong">{`${formatKg(entry.value)} ${unit}`}</Text>
            </View>
          ))}
        </ScrollView>
      </BottomSheet>
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: { gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  valueRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rangeSeg: { width: 138 },
  chartWrap: { position: "relative" },
  chartMarker: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tag,
    paddingHorizontal: 8,
    paddingVertical: 3,
    position: "absolute",
    top: -8,
    zIndex: 1,
  },
  chartMarkerText: {
    color: t.colors.brandInk,
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 15,
  },
  chartEmpty: { alignItems: "center", justifyContent: "center" },
  chartEnds: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  changeRow: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingTop: 12,
  },
  entries: { maxHeight: 380 },
  entry: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 48,
  },
  entryRule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
}));
