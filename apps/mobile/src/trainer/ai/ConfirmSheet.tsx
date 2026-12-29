import { useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";

/** One question, the action it is about, and Cancel. A failed action keeps the sheet open. */
export function ConfirmSheet({
  visible,
  title,
  body,
  action,
  variant = "danger",
  onDismiss,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  body: string;
  action: string;
  variant?: "danger" | "primary";
  onDismiss: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      reportError("ai-connections.confirm", err);
      setError(userFacingMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function dismiss() {
    if (busy) return;
    setError(null);
    onDismiss();
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onDismiss={dismiss}
      footer={
        <>
          <Button label={action} variant={variant} loading={busy} onPress={() => void go()} />
          <Button label="Cancel" variant="text" disabled={busy} onPress={dismiss} />
        </>
      }
    >
      <Text variant="body" tone="ink2">
        {body}
      </Text>
      {error ? <ErrorBanner message={error} /> : null}
    </BottomSheet>
  );
}
