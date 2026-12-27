import { useState, type ReactNode } from "react";
import { Modal, View } from "react-native";
import { Button } from "../../components/Button";
import { Text } from "../../components/Text";
import { useHardwareBack } from "../../lib/useHardwareBack";
import { ThemeScope, createThemedStyles } from "../../providers/ThemeProvider";

const LOG_QUESTION = {
  title: "Discard this log?",
  body: "What you entered won’t be saved.",
  keepLabel: "Keep editing",
};

/**
 * Z14-18: the one back for a client log screen. The on-screen Back and the
 * hardware back both call `requestBack`: with nothing typed it goes back; with
 * unsaved input it asks "Discard this log?" first (Discard / Keep editing).
 * `stepBack` lets a screen with an inner view (the meal log's "something
 * different") step out of that view first; return true when it did.
 * `active` is false while another screen lies on top and answers back itself.
 */
export function useDiscardGuard(
  dirty: boolean,
  onBack: () => void,
  stepBack?: () => boolean,
  question: Pick<DiscardDialogProps, "title" | "body" | "keepLabel" | "discardLabel"> = LOG_QUESTION,
  active = true,
): { requestBack: () => void; dialog: ReactNode } {
  const [asking, setAsking] = useState(false);
  const requestBack = () => {
    if (stepBack?.()) return;
    if (dirty) setAsking(true);
    else onBack();
  };
  useHardwareBack(() => {
    if (asking) {
      setAsking(false); // The question is a sheet: back closes only it.
      return true;
    }
    requestBack();
    return true;
  }, active);
  const dialog = (
    <DiscardDialog
      {...question}
      visible={asking}
      onKeep={() => setAsking(false)}
      onDiscard={() => {
        setAsking(false);
        onBack();
      }}
    />
  );
  return { requestBack, dialog };
}

/** The shared Discard / Keep question (a sheet: back closes only it). */
export function DiscardDialog(props: DiscardDialogProps) {
  return (
    <ThemeScope scheme="system" drivesSystemBars={false}>
      <DiscardDialogBody {...props} />
    </ThemeScope>
  );
}

type DiscardDialogProps = {
  title: string;
  body: string;
  keepLabel: string;
  discardLabel?: string;
  visible: boolean;
  onKeep: () => void;
  onDiscard: () => void;
};

function DiscardDialogBody({
  title,
  body,
  keepLabel,
  discardLabel = "Discard",
  visible,
  onKeep,
  onDiscard,
}: DiscardDialogProps) {
  const styles = useStyles();
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onKeep}
    >
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={styles.card}>
          <Text variant="title" accessibilityRole="header">
            {title}
          </Text>
          <Text variant="body" tone="ink2" style={styles.body}>
            {body}
          </Text>
          <Button label={keepLabel} onPress={onKeep} />
          <Button label={discardLabel} variant="dangerQuiet" onPress={onDiscard} />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((t) => ({
  scrim: {
    alignItems: "center",
    backgroundColor: t.colors.scrim,
    flex: 1,
    justifyContent: "center",
    padding: 22,
  },
  card: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.sheet,
    borderWidth: t.scheme === "dark" ? 1 : 0,
    gap: 9,
    maxWidth: 420,
    padding: 21,
    width: "100%",
  },
  body: { marginBottom: 9 },
}));
