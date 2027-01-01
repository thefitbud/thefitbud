import { useState } from "react";
import { View } from "react-native";
import { Button } from "../../components/Button";
import { ChoiceRow } from "../../components/ChoiceRow";
import { createThemedStyles } from "../../providers/ThemeProvider";
import type { NudgeTarget } from "./nudgeContent";

export type NudgePickItem = {
  id: string;
  /** "Missed workouts" */
  title: string;
  /** "Tue, Thu · critical" */
  detail: string;
  target: NudgeTarget;
};

type Props = {
  items: NudgePickItem[];
  onNext: (target: NudgeTarget) => void;
};

/**
 * TM-03j: pick the one open item a nudge is about. The push opens it. This is
 * the first step inside `NudgeSheet`'s own sheet, not a sheet of its own: iOS
 * cannot present a second modal while the first is still leaving.
 */
export function NudgePickContent({ items, onNext }: Props) {
  const styles = useStyles();
  const [selected, setSelected] = useState<string | null>(items[0]?.id ?? null);
  const chosen = items.find((item) => item.id === selected) ?? null;
  return (
    <>
      <View style={styles.group} accessibilityRole="radiogroup">
        {items.map((item, index) => (
          <ChoiceRow
            key={item.id}
            label={item.title}
            detail={item.detail}
            selected={item.id === selected}
            divider={index > 0}
            onPress={() => setSelected(item.id)}
            testID={`nudge-pick-${item.id}`}
          />
        ))}
      </View>
      <Button
        label="Next"
        disabled={!chosen}
        onPress={() => {
          if (chosen) onNext(chosen.target);
        }}
        testID="nudge-pick-next"
      />
    </>
  );
}

const useStyles = createThemedStyles((t) => ({
  group: {
    borderColor: t.colors.line2,
    borderRadius: t.radii.card,
    borderWidth: 1,
    paddingHorizontal: t.layout.tileInset,
  },
}));
