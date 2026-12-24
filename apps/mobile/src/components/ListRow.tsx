import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

type Props = {
  title: string;
  subtitle?: string;
  /** Leading icon in a 38 pt violet tile; receives the icon colour. */
  icon?: (color: string) => ReactNode;
  /** Trailing value text (ink3), e.g. "On" or "Wed 21 Oct". */
  value?: string;
  /** Trailing element after the value (a Switch, a chip). */
  trailing?: ReactNode;
  /** Chevron; defaults to shown when the row is pressable. */
  chevron?: boolean;
  /** Destructive row (kit `.li.danger`): crit title. */
  danger?: boolean;
  /** Hairline above the row, inset past the icon (kit `.li + .li`). Set on every row but the first. */
  divider?: boolean;
  /** No side padding: the row sits straight on a sheet or a padded card. */
  flush?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
};

/**
 * Kit `.li`: a 52 pt list row for a `Card variant="group"`. Neutral icon tile
 * (fill with an ink2 icon), ink title, ink3 trailing value, ink4 chevron,
 * line dividers.
 */
export function ListRow({
  title,
  subtitle,
  icon,
  value,
  trailing,
  chevron,
  danger = false,
  divider = false,
  flush = false,
  onPress,
  disabled = false,
  accessibilityLabel,
  testID,
}: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const showChevron = chevron ?? Boolean(onPress);
  const content = (
    <>
      {divider ? (
        <View style={[styles.divider, flush ? styles.dividerFlush : null]} />
      ) : null}
      {icon ? (
        <View style={[styles.iconTile, danger ? styles.iconTileDanger : null]}>{icon(danger ? theme.colors.crit : theme.colors.brandInk)}</View>
      ) : null}
      <View style={styles.text}>
        <Text
          variant="bodyStrong"
          tone={danger ? "crit" : disabled ? "ink4" : "ink"}
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value || trailing || showChevron ? (
        <View style={styles.trailing}>
          {value ? (
            <Text tone="ink3" style={styles.value} numberOfLines={1}>
              {value}
            </Text>
          ) : null}
          {trailing}
          {showChevron ? (
            <Glyph name="next" size={20} color={disabled ? theme.colors.ink4 : theme.colors.ink} />
          ) : null}
        </View>
      ) : null}
    </>
  );

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.row, flush ? styles.flush : null]}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? (value ? `${title}, ${value}` : title)
      }
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        flush ? styles.flush : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
    >
      {content}
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 15,
    paddingVertical: 12,
    position: "relative",
  },
  pressed: {
    backgroundColor: t.colors.fill,
  },
  divider: {
    backgroundColor: t.colors.line,
    height: 1,
    left: 15,
    position: "absolute",
    right: 15,
    top: 0,
  },
  flush: { paddingHorizontal: 0 },
  dividerFlush: { left: 0, right: 0 },
  iconTile: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  iconTileDanger: { backgroundColor: t.colors.critTint },
  text: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  trailing: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  value: {
    fontSize: 13,
  },
}));
