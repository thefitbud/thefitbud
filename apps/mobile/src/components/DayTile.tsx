import { View } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

/** The weekday that leads a schedule row ("Mon"); today's is filled. */
export function DayTile({ label, active = false }: { label: string; active?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.tile, active ? styles.on : null]}>
      <Text
        style={styles.label}
        tone={active ? "onSolid" : "brandInk"}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {label}
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  tile: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    height: 40,
    justifyContent: "center",
    minWidth: 40,
    paddingHorizontal: 4,
  },
  on: { backgroundColor: t.colors.solid },
  label: { fontSize: 12, fontWeight: "700", lineHeight: 16 },
}));
