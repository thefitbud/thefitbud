import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "../../components/Button";
import { LinkButton } from "../../components/LinkButton";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { WEEK_FROM_MONDAY, weekdayName } from "./planModel";
import { ChoiceChips } from "../../components/ChoiceChips";

/** The foot of an edit sheet: save, then cancel beside the way to remove. */
export function EditFooter({
  saveLabel = "Save to draft",
  disabled = false,
  problem,
  onSave,
  cancelLabel = "Cancel",
  onCancel,
  removeLabel,
  onRemove,
}: {
  saveLabel?: string;
  disabled?: boolean;
  /** Why it can't be saved yet. */
  problem?: string | null;
  onSave: () => void;
  cancelLabel?: string;
  onCancel: () => void;
  removeLabel?: string;
  onRemove?: (() => void) | undefined;
}) {
  const styles = useStyles();
  return (
    <>
      {problem ? (
        <Text variant="caption" tone="ink2" accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
      <Button label={saveLabel} disabled={disabled} onPress={onSave} />
      <View style={styles.links}>
        <LinkButton label={cancelLabel} onPress={onCancel} style={styles.link} />
        {removeLabel && onRemove ? (
          <LinkButton label={removeLabel} danger onPress={onRemove} style={styles.link} />
        ) : null}
      </View>
    </>
  );
}

/** What the values above add up to. */
export function SumBand({
  over,
  title,
  under,
}: {
  over: string;
  title: string;
  under?: string | null;
}) {
  const styles = useStyles();
  return (
    <View style={styles.band} accessible accessibilityLiveRegion="polite">
      <Text variant="caption">{over}</Text>
      <Text variant="headline">{title}</Text>
      {under ? <Text variant="caption">{under}</Text> : null}
    </View>
  );
}

export function FieldLabel({ children, right }: { children: string; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.labelRow}>
      <Text variant="subhead" tone="ink" style={styles.label}>
        {children}
      </Text>
      {right}
    </View>
  );
}

/** Mon to Sun. `taken` names what is already on a day, for screen readers. */
export function DayChips({
  value,
  onToggle,
  multiple = false,
  taken,
}: {
  value: readonly number[];
  onToggle: (weekday: number) => void;
  multiple?: boolean;
  taken?: (weekday: number) => string | undefined;
}) {
  return (
    <ChoiceChips
      label={multiple ? "Days" : "Day"}
      multiple={multiple}
      value={value}
      onToggle={onToggle}
      options={WEEK_FROM_MONDAY.map((weekday) => {
        const name = taken?.(weekday);
        return {
          id: weekday,
          label: weekdayName(weekday),
          accessibilityLabel: name ? `${weekdayName(weekday)}, has ${name}` : weekdayName(weekday),
        };
      })}
    />
  );
}

const useStyles = createThemedStyles((t) => ({
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  link: { minHeight: 44 },
  band: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    gap: 3,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  labelRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    marginBottom: 5,
    marginHorizontal: 2,
  },
  label: { flexShrink: 1, fontSize: 13, fontWeight: "600" },
}));
