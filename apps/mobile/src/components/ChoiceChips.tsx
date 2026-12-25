import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

export type ChoiceChip<T extends string | number> = {
  id: T;
  label: string;
  /** Spoken in place of a short label ("Mon" as "Monday, has Upper body A"). */
  accessibilityLabel?: string;
};

/** Choices that wrap: pick one, or switch several on. The chosen are filled. */
export function ChoiceChips<T extends string | number>({
  label,
  options,
  value,
  onToggle,
  multiple = false,
  style,
}: {
  /** Read before the choices. */
  label: string;
  options: readonly ChoiceChip<T>[];
  value: readonly T[];
  onToggle: (id: T) => void;
  multiple?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const group = { accessibilityLabel: label, style: [styles.row, style] };
  const chips = options.map((option) => {
    const on = value.includes(option.id);
    const shared = {
      accessibilityLabel: option.accessibilityLabel ?? option.label,
      onPress: () => onToggle(option.id),
      style: ({ pressed }: { pressed: boolean }) => [
        styles.chip,
        on ? styles.on : null,
        pressed ? styles.pressed : null,
      ],
      children: (
        <Text style={styles.label} tone={on ? "onSolid" : "brandInk"}>
          {option.label}
        </Text>
      ),
    };
    return multiple ? (
      <Pressable
        key={option.id}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        aria-checked={on}
        {...shared}
      />
    ) : (
      <Pressable
        key={option.id}
        accessibilityRole="radio"
        accessibilityState={{ checked: on, selected: on }}
        aria-checked={on}
        {...shared}
      />
    );
  });
  return multiple ? (
    <View {...group}>{chips}</View>
  ) : (
    <View accessibilityRole="radiogroup" {...group}>
      {chips}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    justifyContent: "center",
    minHeight: t.touchTarget,
    minWidth: t.touchTarget,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  on: { backgroundColor: t.colors.solid },
  pressed: { opacity: 0.7 },
  label: { fontSize: 13, fontWeight: "600", lineHeight: 18, textAlign: "center" },
}));
