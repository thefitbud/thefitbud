import { Switch, View } from "react-native";
import { formatCivilDate } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Text } from "../../components/Text";
import { switchColors } from "../../components/switchColors";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { NOTE_MAX_LENGTH } from "../sheets/exceptionSheetContent";
import type { ReviewTextRow } from "../checkinReviewRows";

/** Reply to a check-in: the client's words, the message, and whether to mark it reviewed. */
export function ReplySheet({
  visible,
  first,
  localDate,
  texts,
  value,
  onChange,
  alsoMarkReviewed,
  /** Hidden once the review is saved. */
  canMarkReviewed,
  onToggleMark,
  sending,
  offline,
  error,
  onSend,
  onDismiss,
}: {
  visible: boolean;
  first: string;
  localDate: string | null;
  texts: readonly ReviewTextRow[];
  value: string;
  onChange: (value: string) => void;
  alsoMarkReviewed: boolean;
  canMarkReviewed: boolean;
  onToggleMark: (value: boolean) => void;
  sending: boolean;
  offline: boolean;
  error: string | null;
  onSend: () => void;
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  function dismiss() {
    if (!sending) onDismiss();
  }
  return (
    <BottomSheet
      visible={visible}
      title={`Reply to ${first}`}
      onDismiss={dismiss}
      footer={
        <>
          {error ? <ErrorBanner message={error} /> : null}
          <Button
            testID="checkin-reply-send"
            label="Send"
            loading={sending}
            disabled={offline || !value.trim()}
            onPress={onSend}
          />
          <Button label="Cancel" variant="text" onPress={dismiss} />
        </>
      }
    >
      {texts.length > 0 ? (
        <View style={styles.quoteBox}>
          {localDate ? <Text variant="caption">{formatCivilDate(localDate)}</Text> : null}
          {texts.map((item) => (
            <Text key={item.fieldId} variant="body">{`“${item.text}”`}</Text>
          ))}
        </View>
      ) : null}
      <Field
        testID="checkin-reply-input"
        accessibilityLabel={`Add a note for ${first}`}
        placeholder={`Write to ${first}…`}
        value={value}
        onChangeText={onChange}
        maxLength={NOTE_MAX_LENGTH}
        multiline
        autoFocus
        hint={`${first} sees your reply on their Today and in the check-in. Private notes go on their client page.`}
      />
      {canMarkReviewed ? (
        <View style={styles.switchRow}>
          <Text variant="bodyStrong" style={styles.switchLabel}>
            Also mark reviewed
          </Text>
          <Switch
            accessibilityLabel="Also mark reviewed"
            value={alsoMarkReviewed}
            onValueChange={onToggleMark}
            {...switchColors(colors, alsoMarkReviewed)}
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  quoteBox: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    gap: 4,
    padding: 12,
  },
  switchRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 44,
  },
  switchLabel: { flex: 1 },
}));
