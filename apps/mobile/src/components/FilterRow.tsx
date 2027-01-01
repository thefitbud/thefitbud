import { Pressable, ScrollView } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";
import { PAGE_PADDING } from "./pagePadding";

/**
 * A row of filters that scrolls sideways past the page edge. The chosen one
 * is a violet pill; the rest are plain words.
 */
export function FilterRow<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ id: T; label: string; testID?: string; accessibilityLabel?: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
      keyboardShouldPersistTaps="handled"
    >
      {options.map(({ id, label, testID, accessibilityLabel }) => {
        const selected = id === value;
        return (
          <Pressable
            key={id}
            testID={testID}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ selected }}
            onPress={() => onChange(id)}
            style={({ pressed }) => [
              styles.item,
              selected ? styles.itemOn : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={styles.label} tone={selected ? "brandInk" : "ink3"}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = createThemedStyles((t) => ({
  scroll: { flexGrow: 0, marginBottom: t.layout.list, marginHorizontal: -PAGE_PADDING },
  row: { flexDirection: "row", gap: 2, paddingHorizontal: PAGE_PADDING },
  item: {
    borderRadius: t.radii.chip,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 12,
  },
  itemOn: { backgroundColor: t.colors.brandTint },
  label: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
  pressed: { opacity: 0.6 },
}));
