import { View } from "react-native";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { Notice } from "../../components/Notice";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

export type ReviewActionsState = "open" | "noted" | "resolved" | "ended";

type Props = {
  state: ReviewActionsState;
  /** The client's first name, for "Remind {first}". */
  firstName: string;
  /** Only some exception types can be reminded. */
  remindable: boolean;
  /** Offline or a call in flight. */
  disabled?: boolean;
  acting?: boolean;
  /** "Noted · still open" or the resolved line; shown for noted and resolved. */
  stateLine?: string | null;
  onRemind: () => void;
  onNoted: () => void;
  onResolve: () => void;
  /** How many of the client's open items resolve together; 0 hides the button. */
  severalCount?: number;
  onResolveSeveral?: () => void;
  /** Present only where an Undo exists. */
  onUndo?: (() => void) | undefined;
  onAddNote: () => void;
  onWhatsApp: () => void;
  /** testID prefix: "review-sheet" or "exception". */
  testIdPrefix: string;
};

export function remindLabel(firstName: string): string {
  return firstName ? `Remind ${firstName}` : "Remind client";
}

/**
 * One action set for the review sheet and the exception screen (D-W14-29).
 * Open: Remind, Noted keep open, Resolve… (primary). Noted: a state line with
 * Undo, Remind, Resolve… (primary). Both add Resolve several (n)… when more
 * than one item can go together. Resolved and ended: read only. Add note
 * and WhatsApp are two small text actions under the card while the item is
 * live. No caption, no ⋯ menu.
 */
export function ReviewActions({
  state,
  firstName,
  remindable,
  disabled = false,
  acting = false,
  stateLine,
  onRemind,
  onNoted,
  onResolve,
  severalCount = 0,
  onResolveSeveral,
  onUndo,
  onAddNote,
  onWhatsApp,
  testIdPrefix,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const live = state === "open" || state === "noted";
  const remind = remindable ? (
    <Button
      label={remindLabel(firstName)}
      variant="tint"
      icon={<Glyph name="bell" size={17} color={colors.brandInk} />}
      disabled={disabled}
      onPress={onRemind}
      style={styles.half}
      testID={`${testIdPrefix}-remind`}
    />
  ) : null;
  return (
    <View style={styles.actions} testID={`${testIdPrefix}-actions`}>
      {state === "noted" || state === "resolved" ? (
        <Notice
          icon={state === "resolved" ? "check" : "clock"}
          tone={state === "resolved" ? "good" : "neutral"}
          text={stateLine ?? ""}
          actionLabel={onUndo ? "Undo" : undefined}
          onAction={onUndo}
          actionDisabled={disabled}
          actionTestID={`${testIdPrefix}-undo`}
          testID={`${testIdPrefix}-state-line`}
        />
      ) : null}

      {state === "open" ? (
        <>
          <View style={styles.row}>
            {remind}
            <Button
              label="Noted, keep open"
              variant="outline"
              disabled={disabled}
              loading={acting}
              onPress={onNoted}
              style={styles.half}
              testID={`${testIdPrefix}-noted`}
            />
          </View>
          <Button
            label="Resolve…"
            variant="primary"
            disabled={disabled}
            onPress={onResolve}
            testID={`${testIdPrefix}-resolve`}
          />
        </>
      ) : null}

      {state === "noted" ? (
        <View style={styles.row}>
          {remind}
          <Button
            label="Resolve…"
            variant="primary"
            disabled={disabled}
            onPress={onResolve}
            style={styles.half}
            testID={`${testIdPrefix}-resolve`}
          />
        </View>
      ) : null}

      {live && severalCount > 0 && onResolveSeveral ? (
        <Button
          label={`Resolve several (${severalCount})…`}
          variant="outline"
          disabled={disabled}
          onPress={onResolveSeveral}
          testID={`${testIdPrefix}-resolve-several`}
        />
      ) : null}

      {live ? (
        <View style={styles.row}>
          <Button
            label="Add note"
            variant="text"
            icon={<Glyph name="note" size={17} color={colors.brand} />}
            disabled={disabled}
            onPress={onAddNote}
            style={styles.half}
            testID={`${testIdPrefix}-add-note`}
          />
          <Button
            label="WhatsApp"
            variant="text"
            icon={<Glyph name="message" size={17} color={colors.brand} />}
            onPress={onWhatsApp}
            style={styles.half}
            testID={`${testIdPrefix}-whatsapp`}
          />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles(() => ({
  actions: { gap: 9 },
  row: { flexDirection: "row", gap: 9 },
  half: { flex: 1, paddingHorizontal: 8 },
}));
