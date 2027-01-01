import { Pressable, View } from "react-native";
import { fontFamilySemiBold } from "@fitbud/ui-mobile";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { Glyph, type GlyphName } from "./Glyph";
import { Text } from "./Text";

/** A number that leads somewhere: the count, what it counts, and its icon. */
export function CountTile({
  count,
  label,
  sub,
  icon,
  selected,
  onPress,
  accessibilityLabel,
  testID,
}: {
  /** Null while it is not known yet. */
  count: number | null;
  label: string;
  sub?: string;
  icon: GlyphName;
  /** Set on tiles that filter the list below them. */
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const zero = count === 0 && !selected;
  const content = (
    <>
      <View style={styles.line}>
        <Text variant="title" tone={zero ? "ink3" : "ink"} style={styles.count}>
          {count ?? "–"}
        </Text>
        <Glyph name={icon} size={18} color={zero ? colors.ink3 : colors.brandInk} />
      </View>
      <Text
        style={styles.label}
        tone={zero ? "ink3" : selected ? "brandInk" : "ink2"}
        // Three tiles on a narrow phone: the word gets a little smaller instead of breaking.
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
      {sub ? (
        <Text variant="caption" numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View
        testID={testID}
        accessibilityRole="summary"
        accessibilityLabel={accessibilityLabel}
        style={[styles.tile, zero ? styles.zero : null]}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        selected ? styles.on : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {content}
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  tile: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexBasis: 0,
    flexGrow: 1,
    gap: 2,
    minHeight: 72,
    minWidth: 0,
    paddingHorizontal: 11,
    paddingVertical: 11,
  },
  on: { backgroundColor: t.colors.brandTint, borderColor: t.colors.brand },
  zero: { opacity: 0.7 },
  pressed: { opacity: 0.7 },
  line: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  count: { fontVariant: ["tabular-nums"] },
  label: { fontFamily: fontFamilySemiBold, fontSize: 12, lineHeight: 17 },
}));
