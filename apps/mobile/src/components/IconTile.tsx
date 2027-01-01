import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Glyph, type GlyphName } from "./Glyph";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

export type IconTileTone = "brand" | "good" | "solid" | "neutral" | "danger";

/** The 38 pt rounded icon tile that leads a row or a card. Decorative. */
export function IconTile({
  icon,
  tone = "brand",
  style,
}: {
  icon: GlyphName;
  tone?: IconTileTone;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [bg, fg] = {
    brand: [colors.brandTint, colors.brandInk],
    good: [colors.doneTint, colors.done],
    solid: [colors.solid, colors.onSolid],
    neutral: [colors.fill, colors.ink2],
    danger: [colors.critTint, colors.crit],
  }[tone] as [string, string];
  return (
    <View style={[styles.tile, { backgroundColor: bg }, style]}>
      <Glyph name={icon} color={fg} size={18} />
    </View>
  );
}

/** Icon-only button: a 38 pt tile with a 44 pt tap target. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  dot = false,
  dotTestID,
  tone = "neutral",
  round = false,
  disabled = false,
  testID,
  style,
}: {
  icon: GlyphName;
  accessibilityLabel: string;
  onPress?: () => void;
  /** Pink "something new" dot. */
  dot?: boolean;
  dotTestID?: string;
  /** `neutral` sits on a header block, `brand` on a card or sheet, `card` the same tile with a purple icon. */
  tone?: "neutral" | "brand" | "card";
  /** A circle: the status buttons beside a tab title. */
  round?: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={disabled ? { disabled } : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.hit,
        pressed ? styles.pressed : null,
        disabled ? styles.disabled : null,
        style,
      ]}
    >
      <View
        style={[
          styles.tile,
          round ? styles.round : null,
          {
            backgroundColor: { neutral: colors.mastBtn, brand: colors.brandTint, card: colors.mastBtn }[tone],
          },
        ]}
      >
        <Glyph name={icon} color={tone === "neutral" ? colors.ink : colors.brandInk} />
        {dot ? <View style={styles.dot} testID={dotTestID} /> : null}
      </View>
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  tile: {
    alignItems: "center",
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  round: { borderRadius: 19 },
  hit: {
    alignItems: "center",
    height: t.touchTarget,
    justifyContent: "center",
    // The tap area is 3 pt wider than the tile on each side; the tile keeps the edge.
    marginHorizontal: -3,
    width: t.touchTarget,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  dot: {
    backgroundColor: t.colors.coral,
    borderColor: t.colors.mast,
    borderRadius: 6,
    borderWidth: 2,
    height: 11,
    position: "absolute",
    right: 4,
    top: 4,
    width: 11,
  },
}));
