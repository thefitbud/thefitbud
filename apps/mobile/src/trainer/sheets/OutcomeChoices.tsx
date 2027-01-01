import { View } from "react-native";
import { ChoiceRow } from "../../components/ChoiceRow";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { RESOLVE_OUTCOMES } from "./exceptionSheetContent";
import { resolvedOutcomePhrase } from "./exceptionStateContent";

export type ResolveOutcome = (typeof RESOLVE_OUTCOMES)[number]["value"];

/** The TM-04d outcome list, shared by Resolve and Resolve several. */
export function OutcomeChoices({
  value,
  firstName,
  onPress,
}: {
  value: ResolveOutcome | null;
  firstName: string;
  onPress: (outcome: ResolveOutcome) => void;
}) {
  const styles = useStyles();
  return (
    <View>
      <Text style={styles.label}>Outcome</Text>
      <View style={styles.rows} accessibilityRole="radiogroup">
        {RESOLVE_OUTCOMES.map((option, index) => (
          <ChoiceRow
            key={option.value}
            testID={`resolve-outcome-${option.value}`}
            label={resolvedOutcomePhrase(option.value, firstName) ?? option.label}
            selected={value === option.value}
            divider={index > 0}
            onPress={() => onPress(option.value)}
          />
        ))}
      </View>
    </View>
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
    paddingHorizontal: t.layout.tileInset,
  },
}));
