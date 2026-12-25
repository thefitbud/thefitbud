import type { StyleProp, ViewStyle } from "react-native";
import { IconButton } from "./IconTile";

/** The bell's accessibility label: "Notifications" or "Notifications, 3 unread". */
export function bellLabel(unread: number): string {
  return unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
}

/**
 * The notifications bell: a 44 pt target with one unread dot on every tab
 * (TR-15a, kit `.circbtn .dot`): `coralStrong` with a 2 pt card ring. Coral
 * means new, never an error.
 */
export function BellButton({
  unread = 0,
  onPress,
  style,
  testID,
}: {
  unread?: number;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <IconButton
      icon="bell"
      round
      accessibilityLabel={bellLabel(unread)}
      onPress={onPress}
      dot={unread > 0}
      dotTestID="bell-unread-dot"
      style={style}
      testID={testID}
    />
  );
}
