import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Glyph, type GlyphName } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/**
 * The centred block of an empty, waiting or one-off page: icon tile, title and
 * one or two lines. Actions go in `children` or the page's footer.
 */
export function StateHero({
  icon,
  tone = "brand",
  title,
  body,
  children,
  style,
}: {
  icon: GlyphName;
  tone?: "brand" | "good" | "danger";
  title: string;
  body?: string;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const look = {
    brand: { fill: colors.brandTint, ink: colors.brandInk },
    good: { fill: colors.doneTint, ink: colors.done },
    danger: { fill: colors.critTint, ink: colors.crit },
  }[tone];
  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.tile, { backgroundColor: look.fill }]}>
        <Glyph name={icon} color={look.ink} size={28} />
      </View>
      <Text variant="title" style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {body ? (
        <Text variant="body" tone="ink2" style={styles.body}>
          {body}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const useStyles = createThemedStyles(() => ({
  wrap: { alignItems: "center" },
  tile: {
    alignItems: "center",
    borderRadius: 20,
    height: 64,
    justifyContent: "center",
    marginBottom: 14,
    width: 64,
  },
  title: { marginBottom: 6, textAlign: "center" },
  body: { maxWidth: 320, textAlign: "center" },
}));
