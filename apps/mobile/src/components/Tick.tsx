import { Pressable, View } from "react-native";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** A box to tick with the sentence it agrees to. */
export function Tick({
  label,
  checked,
  onChange,
  testID,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      // react-native-web reads aria-checked, not accessibilityState.checked.
      aria-checked={checked}
      onPress={() => onChange(!checked)}
      style={styles.row}
    >
      <View style={[styles.box, checked ? styles.boxOn : null]}>
        {checked ? <Glyph name="check" color={colors.onSolid} size={16} strokeWidth={3} /> : null}
      </View>
      <Text variant="body" style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: { alignItems: "flex-start", flexDirection: "row", gap: 12, minHeight: 44, paddingVertical: 4 },
  box: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.ink4,
    borderRadius: 7,
    borderWidth: 1.5,
    height: 26,
    justifyContent: "center",
    width: 26,
  },
  boxOn: { backgroundColor: t.colors.solid, borderColor: t.colors.solid },
  label: { flex: 1 },
}));
