import { useEffect, useState } from "react";
import { View } from "react-native";
import type { ExceptionDetail, ResolveExceptionRequest } from "@fitbud/contracts";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ChoiceRow } from "../../components/ChoiceRow";
import { Field } from "../../components/Field";
import { Notice } from "../../components/Notice";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import {
  RESOLVE_OUTCOMES,
  firstNameOf,
  resolveLockLine,
  resolveSheetSubtitle,
} from "./exceptionSheetContent";
import { resolvedOutcomePhrase } from "./exceptionStateContent";

export type ResolveOutcome = Exclude<
  NonNullable<ResolveExceptionRequest["outcome"]>,
  "other"
>;
type Outcome = ResolveOutcome;

type Props = {
  visible: boolean;
  detail: Pick<ExceptionDetail, "type" | "details">;
  traineeDisplayName: string;
  acting?: boolean;
  /** Static, curated error text shown inside the sheet. */
  errorMessage?: string | null;
  onDismiss: () => void;
  onConfirm: (input: { outcome: Outcome | null; note: string | null }) => void;
};

/**
 * TM-04d: the trainer resolves the item, with an optional outcome and a
 * private note, after reading the lock helper. Only the trainer resolves
 * (AGENTS.md); nothing here resolves on its own. The sheet follows the system
 * theme itself, so it reads right over a screen that has not migrated yet.
 */
export function ResolveSheet({
  visible,
  detail,
  traineeDisplayName,
  acting = false,
  errorMessage,
  onDismiss,
  onConfirm,
}: Props) {
  const styles = useStyles();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [note, setNote] = useState("");
  const first = firstNameOf(traineeDisplayName);

  useEffect(() => {
    if (visible) {
      setOutcome(null);
      setNote("");
    }
  }, [visible]);

  return (
    <BottomSheet
      visible={visible}
      title="Resolve"
      subtitle={resolveSheetSubtitle(detail, traineeDisplayName)}
      onDismiss={onDismiss}
      footer={
        <>
          {errorMessage ? (
            <Text variant="subhead" tone="crit" accessibilityRole="alert">
              {errorMessage}
            </Text>
          ) : null}
          <Button
            label="Resolve"
            loading={acting}
            testID="resolve-confirm"
            onPress={() =>
              onConfirm({ outcome, note: note.trim() ? note.trim() : null })
            }
          />
        </>
      }
    >
      <View>
        <Text style={styles.label}>Outcome</Text>
        <View style={styles.rows} accessibilityRole="radiogroup">
          {RESOLVE_OUTCOMES.map((option, index) => {
            const selected = outcome === option.value;
            return (
              <ChoiceRow
                key={option.value}
                testID={`resolve-outcome-${option.value}`}
                label={resolvedOutcomePhrase(option.value, first) ?? option.label}
                selected={selected}
                divider={index > 0}
                // A second press clears the choice: the outcome stays optional.
                onPress={() => setOutcome(selected ? null : option.value)}
              />
            );
          })}
        </View>
      </View>
      <Field
        label="Note (only you)"
        multiline
        value={note}
        onChangeText={setNote}
        maxLength={2000}
      />
      <Notice icon="lock" text={resolveLockLine(traineeDisplayName)} />
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  label: {
    color: t.colors.ink2,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    marginBottom: 7,
  },
  rows: {
    borderColor: t.colors.line2,
    borderRadius: t.radii.card,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
}));
