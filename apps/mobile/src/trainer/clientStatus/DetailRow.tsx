import type { ReactNode } from "react";
import { View } from "react-native";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { IconTile } from "../../components/IconTile";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

/** A read-only row on the client page: icon tile, title, full-length lines, one action. */
export function DetailRow({
  icon,
  title,
  lines,
  trailing,
  divider = false,
  accessibilityLabel,
}: {
  icon: GlyphName;
  title: string;
  lines: ReadonlyArray<string | null>;
  trailing?: ReactNode;
  divider?: boolean;
  accessibilityLabel?: string;
}) {
  const styles = useStyles();
  return (
    <View>
      {divider ? <View style={styles.divider} /> : null}
      <View style={styles.row} accessibilityLabel={accessibilityLabel}>
        <IconTile icon={icon} />
        <View style={styles.text}>
          <Text variant="bodyStrong">{title}</Text>
          {lines.map((line) =>
            line ? (
              <Text key={line} variant="caption">
                {line}
              </Text>
            ) : null,
          )}
        </View>
        {trailing}
      </View>
    </View>
  );
}

/** One thing the client logged: what, when, and Edit where the coach may change it. */
export function LoggedRow({
  icon,
  title,
  when,
  trailing,
  divider = false,
}: {
  icon: GlyphName;
  title: string;
  when: string;
  trailing?: ReactNode;
  divider?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View>
      {divider ? <View style={styles.divider} /> : null}
      <View style={[styles.row, styles.logged]}>
        <Glyph name={icon} size={18} color={colors.brandInk} />
        <View style={styles.text}>
          <Text variant="body" numberOfLines={2} style={styles.loggedTitle}>
            {title}
          </Text>
          <Text variant="caption">{when}</Text>
        </View>
        {trailing}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  divider: { backgroundColor: t.colors.line, height: 1, marginHorizontal: t.layout.tileInset },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 12,
  },
  logged: { minHeight: 58, paddingVertical: 9 },
  loggedTitle: { fontWeight: "600" },
  text: { flex: 1, gap: 2, minWidth: 0 },
}));
