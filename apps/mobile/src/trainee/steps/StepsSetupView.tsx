import { ThemeScope, createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { Card } from "../../components/Card";
import { HeaderBack } from "../../components/HeaderBack";
import { Mast } from "../../components/Mast";
import { StateHero } from "../../components/StateHero";
import { SafeArea } from "../../components/SafeArea";
import { CircleCheck, CircleDashed } from "lucide-react-native";
import { Button } from "../../components/Button";
import { Text } from "../../components/Text";
import type { StepsSetupPlatform, StepsSetupState } from "./useStepsSetup";

type Props = {
  platform: StepsSetupPlatform;
  state: StepsSetupState;
  coachName: string;
  busy?: boolean;
  notice?: string | null;
  /** Name of the screen Back returns to; the frames say "More". */
  backLabel?: string;
  onBack: () => void;
  onInstall: () => void;
  onConnect: () => void;
};

/** Frames 93 (Apple Health) and 95 (install Health Connect). */
function StepsSetupViewBody({
  platform,
  state,
  coachName,
  busy = false,
  notice = null,
  backLabel = "More",
  onBack,
  onInstall,
  onConnect,
}: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const store = platform === "ios" ? "Apple Health" : "Health Connect";
  // The frames name the coach by first name.
  const coachFirst = coachName.trim().split(/\s+/)[0] || "your coach";
  const share = `shares the daily total with ${coachFirst}`;

  let title = "See your steps on Today";
  let body = `FitBud reads your daily step count from ${store} and ${share}.`;
  let footer: { label: string; onPress: () => void; loading?: boolean } | null = null;
  let footnote: string | null = null;

  if (state.kind === "install") {
    title = state.reason === "needs_update" ? "Update Health Connect" : "Install Health Connect";
    body =
      state.reason === "needs_update"
        ? `FitBud reads steps from Health Connect on Android. Update it from Play Store, then come back to connect. FitBud ${share}.`
        : `FitBud reads steps from Health Connect on Android. Install it from Play Store, then come back to connect. FitBud ${share}.`;
    footer = {
      label: state.reason === "needs_update" ? "Update Health Connect from Play Store" : "Install Health Connect from Play Store",
      onPress: onInstall,
    };
  } else if (state.kind === "unavailable") {
    title = "Steps aren't available here";
    body = "This phone has no health app FitBud can read steps from.";
  } else if (state.kind === "connect") {
    footer = {
      label: platform === "ios" ? "Connect" : "Open Health Connect",
      onPress: onConnect,
      loading: busy,
    };
    footnote = "We only ask to read steps.";
  } else if (state.kind === "no_steps") {
    title = "No steps yet";
    body =
      "Apple Health hasn't shared any steps with FitBud. In the Health app, tap your picture, then Apps, FitBud, and turn on Steps.";
    footer = { label: "Check again", onPress: onConnect, loading: busy };
  }

  const checking = state.kind === "checking";
  const showStatusCard =
    state.kind === "connect" || state.kind === "no_steps" || state.kind === "connected";
  const connected = state.kind === "connected";
  const statusText = connected
    ? "Connected"
    : state.kind === "no_steps"
      ? "No steps yet"
      : "Not connected";

  return (
    <SafeArea style={styles.page}>
      <Mast
        title="Steps"
        leading={
          <HeaderBack
            label={backLabel}
            accessibilityLabel={`Back to ${backLabel}`}
            onPress={onBack}
          />
        }
      />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {checking ? (
          <View style={styles.checking} accessibilityLabel="Checking steps setup" accessibilityRole="progressbar">
            <ActivityIndicator color={theme.colors.brand} />
          </View>
        ) : (
          <StateHero
            icon="run"
            tone={connected ? "good" : "brand"}
            title={title}
            body={body}
          />
        )}

        {showStatusCard ? (
          <Card style={styles.card}>
            <View style={styles.cardText}>
              <Text variant="bodyStrong">{store}</Text>
              <Text variant="caption">Daily step count only</Text>
            </View>
            <View
              style={[styles.pill, connected ? styles.pillOn : null]}
              accessibilityLabel={statusText}
            >
              {connected ? (
                <CircleCheck color={theme.colors.done} size={15} strokeWidth={2} />
              ) : (
                <CircleDashed color={theme.colors.ink2} size={15} strokeWidth={2} />
              )}
              <Text style={[styles.pillText, connected ? styles.pillTextOn : null]}>{statusText}</Text>
            </View>
          </Card>
        ) : null}

        {state.kind === "connect" && state.denied ? (
          <Text style={styles.notice} accessibilityRole="alert">
            Steps access is off. Allow it in Health Connect to see steps on Today.
          </Text>
        ) : null}
        {notice ? (
          <Text style={styles.notice} accessibilityRole="alert">
            {notice}
          </Text>
        ) : null}
      </ScrollView>

      {footer ? (
        <View style={styles.footer}>
          <Button label={footer.label} onPress={footer.onPress} loading={footer.loading} />
          {footnote ? <Text style={styles.footnote}>{footnote}</Text> : null}
        </View>
      ) : null}
    </SafeArea>
  );
}

const useStyles = createThemedStyles((t) => ({
  page: { backgroundColor: t.colors.mast, flex: 1 },
  scroll: { backgroundColor: t.colors.bg, flex: 1 },
  content: { paddingBottom: 26, paddingHorizontal: t.layout.gutter, paddingTop: 40 },
  card: { alignItems: "center", flexDirection: "row", gap: 12, marginTop: 28 },
  cardText: { flex: 1, gap: 2 },
  pill: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: t.radii.tag,
    flexDirection: "row",
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 10,
  },
  pillOn: { backgroundColor: t.colors.doneTint },
  pillText: { color: t.colors.ink2, fontSize: 12, fontWeight: "600" },
  pillTextOn: { color: t.colors.done },
  checking: { alignItems: "center", marginTop: 40 },
  notice: { color: t.colors.ink2, fontSize: 13, lineHeight: 18, marginTop: 16, textAlign: "center" },
  footer: {
    backgroundColor: t.colors.mast,
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    paddingBottom: 16,
    paddingHorizontal: t.layout.gutter,
    paddingTop: 10,
  },
  footnote: { color: t.colors.ink3, fontSize: 12, lineHeight: 17, marginTop: 8, textAlign: "center" },
}));

/** StepsSetupView in the system theme (Z12-49): its own styles read the scope. */
export function StepsSetupView(props: Parameters<typeof StepsSetupViewBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <StepsSetupViewBody {...props} />
    </ThemeScope>
  );
}
