import { Pressable, View } from "react-native";
import type { ReactNode } from "react";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** One option in a sheet: optional lead, label and detail, a round mark on the right. */
export function ChoiceRow({
  label,
  detail,
  accessibilityLabel = detail ? `${label}, ${detail}` : label,
  selected,
  onPress,
  lead,
  divider = false,
  testID,
}: {
  label: string;
  detail?: string;
  accessibilityLabel?: string;
  selected: boolean;
  onPress: () => void;
  lead?: ReactNode;
  divider?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: selected, selected }}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        divider ? styles.divider : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {lead}
      <View style={styles.text}>
        <Text variant="bodyStrong">{label}</Text>
        {detail ? <Text variant="caption">{detail}</Text> : null}
      </View>
      <View style={[styles.mark, selected ? styles.markOn : null]}>
        {selected ? (
          <Glyph name="check" size={15} color={colors.onSolid} />
        ) : null}
      </View>
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 52,
    paddingVertical: 10,
  },
  divider: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  pressed: { opacity: 0.6 },
  text: { flex: 1, gap: 2, minWidth: 0 },
  mark: {
    alignItems: "center",
    borderColor: t.colors.inputEdge,
    borderRadius: 13,
    borderWidth: 1.5,
    height: 26,
    justifyContent: "center",
    width: 26,
  },
  markOn: { backgroundColor: t.colors.solid, borderColor: t.colors.solid },
}));
