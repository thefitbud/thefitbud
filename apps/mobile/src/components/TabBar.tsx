import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Pressable,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { EASE_IN_OUT, move } from "../motion/timing";
import { Badge } from "./Badge";
import { useReducedMotion } from "./notice/useReducedMotion";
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

const BAR_PADDING = 6;
export const PILL_MS = 260;

/**
 * The bottom tab bar both shells use: a white bar with a hairline on top. The
 * active tab is a violet-tint pill that glides to the tab you tap. Badges are coral with a navy numeral.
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
  const reduced = useReducedMotion();
  const at = Math.max(0, items.findIndex((item) => item.key === activeKey));
  // Until the bar is measured the active tab colours itself.
  const [tabWidth, setTabWidth] = useState(0);
  const pill = useRef(new Animated.Value(at)).current;
  useEffect(() => {
    const run = move(pill, at, reduced ? 1 : PILL_MS, { easing: EASE_IN_OUT });
    run.start();
    return () => run.stop();
  }, [at, pill, reduced]);
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, style]}
      onLayout={(event) => {
        setTabWidth((event.nativeEvent.layout.width - 2 * BAR_PADDING) / items.length);
        onLayout?.(event);
      }}
    >
      {tabWidth > 0 ? (
        <Animated.View
          style={[
            styles.pill,
            {
              transform: [
                {
                  translateX: pill.interpolate({
                    inputRange: [0, Math.max(1, items.length - 1)],
                    outputRange: [0, tabWidth * Math.max(1, items.length - 1)],
                  }),
                },
              ],
              width: tabWidth,
            },
          ]}
        />
      ) : null}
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
            style={[styles.tab, active && tabWidth <= 0 ? styles.tabActive : null]}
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
    paddingHorizontal: BAR_PADDING,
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
  pill: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tab,
    bottom: 10,
    left: BAR_PADDING,
    pointerEvents: "none",
    position: "absolute",
    top: 8,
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
