/**
 * Shared chrome for the trainer's three log pages: header, 7-day strip, ended
 * state, not-saved box, save button, and the save/retry rules.
 */
import { useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { formatCivilDate } from "@fitbud/core";
import { Button } from "../../../components/Button";
import { ErrorBanner } from "../../../components/ErrorBanner";
import { Glyph } from "../../../components/Glyph";
import { HeaderBack } from "../../../components/HeaderBack";
import { Mast } from "../../../components/Mast";
import { StateHero } from "../../../components/StateHero";
import { Text } from "../../../components/Text";
import { createIdempotencyKey } from "../../../lib/idempotency";
import { dayOfMonth, weekdayShort } from "../../../lib/dates";
import { reportError } from "../../../lib/reportError";
import { ThemeScope, createThemedStyles, useTheme } from "../../../providers/ThemeProvider";
import { ReviewIdentity } from "../../review/ReviewHeader";
import { isNetworkError } from "../model";

export const NETWORK_COPY =
  "Not saved. We couldn’t reach FitBud, so nothing was saved. Your entries are still here. Check your connection and try again.";

export type SaveState =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "failed"; message: string; stale: boolean };

/**
 * Save with one idempotency key per logical entry: kept after a network
 * failure or 5xx (the write may have landed, a retry replays it), replaced
 * after a 4xx (a definite refusal) and by `newEntry()`.
 */
export function useLogSave(scope: string) {
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const key = useRef(createIdempotencyKey());
  function newEntry() {
    key.current = createIdempotencyKey();
    setSave({ state: "idle" });
  }
  async function run(send: (idempotencyKey: string) => Promise<string>, onSaved: (m: string) => void) {
    setSave({ state: "saving" });
    try {
      onSaved(await send(key.current));
    } catch (err) {
      if (isNetworkError(err)) {
        setSave({ state: "failed", message: NETWORK_COPY, stale: false });
        return;
      }
      reportError(scope, err);
      if (err instanceof ApiClientError) {
        if (err.status >= 400 && err.status < 500) key.current = createIdempotencyKey();
        setSave({
          state: "failed",
          message: `Not saved. ${userFacingMessage(err)} Your entries are still here.`,
          stale: err.code === "VERSION_CONFLICT",
        });
      } else {
        setSave({
          state: "failed",
          message: "Not saved. Something went wrong. Your entries are still here. Try again.",
          stale: false,
        });
      }
    }
  }
  /** Same key as `run` — for coach Something-different saves that rethrow to the sheet. */
  function idempotencyKey() {
    return key.current;
  }
  /** Rotate after a definite 4xx refusal (same rule as `run`). */
  function rotateKeyAfterClientError() {
    key.current = createIdempotencyKey();
  }
  return { save, setSave, newEntry, run, idempotencyKey, rotateKeyAfterClientError };
}

/** Every log page follows the system light or dark setting, sheets and footer included. */
export function LogScope({ children }: { children: ReactNode }) {
  return <ThemeScope scheme="system">{children}</ThemeScope>;
}

/** Back, the page title and whose log this is. */
export function LogHeader({
  title,
  name,
  ended = false,
  onBack,
}: {
  title: string;
  name: string;
  ended?: boolean;
  onBack: () => void;
}) {
  const styles = useStyles();
  const first = name.split(" ")[0] || name;
  return (
    <Mast
      plain
      title={title}
      leading={<HeaderBack onPage onPress={onBack} label={first} />}
      style={styles.mast}
    >
      <View style={styles.identity}>
        <ReviewIdentity
          name={name}
          subtitle={ended ? "Coaching ended" : `Logging for ${first}`}
          muted={ended}
        />
      </View>
    </Mast>
  );
}

export function EndedView({
  header,
  first,
  noun,
  onBack,
}: {
  header: ReactNode;
  first: string;
  noun: string;
  onBack: () => void;
}) {
  const styles = useStyles();
  return (
    <>
      {header}
      <StateHero
        icon="lock"
        title={`Coaching with ${first} has ended`}
        body={`Ended clients are read-only, so you can’t log ${noun} for them. Reactivate coaching from their client page to log again.`}
        style={styles.ended}
      >
        <Button label={`Open ${first}’s page`} variant="tint" onPress={onBack} style={styles.endedAction} />
      </StateHero>
    </>
  );
}

