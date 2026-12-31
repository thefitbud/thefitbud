import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { LinkButton } from "../../components/LinkButton";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";

/** A value to paste somewhere else, shown whole, with Copy beside its label. */
export function CopyLine({
  label,
  value,
  onCopied,
  testID,
}: {
  label: string;
  value: string;
  onCopied?: () => void;
  testID?: string;
}) {
  const styles = useStyles();
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    if (timer.current) clearTimeout(timer.current);
    try {
      const { setStringAsync } = await import("expo-clipboard");
      if (!(await setStringAsync(value))) throw new Error("clipboard refused");
      setResult("copied");
      onCopied?.();
      timer.current = setTimeout(() => setResult(null), 2500);
    } catch (err) {
      reportError("ai-connections.copy", err);
      setResult("failed");
    }
  }

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text variant="caption" style={styles.label}>
          {label}
        </Text>
        <LinkButton
          label={result === "copied" ? "Copied" : "Copy"}
          accessibilityLabel={result === "copied" ? `${label} copied` : `Copy ${label.toLowerCase()}`}
          onPress={() => void copy()}
          style={styles.copy}
        />
      </View>
      <Text variant="body" selectable style={styles.value} testID={testID}>
        {value}
      </Text>
      {result === "failed" ? (
        <Text variant="subhead" tone="crit" accessibilityRole="alert">
          Couldn’t copy. Select the text and copy it yourself.
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  box: {
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    gap: 2,
    paddingBottom: 12,
    paddingLeft: 14,
    paddingRight: 6,
  },
  head: { alignItems: "center", flexDirection: "row" },
  label: { flex: 1 },
  copy: { alignItems: "center", minHeight: 44, minWidth: 64 },
  value: { fontWeight: "500", paddingRight: 8 },
}));
