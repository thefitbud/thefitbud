import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** The hill-and-sun drawing in the corner of the dark hero card. Decorative. */
function Hills() {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View
      style={styles.art}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={138} height={101} viewBox="0 0 150 110">
        <Defs>
          <LinearGradient id="hills">
            <Stop offset="0" stopColor={colors.heroB} />
            <Stop offset="1" stopColor={colors.artA} />
          </LinearGradient>
        </Defs>
        <Circle cx={105} cy={34} r={18} fill={colors.artSun} />
        <Path d="M0 88Q48 23 84 46T150 60V110H0" fill="url(#hills)" />
        <Path d="M0 95Q83 73 150 34V110H0" fill={colors.artB} />
        <Path d="M0 85Q85 120 150 68V110H0" fill={colors.heroB} />
      </Svg>
    </View>
  );
}

/** The dark card for the day's one main thing: eyebrow, title, detail, action. */
export function HeroCard({
  eyebrow,
  title,
  detail,
  accessibilityLabel,
  children,
  testID,
  style,
}: {
  eyebrow?: string | null;
  title: string;
  detail?: string | null;
  /** Spoken for the copy block; the action stays its own control. */
  accessibilityLabel?: string;
  /** The action, usually one `HeroButton`. */
  children?: ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.card, style]} testID={testID}>
      <Hills />
      <View style={styles.copy} accessibilityLabel={accessibilityLabel}>
        {eyebrow ? (
          <Text variant="label" tone="heroSub">
            {eyebrow}
          </Text>
        ) : null}
        <Text style={styles.title}>{title}</Text>
        {detail ? (
          <Text variant="caption" tone="heroSub">
            {detail}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function HeroButton({
  label,
  accessibilityLabel = label,
  onPress,
  disabled = false,
  testID,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed || disabled ? styles.faded : null,
      ]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
      <Glyph name="arrow" color={colors.heroBtnFg} size={20} />
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    backgroundColor: t.colors.heroB,
    borderRadius: t.radii.card,
    overflow: "hidden",
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  art: { position: "absolute", right: 0, top: 0 },
  copy: { gap: 4, maxWidth: "72%", minHeight: 62 },
  title: {
    color: t.colors.heroFg,
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.8,
    lineHeight: 29,
  },
  button: {
    alignItems: "center",
    backgroundColor: t.colors.heroBtn,
    borderRadius: t.radii.button,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  buttonLabel: {
    color: t.colors.heroBtnFg,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  },
  faded: { opacity: 0.85 },
}));
