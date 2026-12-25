import type { ReactNode } from "react";
import {
  Pressable,
  View,
  type LayoutChangeEvent,
  type StyleProp, 
  type ViewStyle,
} from "react-native";
import { Badge } from "./Badge";
import { Text } from "./Text";
import {
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";

export type TabBarItem<K extends string> = {
  key: K;
  label: string;
  /** Icon; receives the tab's colour (violet when active, grey otherwise). */
  icon: (color: string) => ReactNode;
  /** Unread count, or "dot" for a plain notification dot. */
  badge?: number | "dot";
  testID?: string;
};

type Props<K extends string> = {
  items: ReadonlyArray<TabBarItem<K>>;
  activeKey: K;
  onSelect: (key: K) => void;
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
};

/**
 * The bottom tab bar both shells use: a white bar with a hairline on top. The
 * active tab is a violet-tint pill. Badges are coral with a navy numeral.
 */
export function TabBar<K extends string>({
  items,
  activeKey,
  onSelect,
  style,
  onLayout,
}: Props<K>) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={[styles.bar, style]} onLayout={onLayout}>
      {items.map((item) => {
        const active = item.key === activeKey;
        const color = active ? theme.colors.brandInk : theme.colors.ink3;
        const unread =
          typeof item.badge === "number" && item.badge > 0
            ? `, ${item.badge} unread`
            : item.badge === "dot"
              ? ", new"
              : "";
        return (
          <Pressable
            key={item.key}
            testID={item.testID}
            accessibilityRole="tab"
            accessibilityLabel={`${item.label}${unread}`}
            accessibilityState={{ selected: active }}
            aria-selected={active}
            onPress={() => onSelect(item.key)}
            style={[styles.tab, active ? styles.tabActive : null]}
          >
            <View style={styles.iconWrap}>
              {item.icon(color)}
              {item.badge === "dot" ? (
                <Badge dot style={styles.dot} />
              ) : typeof item.badge === "number" ? (
                <Badge count={item.badge} style={styles.badge} />
              ) : null}
            </View>
            <Text variant="tab" style={{ color }} numberOfLines={1}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  bar: {
    backgroundColor: t.colors.mast,
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    paddingBottom: 10,
    paddingHorizontal: 6,
    paddingTop: 8,
  },
  tab: {
    alignItems: "center",
    borderRadius: t.radii.tab,
    flex: 1,
    gap: 5,
    justifyContent: "center",
    minHeight: 54,
    paddingVertical: 7,
  },
  tabActive: {
    backgroundColor: t.colors.brandTint,
  },
  iconWrap: {
    position: "relative",
  },
  badge: {
    left: 14,
    position: "absolute",
    top: -7,
  },
  dot: {
    position: "absolute",
    right: -6,
    top: -3,
  },
}));
