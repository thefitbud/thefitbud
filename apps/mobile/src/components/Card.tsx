import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { createThemedStyles } from "../providers/ThemeProvider";
import { TileClip } from "./TilePart";

type Props = {
  children: ReactNode;
  /**
   * `card` (kit `.card`): 18 pt corners, 16 pt padding.
   * `group` (kit `.group`): 16 pt corners, no padding, clips its rows (use with ListRow).
   */
  variant?: "card" | "group";
  /** Due item (kit `.due`): 1.5 pt coral-strong outline. Coral means today or due, nothing else. */
  due?: boolean;
  /** Drop the card padding (the `group` variant never pads). */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
};

/**
 * Card surface on the page. Light: a soft shadow and a very faint edge. Dark: no
 * shadow, a 1 pt edge; depth comes from the surface step (bg → card).
 */
export function Card({
  children,
  variant = "card",
  due = false,
  flush = false,
  style,
  testID,
  accessibilityLabel,
}: Props) {
  const styles = useStyles();
  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.base,
        variant === "group" ? styles.group : styles.card,
        variant === "card" && !flush ? styles.padded : null,
        due ? styles.due : null,
        style,
      ]}
    >
      {variant === "group" ? <TileClip>{children}</TileClip> : children}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  base: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderWidth: 1,
    borderColor: t.colors.edge,
  },
  card: {
    borderRadius: t.radii.card,
  },
  group: {
    borderRadius: t.radii.group,
  },
  padded: {
    padding: t.layout.tileInset,
  },
  due: {
    borderWidth: 1.5,
    borderColor: t.colors.coralStrong,
  },
}));
