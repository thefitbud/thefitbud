import { useEffect, useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "./Text";
import { PAGE_PADDING } from "./pagePadding";
import { createThemedStyles } from "../providers/ThemeProvider";

/**
 * The sections of one client's page: underlined words that scroll sideways
 * past the page edge. The chosen one is always scrolled into view, also when
 * the strip is drawn again on another section's own list.
 */
export function TabStrip<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: ReadonlyArray<{ id: T; label: string; testID?: string }>;
  value: T;
  onChange: (id: T) => void;
  testID?: string;
}) {
  const styles = useStyles();
  const scroller = useRef<ScrollView>(null);
  const spots = useRef(new Map<T, number>());

  function reveal(id: T, animated: boolean) {
    const x = spots.current.get(id);
    if (x == null) return;
    // Leaves a piece of the tab before it on screen, so it reads as a row.
    scroller.current?.scrollTo?.({ x: Math.max(0, x - 72), animated });
  }

  useEffect(() => {
    reveal(value, true);
  }, [value]);

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.rule} />
      <ScrollView
        ref={scroller}
        horizontal
        accessibilityRole="tablist"
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.row}
      >
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <Pressable
              key={option.id}
              testID={option.testID}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              aria-selected={selected}
              onLayout={(event) => {
                spots.current.set(option.id, event.nativeEvent.layout.x);
                if (selected) reveal(option.id, false);
              }}
              onPress={() => onChange(option.id)}
              style={({ pressed }) => [styles.tab, pressed ? styles.pressed : null]}
            >
              <Text style={styles.label} tone={selected ? "brandInk" : "ink3"}>
                {option.label}
              </Text>
              <View style={[styles.mark, selected ? styles.markOn : null]} />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  wrap: { marginBottom: t.layout.block, marginHorizontal: -PAGE_PADDING },
  rule: {
    backgroundColor: t.colors.line2,
    bottom: 0,
    height: 1,
    left: PAGE_PADDING,
    position: "absolute",
    right: PAGE_PADDING,
  },
  row: { flexDirection: "row", gap: 4, paddingHorizontal: PAGE_PADDING - 9 },
  tab: { justifyContent: "center", minHeight: 46, paddingHorizontal: 9 },
  label: { fontSize: 14, fontWeight: "600", lineHeight: 19 },
  mark: {
    borderRadius: 2,
    bottom: 0,
    height: 3,
    left: 9,
    position: "absolute",
    right: 9,
  },
  markOn: { backgroundColor: t.colors.brandInk },
  pressed: { opacity: 0.6 },
}));
