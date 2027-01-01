import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

/**
 * The white header block at the top of a tab or page: title, one line under
 * it, actions on the right, and optional content below (the week strip).
 * Pass it to `Screen`'s `mast` so it runs edge to edge under the status bar.
 */
export function Mast({
  title,
  subtitle,
  subtitleTestID,
  leading,
  actions,
  children,
  plain = false,
  style,
  testID,
}: {
  title: string;
  subtitle?: ReactNode;
  subtitleTestID?: string;
  /** Back control on a pushed page. */
  leading?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  /** Straight on the page (coach tabs and pages): no white block, inside the page padding. */
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.mast, plain ? styles.plain : null, style]} testID={testID}>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      {title ? (
        <View style={styles.row}>
          <View style={styles.titles}>
            <Text variant="largeTitle" accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text variant="caption" testID={subtitleTestID}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {actions ? <View style={styles.actions}>{actions}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A card or section heading with an optional link or count on the right. */
export function SectionTitle({
  title,
  right,
  first = false,
  stacked = false,
  style,
}: {
  title: string;
  right?: ReactNode;
  /** First item in a card: no space above. */
  first?: boolean;
  /** Straight in a stack with a gap, not in one View with its content. */
  stacked?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.section, first ? styles.sectionFirst : null, stacked ? styles.sectionStacked : null, style]}>
      <Text variant="headline" accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {typeof right === "string" ? (
        <Text variant="caption">{right}</Text>
      ) : right ? (
        <View style={styles.sectionRight}>{right}</View>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  mast: {
    backgroundColor: t.colors.mast,
    paddingBottom: 12,
    paddingHorizontal: t.layout.gutter,
    paddingTop: 16,
  },
  plain: { backgroundColor: "transparent", paddingBottom: t.layout.block, paddingHorizontal: 0, paddingTop: 0 },
  leading: { marginBottom: 4 },
  row: { alignItems: "center", flexDirection: "row", gap: 10 },
  titles: { flex: 1, gap: 2, minWidth: 0 },
  actions: { alignItems: "center", flexDirection: "row", gap: t.layout.pair },
  section: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    marginBottom: t.layout.list,
    // On top of the gap every block already leaves below itself.
    marginTop: t.layout.section - t.layout.block,
  },
  sectionFirst: { marginTop: 0 },
  sectionStacked: { marginBottom: t.layout.list - t.layout.block },
  // A link or a tag is taller than the title: it must not push the tile away.
  sectionRight: { marginVertical: -12 },
  sectionTitle: { flexShrink: 1 },
}));
