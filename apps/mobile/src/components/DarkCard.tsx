import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** The violet panel for a page's one leading item: the coach, a reply that waits, the live plan. */
export function DarkCard({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.card, style]} testID={testID}>
      <View
        style={StyleSheet.absoluteFill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="panel" x1="0" y1="0" x2="1" y2="0.35">
              <Stop offset="0" stopColor={colors.heroB} />
              <Stop offset="1" stopColor={colors.heroA} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#panel)" />
        </Svg>
      </View>
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    backgroundColor: t.colors.heroB,
    borderRadius: t.radii.card,
    overflow: "hidden",
    padding: t.layout.tile,
  },
}));
