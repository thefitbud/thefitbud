import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "../../components/Button";
import { HeaderBack } from "../../components/HeaderBack";
import { PAGE_PADDING } from "../../components/pagePadding";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";

type Props = {
  title: string;
  subtitle?: string;
  leftLabel?: string;
  onLeft: () => void;
  rightLabel: string;
  onRight: () => void;
  rightDisabled?: boolean;
  busy?: boolean;
  /** Sits under the title inside the header block (the search field). */
  children?: ReactNode;
};

/**
 * The header block of a food screen (TR-26a–e, TR-08b/c): the way out, a
 * title with one line under it, and the screen's own action (Save, Add). A
 * disabled action is announced as disabled, not shown by colour alone.
 */
export function FoodNavHeader({
  title,
  subtitle,
  leftLabel = "Cancel",
  onLeft,
  rightLabel,
  onRight,
  rightDisabled = false,
  busy = false,
  children,
}: Props) {
  const styles = useStyles();
  return (
    <View style={styles.bar}>
      <HeaderBack onPress={onLeft} label={leftLabel} accessibilityLabel={leftLabel} />
      <View style={styles.row}>
        <View style={styles.titles}>
          <Text variant="largeTitle" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
        </View>
        <Button
          label={rightLabel}
          size="sm"
          disabled={rightDisabled}
          loading={busy}
          onPress={onRight}
        />
      </View>
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  bar: {
    backgroundColor: t.colors.mast,
    paddingBottom: 12,
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 16,
  },
  row: { alignItems: "center", flexDirection: "row", gap: 12, marginTop: 4 },
  titles: { flex: 1, gap: 3, minWidth: 0 },
}));
