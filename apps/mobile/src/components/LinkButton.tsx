import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

/** A 13 pt violet text link with a 44 pt tap target. `arrow` adds the prototype's "›". */
export function LinkButton({
  label,
  onPress,
  arrow = false,
  danger = false,
  disabled = false,
  accessibilityLabel,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  arrow?: boolean;
  danger?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
      style={({ pressed }) => [
        styles.link,
        pressed || disabled ? styles.faded : null,
        style,
      ]}
    >
      <Text style={styles.label} tone={danger ? "crit" : "brandInk"}>
        {arrow ? `${label} ›` : label}
      </Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles(() => ({
  link: { justifyContent: "center", minHeight: 28 },
  label: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
  faded: { opacity: 0.55 },
}));
