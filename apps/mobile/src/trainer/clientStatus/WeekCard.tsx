import { View } from "react-native";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { StatRow } from "../../components/StatRow";
import { Text } from "../../components/Text";
import type { WeekDayCell } from "./model";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

export type WeekTile = { value: string; label: string };

/** Frames 18 / TM-03a: seven day marks, then workout/meal counts. */
export function WeekCard({
  cells,
  tiles,
  note,
  showCounts = false,
}: {
  cells: WeekDayCell[];
  tiles: WeekTile[];
  /** One line in place of the counts (an ended client has none). */
  note?: string;
  /** Per-day "1/1" under the dots — off in v3 (TM-03a). */
  showCounts?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Card>
      <View style={styles.week}>
        {cells.map((cell) => (
          <View
            key={cell.date}
            style={styles.day}
            accessible
            accessibilityLabel={`${cell.letter}: ${cell.mark === "done" ? "done" : cell.mark === "missed" ? "missed" : "nothing logged"}, ${cell.count}`}
          >
            <Text variant="caption">{cell.letter}</Text>
            <View
              style={[
                styles.mark,
                cell.mark === "done" ? styles.markDone : null,
                cell.mark === "missed" ? styles.markMissed : null,
              ]}
            >
              {cell.mark === "done" ? (
                <Glyph name="check" size={16} color={colors.onSolid} />
              ) : cell.mark === "missed" ? (
                <Glyph name="close" size={16} color={colors.crit} />
              ) : (
                <Glyph name="minus" size={14} color={colors.ink3} />
              )}
            </View>
            {showCounts ? (
              <Text variant="caption" style={styles.count}>
                {cell.count}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {tiles.length > 0 ? <StatRow items={tiles} style={styles.stats} /> : null}
      {note ? (
        <Text variant="caption" style={styles.note}>
          {note}
        </Text>
      ) : null}
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  week: { flexDirection: "row" },
  day: { alignItems: "center", flex: 1, gap: 6 },
  mark: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: 11,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  markDone: { backgroundColor: t.colors.solid },
  markMissed: { backgroundColor: t.colors.critTint },
  count: { fontVariant: ["tabular-nums"] },
  stats: { marginTop: 15 },
  note: { marginTop: 13 },
}));
