import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { createThemedStyles } from "../providers/ThemeProvider";
import { PAGE_PADDING } from "./pagePadding";

/** How far the shadow reaches past the tile. */
const REACH = 24;

/**
 * One slice of a tile whose rows are drawn one by one (a virtualised list). The
 * corners and the outline belong to the first and last slice. Each slice shows
 * its own piece of the tile's shadow: a plate longer than the slice casts it, and
 * the window cuts the plate where the next slice goes on, so the shadow runs down
 * the whole tile with no seam between rows.
 */
export function TilePart({
  first,
  last,
  style,
  children,
}: {
  first: boolean;
  last: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View
      style={[
        styles.window,
        first ? styles.windowFirst : null,
        last ? styles.windowLast : null,
      ]}
    >
      <View
        style={[
          styles.plate,
          first ? styles.plateFirst : null,
          last ? styles.plateLast : null,
        ]}
      />
      <View
        style={[
          styles.part,
          first ? styles.partFirst : null,
          last ? styles.partLast : null,
          style,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

/** The inside of a tile whose rows paint to its edge: clips them to its corners. */
export function TileClip({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.clip}>{children}</View>;
}

const useStyles = createThemedStyles((t) => ({
  window: {
    marginHorizontal: -PAGE_PADDING,
    overflow: "hidden",
    paddingHorizontal: PAGE_PADDING,
    // The window is larger than the tile; what it covers stays tappable.
    pointerEvents: "box-none",
  },
  windowFirst: { marginTop: -REACH, paddingTop: REACH },
  windowLast: { marginBottom: -REACH, paddingBottom: REACH },
  plate: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderRadius: t.radii.card,
    bottom: -REACH,
    left: PAGE_PADDING,
    pointerEvents: "none",
    position: "absolute",
    right: PAGE_PADDING,
    top: -REACH,
  },
  plateFirst: { top: REACH },
  plateLast: { bottom: REACH },
  part: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: "hidden",
  },
  partFirst: {
    borderTopLeftRadius: t.radii.card,
    borderTopRightRadius: t.radii.card,
    borderTopWidth: 1,
  },
  partLast: {
    borderBottomLeftRadius: t.radii.card,
    borderBottomRightRadius: t.radii.card,
    borderBottomWidth: 1,
  },
  clip: { borderRadius: t.radii.card - 1, overflow: "hidden" },
}));
