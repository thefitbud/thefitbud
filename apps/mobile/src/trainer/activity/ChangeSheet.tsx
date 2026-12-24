import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import { formatCivilDate } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { CompareBand } from "../../components/CompareBand";
import { Field } from "../../components/Field";
import { Text } from "../../components/Text";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { NOTE_MAX_LENGTH } from "../sheets/exceptionSheetContent";
import type { EditorFocus } from "../plan/openPlan";
import type { ChangeShape } from "./changeModel";
import { firstName } from "./model";

/**
 * One change: planned beside logged, and optional feedback. Feedback is a
 * note the client sees, attached to the set, workout or meal it is about.
 * Reading or replying leaves the change in the list.
 */
export function ChangeSheet({
  change,
  relationshipId,
  clientName,
  onDismiss,
  onSent,
  onOpenSession,
  onAdjustPlan,
}: {
  change: ChangeShape | null;
  relationshipId: string;
  clientName: string;
  onDismiss: () => void;
  onSent: () => void;
  onOpenSession?: ((executionId: string) => void) | undefined;
  /** Opens the client's plan where this change belongs. */
  onAdjustPlan?: ((focus: EditorFocus) => void) | undefined;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  // The last change stays drawn while the sheet slides away.
  const [shown, setShown] = useState(change);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = firstName(clientName);
  // One key per message: a retry after a lost answer never posts it twice.
  const sendKey = useRef(createIdempotencyKey());

  function write(value: string) {
    sendKey.current = createIdempotencyKey();
    setText(value);
  }

  useEffect(() => {
    if (!change) return;
    setShown(change);
    sendKey.current = createIdempotencyKey();
    setText("");
    setError(null);
  }, [change]);

  async function send() {
    const body = text.trim();
    if (!shown || !body || sending) return;
    setSending(true);
    setError(null);
    try {
      await api.createTrainerNote(
        relationshipId,
        {
          body,
          visibility: "client",
          subjectType: shown.about.subjectType,
          subjectId: shown.about.subjectId,
        },
        sendKey.current,
      );
      onSent();
    } catch (err) {
      // What was typed stays, so a failed send loses nothing.
      reportError("activity.feedback", err);
      setError(userFacingMessage(err, { fallback: "Couldn't send the feedback. Try again." }));
    } finally {
      setSending(false);
    }
  }

  const executionId = shown?.executionId ?? null;
  return (
    <BottomSheet
      visible={change != null}
      title={shown?.title}
      onDismiss={() => {
        if (!sending) onDismiss();
      }}
      footer={
        <>
          {error ? (
            <Text variant="subhead" tone="crit" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Button
            label="Send feedback"
            disabled={!text.trim() && !sending}
            loading={sending}
            onPress={() => void send()}
          />
          <View style={styles.more}>
            {executionId && onOpenSession ? (
              <Button
                label="View workout"
                variant="tint"
                onPress={() => onOpenSession(executionId)}
                style={styles.action}
              />
            ) : null}
            {shown && onAdjustPlan ? (
              <Button
                label="Adjust plan"
                variant="tint"
                onPress={() =>
                  onAdjustPlan(
                    shown.workoutDayId
                      ? { sessionId: shown.workoutDayId }
                      : { side: "nutrition" },
                  )
                }
                style={styles.action}
              />
            ) : null}
          </View>
        </>
      }
    >
      {shown ? (
        <>
          <Card style={styles.card}>
            <Text variant="label" tone="brandInk">
              {clientName}
            </Text>
            <Text variant="caption">{formatCivilDate(shown.localDate)}</Text>
            {shown.compare ? (
              <CompareBand
                planned={shown.compare.planned}
                logged={shown.compare.logged}
                style={styles.band}
              />
            ) : null}
            {shown.quote ? (
              <Text variant="body" style={styles.quote}>{`“${shown.quote}”`}</Text>
            ) : null}
          </Card>
          <View style={styles.reply}>
            <Field
              label={`Feedback for ${first} (optional)`}
              accessibilityLabel={`Feedback for ${first}`}
              placeholder="Write a message…"
              multiline
              value={text}
              onChangeText={write}
              maxLength={NOTE_MAX_LENGTH}
              hint={`${first} gets it as a note from you.`}
            />
          </View>
        </>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  card: { gap: 3 },
  band: { marginTop: 10 },
  quote: { marginTop: 9 },
  reply: { marginTop: 15 },
  more: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
}));
