import { View } from "react-native";
import { Card } from "../../components/Card";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { Ticks } from "../../components/Ticks";
import { createThemedStyles } from "../../providers/ThemeProvider";
import type { SessionExerciseCard, SessionSetKind, SessionSetRow } from "./model";

const KIND_WORD: Partial<Record<SessionSetKind, string>> = {
  changed: "Changed",
  added: "Added",
};

/** One exercise: the plan, sets done, and each set planned beside logged. */
export function ExerciseCard({ card }: { card: SessionExerciseCard }) {
  const styles = useStyles();
  return (
    <Card>
      <View style={styles.top}>
        <View style={styles.title}>
          <Text variant="headline">{card.name}</Text>
          {card.plan ? <Text variant="caption">{card.plan}</Text> : null}
        </View>
        {card.askedYou ? <StatusChip label="Asked you" tone="info" /> : null}
      </View>
      {card.skippedAll ? (
        <Text variant="bodyStrong" tone="ink2" style={styles.skippedAll}>
          {card.skippedAllLabel}
        </Text>
      ) : (
        <>
          <View style={styles.progress}>
            <Ticks done={card.done} total={card.total} tone="good" style={styles.ticks} />
            <Text variant="caption">{`${card.done} of ${card.total} sets`}</Text>
          </View>
          {card.sets.map((set) => (
            <SetLine key={set.order} set={set} />
          ))}
        </>
      )}
    </Card>
  );
}

function SetLine({ set }: { set: SessionSetRow }) {
  const styles = useStyles();
  const word = KIND_WORD[set.kind];
  const quiet = set.kind === "as_planned";
  const differs = set.kind === "changed" || set.kind === "added";
  return (
    <View
      style={styles.set}
      accessible
      accessibilityLabel={
        quiet
          ? `Set ${set.order}: ${set.logged}, as planned`
          : `Set ${set.order}: ${set.planned ? `planned ${set.planned}, ` : ""}${word ? `${word.toLowerCase()} ` : ""}${set.logged}`
      }
    >
      <Text variant="caption" style={styles.order}>{`Set ${set.order}`}</Text>
      <View style={styles.values}>
        {quiet ? (
          <Text variant="body" tone="ink2">
            {set.logged}
          </Text>
        ) : (
          <Text variant="bodyStrong" tone={differs ? "brandInk" : "ink2"}>
            {set.planned ? (
              <Text variant="body" tone="ink3">{`${set.planned} → `}</Text>
            ) : null}
            {set.logged}
          </Text>
        )}
      </View>
      {word ? (
        <Text variant="caption" tone="brandInk" style={styles.word}>
          {word}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  top: { alignItems: "flex-start", flexDirection: "row", gap: 8 },
  title: { flex: 1, gap: 2, minWidth: 0 },
  progress: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
    marginBottom: 4,
  },
  ticks: { flex: 1 },
  skippedAll: { marginTop: 10 },
  set: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 38,
    paddingVertical: 7,
  },
  order: { minWidth: 40 },
  values: { flex: 1, minWidth: 0 },
  word: { fontWeight: "700" },
}));
