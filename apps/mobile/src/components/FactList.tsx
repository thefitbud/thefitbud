import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

export type Fact = {
  title: string;
  caption?: string | null;
  /** Right-aligned value, or an element such as a status tag. */
  value?: ReactNode;
};

/** The bordered list inside a sheet: bold title, caption, value on the right. */
export function FactList({ items }: { items: readonly Fact[] }) {
  const styles = useStyles();
  return (
    <View style={styles.box}>
      {items.map((item, index) => (
        <View
          key={`${item.title}-${index}`}
          style={[styles.row, index > 0 ? styles.rule : null]}
        >
          <View style={styles.copy}>
            <Text variant="bodyStrong">{item.title}</Text>
            {item.caption ? <Text variant="caption">{item.caption}</Text> : null}
          </View>
          {typeof item.value === "string" ? (
            <Text variant="numberSm">{item.value}</Text>
          ) : (
            item.value
          )}
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  box: {
    backgroundColor: t.colors.input,
    borderColor: t.colors.edge,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: t.layout.tileInset,
  },
  row: { alignItems: "center", flexDirection: "row", gap: 12, minHeight: 58, paddingVertical: 11 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  copy: { flex: 1, gap: 3, minWidth: 0 },
}));
