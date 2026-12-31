import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { createThemedStyles } from "../providers/ThemeProvider";

/** The navy panel for a page's one leading item: the coach, a reply that waits, the live plan. */
export function DarkCard({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    backgroundColor: t.colors.heroB,
    borderRadius: t.radii.card,
    overflow: "hidden",
    padding: 15,
  },
}));
