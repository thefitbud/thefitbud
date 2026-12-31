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
  /** Icon; receives the tab's colour (on the filled mark when active, grey otherwise). */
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
 * active tab sits on a filled mark (navy, white in dark) that glides to the tab
 * you tap; each icon turns as the mark passes under it, so it never stands
 * light on light. Badges are coral with a navy numeral.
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
      {items.map((item, index) => {
        const active = item.key === activeKey;
        const over = pill.interpolate({
          inputRange: [index - 1, index, index + 1],
          outputRange: [0, 1, 0],
          extrapolate: "clamp",
        });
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
              {tabWidth > 0 ? (
                <>
                  <Animated.View
                    style={{ opacity: Animated.subtract(1, over) }}
                  >
                    {item.icon(theme.colors.ink3)}
                  </Animated.View>
                  <Animated.View style={[styles.iconOver, { opacity: over }]}>
                    {item.icon(theme.colors.onSolid)}
                  </Animated.View>
                </>
              ) : (
                item.icon(active ? theme.colors.onSolid : theme.colors.ink3)
              )}
              {item.badge === "dot" ? (
                <Badge dot style={styles.dot} />
              ) : typeof item.badge === "number" ? (
                <Badge count={item.badge} style={styles.badge} />
              ) : null}
            </View>
            {/* Two of each, cross-faded by where the mark is, so both stay readable while it passes. */}
            <View style={styles.labelBox}>
              <Animated.View style={tabWidth > 0 ? { opacity: Animated.subtract(1, over) } : null}>
                <Text variant="tab" tone={active && tabWidth <= 0 ? "onSolid" : "ink3"} numberOfLines={1}>
                  {item.label}
                </Text>
              </Animated.View>
              {tabWidth > 0 ? (
                <Animated.View
                  aria-hidden
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[styles.labelOver, { opacity: over }]}
                >
                  <Text variant="tab" tone="onSolid" numberOfLines={1} style={styles.labelText}>
                    {item.label}
                  </Text>
                </Animated.View>
              ) : null}
            </View>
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
    backgroundColor: t.colors.solid,
    borderRadius: t.radii.tab,
    bottom: 10,
    left: BAR_PADDING,
    pointerEvents: "none",
    position: "absolute",
    top: 8,
  },
  tabActive: {
    backgroundColor: t.colors.solid,
  },
  iconWrap: {
    position: "relative",
  },
  iconOver: {
    left: 0,
    position: "absolute",
    top: 0,
  },
  labelOver: { left: 0, position: "absolute", right: 0, top: 0 },
  labelBox: { maxWidth: "100%" },
  labelText: { textAlign: "center" },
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
