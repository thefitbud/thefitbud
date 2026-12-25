import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  NudgeActivityRequest,
  NudgeActivityResponse,
  ResponsivenessResponse,
} from "@fitbud/contracts";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Chip } from "../../components/Chip";
import { Field } from "../../components/Field";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { Notice } from "../../components/Notice";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { firstNameOf } from "./exceptionSheetContent";
import { NudgePickContent, type NudgePickItem } from "./NudgePickSheet";
import { isNetworkFailure } from "./exceptionStateContent";
import {
  NUDGE_BODY_MAX,
  NUDGE_CHIPS,
  bodyLooksLikeLink,
  nudgeChipBody,
  nudgeLimitLine,
  nudgeOutcome,
  nudgePreState,
  nudgeTargetSubtitle,
  pushOffLine,
  quietHoursLine,
  remindersPausedLine,
  type NudgeChip,
  type NudgePreState,
  type NudgeTarget,
} from "./nudgeContent";

/** The two API calls the sheet makes (the real client satisfies this). */
export type NudgeApi = {
  nudgeActivity(
    relationshipId: string,
    body: NudgeActivityRequest,
  ): Promise<NudgeActivityResponse>;
  getResponsiveness(
    relationshipId: string,
    days?: number,
  ): Promise<ResponsivenessResponse>;
};

type Props = {
  visible: boolean;
  /** The item to nudge about. Null with `pickItems`: pick one first (TM-03j), in this same sheet. */
  target: NudgeTarget | null;
  pickItems?: NudgePickItem[];
  traineeDisplayName: string;
  /** IANA zone of the client, for the quiet-hours check. */
  clientTimeZone: string | null;
  trainerDisplayName: string | null | undefined;
  api: NudgeApi;
  onDismiss: () => void;
  /** The nudge was sent (or held, or went to the inbox); `toast` is the TM-04m line. */
  onSent: (toast: string) => void;
  /**
   * The server no longer has this item (D-DPF-4). The owner refetches the open
   * items and replaces the target, or closes the sheet when none is left. The
   * sheet disables Send while this runs.
   */
  onStale?: () => Promise<void>;
};

/** Codes whose server message is curated static text the sheet may show as it is. */
const CURATED_NUDGE_CODES = new Set([
  "RELATIONSHIP_ENDED",
  "ACTIVITY_RESOLVED",
  "NUDGE_RATE_LIMITED",
]);
/** The item is gone on the server (the API maps both to one static line). */
const STALE_NUDGE_CODES = new Set(["ACTIVITY_NOT_FOUND", "RELATIONSHIP_NOT_FOUND"]);
const NUDGE_FAILED_COPY = "Couldn't send that reminder. Try again.";

/**
 * TM-04b / TM-04c / TM-04n / TM-04o (Z12-50, D-W12-9, D-W12-10): the nudge is
 * a FitBud push with the fixed title "{Coach} sent you a reminder" and an editable
 * body. It never opens WhatsApp. The sheet follows the system theme itself, so
 * it reads right over a screen that has not migrated yet.
 */
