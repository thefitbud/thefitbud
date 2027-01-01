import { View } from "react-native";
import { createThemedStyles } from "../providers/ThemeProvider";
import { Bone } from "../motion/Bone";

/**
 * Loading state of a list page: one card of rows (icon tile, title, caption),
 * the shape the content lands in.
 */
export function ListSkeleton({
  label,
  rows = 4,
}: {
  /** Read by screen readers ("Loading notifications"). */
  label: string;
  rows?: number;
}) {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={styles.card}
    >
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={[styles.row, row > 0 ? styles.rule : null]}>
          <Bone style={styles.tile} />
          <View style={styles.lines}>
            <Bone style={[styles.block, styles.title]} />
            <Bone style={[styles.block, styles.caption]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    overflow: "hidden",
    paddingHorizontal: t.layout.tileInset,
  },
  row: { alignItems: "center", flexDirection: "row", gap: 11, paddingVertical: 14 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  tile: {
    backgroundColor: t.colors.fill,
    borderRadius: t.radii.tile,
    height: 38,
    width: 38,
  },
  lines: { flex: 1, gap: 8 },
  block: { backgroundColor: t.colors.fill, borderRadius: 5 },
  title: { height: 13, width: "62%" },
  caption: { height: 10, width: "40%" },
}));
