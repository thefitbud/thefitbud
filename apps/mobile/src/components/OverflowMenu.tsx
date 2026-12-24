import { useState } from "react";
import { Pressable, View } from "react-native";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { BottomSheet } from "./BottomSheet";

export type OverflowMenuItem = {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
};

type Props = {
  items: OverflowMenuItem[];
  label?: string;
};

/** Mobile ⋯ overflow as a bottom sheet. */
export function OverflowMenu({ items, label = "More actions" }: Props) {
  const [open, setOpen] = useState(false);
  const styles = useStyles();
  const theme = useTheme();

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={styles.trigger}
      >
        <View style={styles.triggerTile}>
          <Glyph name="more" color={theme.colors.ink} />
        </View>
      </Pressable>
      <BottomSheet
        visible={open}
        title={label}
        onDismiss={() => setOpen(false)}
      >
        <View style={styles.list}>
          {items.map((item, index) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ disabled: item.disabled }}
              disabled={item.disabled}
              onPress={() => {
                setOpen(false);
                item.onSelect();
              }}
              style={[styles.item, index > 0 ? styles.itemRule : null]}
            >
              <Text
                style={[
                  styles.itemLabel,
                  item.destructive ? styles.destructive : null,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </>
  );
}

const useStyles = createThemedStyles((t) => ({
  trigger: {
    minWidth: t.touchTarget,
    minHeight: t.touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  triggerTile: {
    alignItems: "center",
    backgroundColor: t.colors.mastBtn,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  list: {
    backgroundColor: t.colors.inset,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    paddingHorizontal: 15,
  },
  itemRule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  item: {
    minHeight: 54,
    justifyContent: "center",
    paddingVertical: 12,
  },
  itemLabel: {
    ...t.text.body.style,
    color: t.colors.ink,
    fontWeight: "600",
  },
  destructive: {
    color: t.colors.crit,
  },
}));