/** The seven days a log can be dated: the chosen one filled, today in full ink. */
export function DateStrip({
  strip,
  date,
  zone,
  noun,
  onPick,
}: {
  strip: string[];
  date: string;
  zone: string;
  noun: string;
  onPick: (d: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const earliest = strip[0]!;
  const today = strip[strip.length - 1];
  return (
    <>
      <Text variant="caption" style={styles.stripLabel}>Date · up to 7 days back</Text>
      <View style={styles.strip}>
        {strip.map((d) => {
          const on = d === date;
          const tone = on ? "onSolid" : "ink";
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={formatCivilDate(d)}
              accessibilityState={{ selected: on }}
              onPress={() => onPick(d)}
              style={[styles.day, on ? styles.dayOn : null]}
            >
              <Text
                variant="caption"
                tone={on ? "onSolid" : d === today ? "ink" : "ink3"}
                style={[styles.center, d === today ? styles.today : null]}
              >
                {weekdayShort(zone, d)}
              </Text>
              <Text variant="bodyStrong" tone={tone} style={styles.center}>
                {dayOfMonth(zone, d)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {date === earliest ? (
        <View style={styles.note}>
          <Glyph name="calendar" size={18} color={colors.ink2} />
          <Text variant="subhead" style={styles.noteText}>
            You can log up to 7 days back, so {formatCivilDate(earliest)} is the earliest. Older{" "}
            {noun} can’t be added.
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** One choice of a few, as a pill: the chosen one is filled. */
export function Pill({
  label,
  selected = false,
  disabled = false,
  dimmed = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  dimmed?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.pill, selected ? styles.pillOn : null, dimmed ? styles.dim : null]}
    >
      <Text variant="subhead" tone={selected ? "onSolid" : "brandInk"} style={styles.pillText}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return <ErrorBanner message={message} />;
}

export function SaveButton({
  save,
  canSave,
  idleLabel,
  onPress,
}: {
  save: SaveState;
  canSave: boolean;
  idleLabel: string;
  onPress: () => void;
}) {
  const label =
    save.state === "saving" ? "Saving…" : save.state === "failed" && !save.stale ? "Try again" : idleLabel;
  return (
    <Button
      label={label}
      disabled={!canSave}
      accessibilityState={{ disabled: !canSave, busy: save.state === "saving" }}
      onPress={onPress}
    />
  );
}

export function ReloadButton({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  return <Button label="Reload entry" variant="outline" onPress={onPress} style={styles.reload} />;
}

/** A card with a title, a line and, for a failed load, the retry. */
export function MessageCard({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <Text variant="headline">{title}</Text>
      {body ? <Text variant="subhead">{body}</Text> : null}
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  mast: { paddingBottom: 14 },
  identity: { marginTop: 10 },
  ended: { paddingHorizontal: 8, paddingTop: 40 },
  endedAction: { marginTop: 18 },
  stripLabel: { marginBottom: 7, marginHorizontal: 2 },
  strip: { flexDirection: "row", gap: 3 },
  day: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.tile,
    borderWidth: 1,
    flex: 1,
    gap: 2,
    justifyContent: "center",
    minHeight: 56,
    paddingVertical: 8,
  },
  dayOn: { backgroundColor: t.colors.solid, borderColor: t.colors.solid },
  center: { textAlign: "center" },
  today: { fontWeight: "700" },
  note: {
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.button,
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  noteText: { flex: 1 },
  pill: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.button,
    justifyContent: "center",
    minHeight: t.touchTarget,
    minWidth: t.touchTarget,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pillOn: { backgroundColor: t.colors.solid },
  pillText: { fontWeight: "600" },
  dim: { opacity: 0.45 },
  reload: { marginTop: 10 },
  card: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    gap: 8,
    padding: t.spacing.lg,
  },
}));
