import { View } from "react-native";
import { Card } from "../components/Card";
import { Glyph } from "../components/Glyph";
import { Text } from "../components/Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** What has happened and what comes next, one line each. */
export function StepList({
  steps,
}: {
  steps: ReadonlyArray<{ id: string; label: string; done: boolean }>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Card flush>
      {steps.map((step, index) => (
        <View
          key={step.id}
          accessible
          accessibilityLabel={`${step.label}, ${step.done ? "done" : "not yet"}`}
          style={[styles.row, index > 0 ? styles.rule : null]}
        >
          <View style={[styles.mark, step.done ? styles.done : null]}>
            {step.done ? <Glyph name="check" size={14} color={colors.onSolid} /> : null}
          </View>
          <Text
            variant={step.done ? "bodyStrong" : "body"}
            tone={step.done ? "ink" : "ink2"}
            style={styles.label}
          >
            {step.label}
          </Text>
        </View>
      ))}
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 50,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 11,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  mark: {
    alignItems: "center",
    borderColor: t.colors.inputEdge,
    borderRadius: 12,
    borderWidth: 1.5,
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  done: { backgroundColor: t.colors.tickDone, borderColor: t.colors.tickDone },
  label: { flex: 1 },
}));
