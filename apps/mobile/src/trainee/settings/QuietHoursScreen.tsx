import { ThemeScope, createThemedStyles } from "../../providers/ThemeProvider";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import { fontFamilySemiBold } from "@fitbud/ui-mobile";
import { Text } from "../../components/Text";
import { ListSkeleton } from "../../components/ListSkeleton";
import { ErrorBanner } from "../../components/ErrorBanner";
import { QuietHoursPreviewBar } from "../../components/QuietHoursPreviewBar";
import { useAuth } from "../../auth/AuthProvider";
import { clockLabel, shiftQuarterHour, validateQuietHours } from "./clock";
import { M2Button, M2Page, M2Radio, M2Stepper } from "./m2";

type Props = {
  onBack: () => void;
};

const PRESETS: Array<{ id: string; label: string; hint: string; start: string; end: string }> = [
  { id: "night", label: "Night", hint: "10:00 pm – 7:00 am", start: "22:00", end: "07:00" },
  { id: "late", label: "Late night", hint: "11:00 pm – 6:00 am", start: "23:00", end: "06:00" },
];

function QuietHoursScreenBody({ onBack }: Props) {
  const styles = useStyles();
  const { api } = useAuth();
  const [start, setStart] = useState("22:00");
  const [end, setEnd] = useState("07:00");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    try {
      const prefs = await api.getNotificationPreferences();
      setStart(prefs.quietHoursStart ?? "22:00");
      setEnd(prefs.quietHoursEnd ?? "07:00");
      const match = PRESETS.some(
        (preset) =>
          preset.start === (prefs.quietHoursStart ?? "22:00") &&
          preset.end === (prefs.quietHoursEnd ?? "07:00"),
      );
      setCustom(!match);
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Could not load quiet hours." }),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const validation = validateQuietHours(start, end);

  async function save() {
    if (validation) {
      setError(validation);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.updateNotificationPreferences({
        quietHoursStart: start,
        quietHoursEnd: end,
      });
      setToast("Saved");
    } catch (err) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOffline(true);
        setToast("Saved on this phone. We'll sync it when you're back online.");
      } else {
        setError(
          userFacingMessage(err, { fallback: "Could not save times." }),
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <M2Page
      title="Quiet hours"
      subtitle="No notifications during these hours."
      onBack={onBack}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load();
      }}
      footer={
        <M2Button
          label={saving ? "Saving…" : "Save"}
          disabled={saving || loading}
          onPress={() => {
            void save();
          }}
        />
      }
    >
      {error ? <ErrorBanner message={error} /> : null}
      {offline ? (
        <Text style={styles.muted}>You're offline. Pull to try again.</Text>
      ) : null}
      {loading ? (
        <ListSkeleton label="Loading quiet hours" rows={3} />
      ) : (
        <>
          <QuietHoursPreviewBar quietStart={start} quietEnd={end} />
          <View style={styles.presets}>
            {PRESETS.map((preset) => {
              const on = !custom && start === preset.start && end === preset.end;
              return (
                <M2Radio
                  key={preset.id}
                  label={preset.label}
                  hint={preset.hint}
                  selected={on}
                  onPress={() => {
                    setCustom(false);
                    setStart(preset.start);
                    setEnd(preset.end);
                    setError(null);
                  }}
                />
              );
            })}
            <M2Radio
              label="Custom"
              hint="Pick your own start and end"
              selected={custom}
              onPress={() => setCustom(true)}
            />
          </View>
          <View style={styles.pickers}>
            <TimeStepper
              label="From"
              value={start}
              onChange={(next) => {
                setCustom(true);
                setStart(next);
              }}
            />
            <TimeStepper
              label="To"
              value={end}
              onChange={(next) => {
                setCustom(true);
                setEnd(next);
              }}
            />
          </View>
          {validation ? <Text style={styles.warn}>{validation}</Text> : null}
          <Text style={styles.rule}>
            FitBud never sends reminders between {clockLabel(start)} and {clockLabel(end)}.
          </Text>
          {toast ? (
            <Text accessibilityLiveRegion="polite" style={styles.toast}>
              {toast}
            </Text>
          ) : null}
        </>
      )}
    </M2Page>
  );
}

function TimeStepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.step}>
      <Text style={styles.stepLabel}>{label}</Text>
      <M2Stepper
        value={clockLabel(value)}
        lessLabel={`Earlier ${label}`}
        moreLabel={`Later ${label}`}
        onDecrement={() => onChange(shiftQuarterHour(value, -15))}
        onIncrement={() => onChange(shiftQuarterHour(value, 15))}
      />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  muted: { color: t.colors.ink3, fontSize: 13 },
  presets: { gap: 8 },
  pickers: { gap: 12 },
  step: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    gap: 8,
    padding: t.layout.tileInset,
  },
  stepLabel: {
    color: t.colors.ink3,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
  },
  warn: { color: t.colors.warnInk, fontSize: 13, lineHeight: 18 },
  rule: { color: t.colors.ink2, fontSize: 13, lineHeight: 18 },
  toast: { color: t.colors.brand, fontFamily: fontFamilySemiBold, fontSize: 13 },
}));

/** QuietHoursScreen in the system theme (Z12-49): its own styles read the scope. */
export function QuietHoursScreen(props: Parameters<typeof QuietHoursScreenBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <QuietHoursScreenBody {...props} />
    </ThemeScope>
  );
}