export function NudgeSheet({
  visible,
  target: givenTarget,
  pickItems,
  traineeDisplayName,
  clientTimeZone,
  trainerDisplayName,
  api,
  onDismiss,
  onSent,
  onStale,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const first = firstNameOf(traineeDisplayName) || "your client";
  const coachFirst = firstNameOf(trainerDisplayName);
  const title = coachFirst
    ? `${coachFirst} sent you a reminder`
    : "Your coach sent you a reminder";

  const [picked, setPicked] = useState<NudgeTarget | null>(null);
  const target = givenTarget ?? picked;
  useEffect(() => {
    if (visible) setPicked(null);
  }, [visible]);

  const [chip, setChip] = useState<NudgeChip | null>("gentle");
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState(false);
  const [pre, setPre] = useState<NudgePreState>({ kind: "ready" });
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [limit, setLimit] = useState<string | null>(null);
  // TM-04n: the body of the nudge already sent today, shown instead of the draft.
  const [storedBody, setStoredBody] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);

  const targetKey = target
    ? [target.relationshipId, target.activityType, target.activityId].join(":")
    : null;

  useEffect(() => {
    if (!visible || !target) return;
    setChip("gentle");
    setBody(nudgeChipBody("gentle", target));
    setEditing(false);
    setPre({ kind: "ready" });
    setSending(false);
    setRefreshing(false);
    sendingRef.current = false;
    setLimit(null);
    setStoredBody(null);
    setError(null);
    let cancelled = false;
    void api
      .getResponsiveness(target.relationshipId, 14)
      .then((info) => {
        if (!cancelled) setPre(nudgePreState(info, clientTimeZone));
      })
      .catch((err: unknown) => {
        // Not blocking: the server still decides delivery and tells us after.
        reportError("trainer.nudge.responsiveness", err);
      });
    return () => {
      cancelled = true;
    };
    // The target's identity, not its object, restarts the sheet.
  }, [visible, targetKey]);

  if (!target) {
    if (!pickItems || pickItems.length === 0) return null;
    return (
      <BottomSheet
        visible={visible}
        title={`Remind ${first} about…`}
        subtitle="Pick one open item. The push opens it."
        onDismiss={onDismiss}
      >
        <NudgePickContent
          items={pickItems}
          onNext={setPicked}
        />
      </BottomSheet>
    );
  }

  const trimmed = body.trim();
  const tooLong = trimmed.length > NUDGE_BODY_MAX;
  const hasLink = bodyLooksLikeLink(trimmed);
  const invalid = trimmed.length === 0 || tooLong || hasLink;
  const blocked = limit != null || refreshing;

  function pickChip(next: NudgeChip) {
    if (!target) return;
    setChip(next);
    setBody(nudgeChipBody(next, target));
    setEditing(false);
    setError(null);
  }

  async function send() {
    if (!target || sendingRef.current || invalid || blocked) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const result = await api.nudgeActivity(target.relationshipId, {
        activityType: target.activityType,
        activityId: target.activityId,
        body: trimmed,
      });
      const outcome = nudgeOutcome(result, first);
      if (outcome.kind === "limit") {
        setLimit(outcome.line);
        const stored = result.notification?.body;
        if (stored) setStoredBody(stored);
      } else {
        onSent(outcome.toast);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "NUDGE_LIMIT") {
          setLimit(nudgeLimitLine(first, null));
        } else if (STALE_NUDGE_CODES.has(err.code) && onStale) {
          setRefreshing(true);
          try {
            await onStale();
          } catch (refreshErr) {
            reportError("trainer.nudge.refresh", refreshErr);
            setError(NUDGE_FAILED_COPY);
          } finally {
            setRefreshing(false);
          }
        } else if (CURATED_NUDGE_CODES.has(err.code)) {
          // The API's own curated message (static text).
          setError(userFacingMessage(err));
        } else {
          reportError("trainer.nudge.send", err);
          setError(
            STALE_NUDGE_CODES.has(err.code)
              ? "That item is no longer open. Pick another or close this."
              : NUDGE_FAILED_COPY,
          );
        }
      } else if (isNetworkFailure(err)) {
        setError("No connection. Try again when you're back online.");
      } else {
        reportError("trainer.nudge.send", err);
        setError(NUDGE_FAILED_COPY);
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const notice: {
    icon: GlyphName;
    text: string;
    tone: "attention" | "neutral";
  } | null = limit
    ? { icon: "clock", text: limit, tone: "neutral" }
    : pre.kind === "quiet_hours"
      ? { icon: "moon", text: quietHoursLine(first, pre), tone: "attention" }
      : pre.kind === "push_off"
        ? { icon: "bell", text: pushOffLine(first), tone: "attention" }
        : pre.kind === "reminders_paused"
          ? { icon: "pause", text: remindersPausedLine(first), tone: "attention" }
          : null;

  return (
    <BottomSheet
      visible={visible}
      title={`Remind ${first}`}
      subtitle={nudgeTargetSubtitle(target)}
      onDismiss={onDismiss}
    >
      <View style={styles.chips}>
        {NUDGE_CHIPS.map((item) => (
          <Chip
            key={item.id}
            label={item.label}
            selected={chip === item.id}
            disabled={blocked}
            onPress={() => pickChip(item.id)}
            testID={`nudge-chip-${item.id}`}
          />
        ))}
      </View>

      {editing ? null : (
        <Text style={styles.label}>Preview · tap to edit</Text>
      )}
      {editing ? (
        <View>
          <Field
            label="Message"
            value={body}
            multiline
            autoFocus
            maxLength={NUDGE_BODY_MAX + 40}
            editable={!blocked}
            onChangeText={(value) => {
              setBody(value);
              setChip(null);
              setError(null);
            }}
            hint={
              hasLink
                ? "Reminders can't include links."
                : `${trimmed.length} of ${NUDGE_BODY_MAX}`
            }
            testID="nudge-body-input"
          />
          <Button
            label="Done"
            variant="text"
            size="sm"
            onPress={() => setEditing(false)}
          />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${storedBody ?? body}. Tap to edit the message`}
          disabled={blocked}
          onPress={() => setEditing(true)}
          style={styles.preview}
          testID="nudge-preview"
        >
          <View style={styles.appIcon}>
            <Glyph name="bell" size={18} color={colors.onSolid} />
          </View>
          <View style={styles.previewText}>
            <View style={styles.previewHead}>
              <Text variant="bodyStrong" style={styles.previewTitle}>
                {title}
              </Text>
              <Text variant="caption">now</Text>
            </View>
            <Text variant="body">
              {storedBody ?? (trimmed || "Write a message")}
            </Text>
          </View>
        </Pressable>
      )}

      {notice ? (
        <Notice
          icon={notice.icon}
          text={notice.text}
          tone={notice.tone}
          testID="nudge-notice"
        />
      ) : null}

      {error ? (
        <Text variant="subhead" tone="crit" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Button
        label="Send reminder"
        icon={<Glyph name="bell" size={18} color={colors.onSolid} />}
        disabled={invalid || blocked}
        loading={sending}
        onPress={() => {
          void send();
        }}
        testID="nudge-send"
      />
      <Text variant="caption" style={styles.footnote}>
        {`Sends ${first} a push notification. It opens this item in FitBud.`}
      </Text>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  label: {
    color: t.colors.ink2,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    marginBottom: -5,
    marginTop: 2,
  },
  preview: {
    alignItems: "flex-start",
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.card,
    flexDirection: "row",
    gap: 11,
    padding: 14,
  },
  appIcon: {
    alignItems: "center",
    backgroundColor: t.colors.solid,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  previewText: { flex: 1, gap: 2 },
  previewHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  previewTitle: { flexShrink: 1 },
  footnote: { textAlign: "center" },
}));
