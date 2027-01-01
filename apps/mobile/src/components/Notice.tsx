import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Glyph, type GlyphName } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

export type NoticeTone = "neutral" | "attention" | "good";

/** A tinted line with an icon: what the page can't do now, or what just happened. */
export function Notice({
  icon,
  text,
  tone = "neutral",
  actionLabel,
  onAction,
  actionDisabled = false,
  actionTestID,
  style,
  testID,
}: {
  icon: GlyphName;
  text: string;
  tone?: NoticeTone;
  actionLabel?: string;
  onAction?: (() => void) | undefined;
  actionDisabled?: boolean;
  actionTestID?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [bg, ink] = {
    neutral: [colors.fill2, colors.ink2],
    attention: [colors.warnTint, colors.warn],
    good: [colors.doneTint, colors.done],
  }[tone] as [string, string];
  return (
    <View
      style={[styles.box, { backgroundColor: bg }, style]}
      accessibilityRole="alert"
      testID={testID}
    >
      <Glyph name={icon} size={18} color={ink} />
      <Text variant="subhead" style={[styles.text, { color: ink }]}>
        {text}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          testID={actionTestID}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          accessibilityState={{ disabled: actionDisabled }}
          disabled={actionDisabled}
          onPress={onAction}
          style={({ pressed }) => [
            styles.action,
            pressed || actionDisabled ? styles.faded : null,
          ]}
        >
          <Text style={[styles.actionText, { color: ink }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  box: {
    alignItems: "center",
    borderRadius: t.radii.button,
    flexDirection: "row",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: t.layout.tile,
    paddingVertical: 10,
  },
  text: { flex: 1 },
  action: {
    justifyContent: "center",
    marginVertical: -10,
    minHeight: t.touchTarget,
    paddingLeft: 8,
  },
  actionText: { fontSize: 13, fontWeight: "700", lineHeight: 18 },
  faded: { opacity: 0.5 },
}));
