import { View, type StyleProp, type ViewStyle } from "react-native";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** One quiet line above saved content: what is shown, and what has to wait. */
export function OfflineNote({
  text,
  style,
}: {
  text: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.note, style]} accessibilityRole="alert">
      <Glyph name="cloudAlert" size={18} color={colors.ink2} />
      <Text variant="subhead" tone="ink2" style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  note: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: t.radii.toast,
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  text: { flex: 1 },
}));
