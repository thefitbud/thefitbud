import { View } from "react-native";
import type {
  ExerciseLibraryDetailResponse,
  ExerciseLibraryItem,
  FoodLibraryItem,
} from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { calculateServingNutrients, formatNumber, labelFor } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { SectionTitle } from "../../components/Mast";
import { StatRow } from "../../components/StatRow";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import { SectionFailed, SectionLoading } from "../clientStatus/SectionState";
import { useClientRead } from "../clientStatus/useClientRead";
import { equipmentText, useLast } from "../plan/library";
import { weighedServing } from "../../lib/foodServing";
import { usableServings } from "../plan/planEdit";
import { foodFacts } from "./templateModel";

/** What an exercise trains, what it needs and how it is done. */
export function ExerciseInfoSheet({
  item,
  onDismiss,
}: {
  item: ExerciseLibraryItem | null;
  onDismiss: () => void;
}) {
  const shown = useLast(item);
  return (
    <BottomSheet visible={item != null} title={shown?.name} onDismiss={onDismiss}>
      {shown ? <ExerciseInfo key={shown.id} item={shown} /> : null}
    </BottomSheet>
  );
}

function Facts({ rows }: { rows: Array<[label: string, value: string | null]> }) {
  const styles = useStyles();
  return (
    <View>
      {rows
        .filter((row): row is [string, string] => Boolean(row[1]))
        .map(([label, value], index) => (
          <View
            key={label}
            style={[styles.fact, index > 0 ? styles.rule : null]}
            accessible
            accessibilityLabel={`${label}: ${value}`}
          >
            <Text variant="caption" style={styles.factLabel}>
              {label}
            </Text>
            <Text variant="bodyStrong" style={styles.factValue}>
              {value}
            </Text>
          </View>
        ))}
    </View>
  );
}

function muscles(keys: readonly string[]): string {
  return keys.map((key) => labelFor("body_part", key)).join(", ");
}

function ExerciseInfo({ item }: { item: ExerciseLibraryItem }) {
  const styles = useStyles();
  const { api } = useAuth();
  const detail = useClientRead<ExerciseLibraryDetailResponse>({
    cacheKey: `trainer:exercise:${item.id}`,
    where: "templates.exercise",
    refreshKey: 0,
    read: () => api.getExerciseLibraryDetail(item.id),
  });
  const data = detail.data;
  return (
    <View>
      <Facts
        rows={[
          ["Trains", muscles(item.primaryMuscles)],
          ["Also works", muscles(item.secondaryMuscles)],
          ["Equipment", equipmentText(item.equipment)],
          ["Level", item.difficulty ? labelFor("exercise_difficulty", item.difficulty) : null],
        ]}
      />
      {data ? (
        <>
          {data.description ? (
            <Text variant="body" tone="ink2" style={styles.about}>
              {data.description}
            </Text>
          ) : null}
          <Lines title="How to do it" items={data.steps} numbered />
          <Lines title="Cues" items={data.cues} />
          <Lines title="Common mistakes" items={data.mistakes} />
        </>
      ) : detail.status === "failed" ? (
        <SectionFailed text="Couldn't load the instructions." onRetry={detail.retry} />
      ) : (
        <SectionLoading label="Instructions" lines={3} />
      )}
    </View>
  );
}

function Lines({
  title,
  items,
  numbered = false,
}: {
  title: string;
  items: readonly string[];
  numbered?: boolean;
}) {
  const styles = useStyles();
  if (items.length === 0) return null;
  return (
    <View>
      <SectionTitle title={title} style={styles.section} />
      {items.map((line, index) => (
        <View key={line} style={styles.line}>
          <Text variant="body" tone="brandInk" style={styles.bullet}>
            {numbered ? `${index + 1}.` : "•"}
          </Text>
          <Text variant="body" style={styles.lineText}>
            {line}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A food's energy and macros, then what each serving comes to. */
export function FoodInfoSheet({
  item,
  onDismiss,
}: {
  item: FoodLibraryItem | null;
  onDismiss: () => void;
}) {
  const styles = useStyles();
  const shown = useLast(item);
  const facts = shown ? foodFacts(shown) : null;
  // Plain grams say nothing the figures per 100 g above don't.
  const servings = shown
    ? usableServings(shown).filter((serving) => !weighedServing(serving))
    : [];
  return (
    <BottomSheet
      visible={item != null}
      title={shown ? cleanFoodLabel(shown.name) : undefined}
      onDismiss={onDismiss}
    >
      {facts ? (
        <View style={styles.band}>
          <Text variant="numberLg">{facts.kcal}</Text>
          <Text variant="caption">{facts.per}</Text>
          <StatRow style={styles.macros} items={facts.macros} />
        </View>
      ) : (
        <Text variant="body" tone="ink2">
          Nutrition isn’t known for this food.
        </Text>
      )}
      {shown?.description ? (
        <Text variant="body" tone="ink2" style={styles.about}>
          {shown.description}
        </Text>
      ) : null}
      {shown && servings.length > 0 ? (
        <>
          <SectionTitle title="Servings" style={styles.section} />
          <Facts
            rows={servings.map((serving) => {
              const { energyKcalScaled } = calculateServingNutrients(
                shown,
                serving.conversionScaled!,
                NUTRIENT_SCALE,
              );
              return [
                cleanFoodLabel(serving.label),
                energyKcalScaled == null
                  ? "–"
                  : `${formatNumber(Math.round(energyKcalScaled / NUTRIENT_SCALE))} kcal`,
              ];
            })}
          />
        </>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  fact: {
    alignItems: "center",
    columnGap: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    minHeight: 46,
    paddingVertical: 10,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  factLabel: { flexShrink: 1 },
  factValue: { flexShrink: 1, textAlign: "right" },
  about: { marginTop: 12 },
  section: { marginTop: t.layout.section },
  line: { flexDirection: "row", gap: 8, paddingVertical: 5 },
  bullet: { minWidth: 20 },
  lineText: { flex: 1 },
  band: { backgroundColor: t.colors.inset, borderRadius: 16, padding: 14 },
  macros: { marginTop: 11 },
}));
