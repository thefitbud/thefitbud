import { View } from "react-native";
import { WifiOff } from "lucide-react-native";
import { Button } from "../../components/Button";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import {
  createThemedStyles,
  useTheme,
} from "../../providers/ThemeProvider";

/** TM-01d: all clear. */
export const ATTENTION_EMPTY_TITLE = "All caught up";
export const ATTENTION_EMPTY_BODY =
  "Nobody needs you right now. We’ll notify you when a client misses something or asks.";
export const ATTENTION_ERROR_TITLE = "Couldn't load your clients";
export const ATTENTION_ERROR_BODY =
  "Check your connection and try again. Pull down to refresh.";

/** TM-01d: all clear. */
export function AttentionEmptyState() {
  const styles = useStyles();
  return (
    <StateHero
      icon="check"
      tone="good"
      title={ATTENTION_EMPTY_TITLE}
      body={ATTENTION_EMPTY_BODY}
      style={styles.state}
    />
  );
}

/** Frame 45: could not load, with Retry (spec Z10-2). */
export function AttentionErrorState({ onRetry }: { onRetry: () => void }) {
  const styles = useStyles();
  return (
    <View accessibilityRole="alert">
      <StateHero
        icon="cloudAlert"
        tone="danger"
        title={ATTENTION_ERROR_TITLE}
        body={ATTENTION_ERROR_BODY}
        style={styles.state}
      >
        <Button label="Try again" variant="tint" onPress={onRetry} style={styles.retry} />
      </StateHero>
    </View>
  );
}

/** Frame 44: cached list with the offline line, shown above the title. */
export function AttentionOfflineBanner({ updatedAt }: { updatedAt: string }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.offline} accessibilityRole="alert">
      <WifiOff color={theme.colors.ink2} size={18} strokeWidth={1.75} />
      <Text style={styles.offlineText}>
        {`You're offline. Showing the last update from ${updatedAt}. Actions come back when you're online.`}
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  state: { paddingHorizontal: 8, paddingTop: 56 },
  retry: { alignSelf: "center", marginTop: 20, minWidth: 140 },
  offline: {
    alignItems: "center",
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.tile,
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    padding: 12,
  },
  offlineText: { color: t.colors.ink2, flex: 1, fontSize: 13, lineHeight: 18 },
}));
