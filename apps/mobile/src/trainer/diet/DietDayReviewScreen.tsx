/**
 * TM-12a: one day of a client's food for the coach: the day's kcal and macros
 * against the plan, then each meal with what was logged beside what was planned.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import type { MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatNumber, formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Card } from "../../components/Card";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { IconButton, IconTile } from "../../components/IconTile";
import { Mast, SectionTitle } from "../../components/Mast";
import { Screen } from "../../components/Screen";
import { StateHero } from "../../components/StateHero";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { addDays, localDateInTimezone } from "../../lib/dates";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { buildNutritionRings, isMealLoggedForCount } from "../../trainee/nutrition";
import { NutritionPanel } from "../../trainee/today/TodaySummaryCard";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ReviewIdentity } from "../review/ReviewHeader";
import { NoteSheet, type NoteSaveInput } from "../sheets/NoteSheet";
import { isClientEdited } from "../activity/model";
import { SectionLoading } from "../clientStatus/SectionState";
import { DietMealSheet } from "./DietMealSheet";
import {
  dietMealBadge,
  dietMealTone,
  loggedFoodLine,
  mealKcalPair,
  mealTimeLabel,
  mealsLoggedCount,
  planFoodLine,
  type DietMealBadge,
} from "./model";

type Props = {
  relationshipId: string;
  displayName: string;
  clientZone: string;
  whatsappE164?: string | null;
  /** Civil date to open on (defaults to today in the client's zone). */
  initialDate?: string;
  /**
   * Z14-16: open the meal sheet on the entry (a meal compliance id) once the
   * day loads, e.g. from a "client edited a meal" notification. An entry that is
   * no longer on the day (removed) opens the day with nothing selected.
   */
  initialEntryId?: string | null;
  onBack: () => void;
};

const MEAL_ICON: Partial<Record<DietMealBadge["kind"], GlyphName>> = {
  as_planned: "check",
  changed_portion: "swap",
  changed: "swap",
  logged_myself: "swap",
  skipped: "skip",
  not_due: "clock",
};

export function DietDayReviewScreen({
  relationshipId,
  displayName,
  clientZone,
  whatsappE164,
  initialDate,
  initialEntryId,
  onBack,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const today = localDateInTimezone(clientZone);
  const [date, setDate] = useState(initialDate ?? today);
  const [meals, setMeals] = useState<MealAssignment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<MealAssignment | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteActing, setNoteActing] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const name = formatPersonName(displayName);
  const first = name.split(" ")[0] || "Client";

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await api.listMealAssignments(relationshipId, {
        fromDate: date,
        toDate: date,
      });
      setMeals(page.items);
    } catch (err) {
      reportError("diet-day-review.load", err);
      setError("Couldn't load this day's food. Try again.");
      setMeals(null);
    } finally {
      setLoading(false);
    }
  }, [api, relationshipId, date]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const entryOpened = useRef(false);
  useEffect(() => {
    if (!initialEntryId || entryOpened.current || !meals) return;
    entryOpened.current = true;
    const match = meals.find((meal) => meal.compliance?.id === initialEntryId);
    if (match) setPicked(match);
  }, [initialEntryId, meals]);

  const dayMeals = useMemo(
    () =>
      [...(meals ?? [])].sort(
        (a, b) => Date.parse(a.windowStartsAt) - Date.parse(b.windowStartsAt),
      ),
    [meals],
  );
  const rings = useMemo(() => buildNutritionRings(dayMeals), [dayMeals]);
  const planned = rings[0]?.assigned ?? 0;
  const counts = mealsLoggedCount(dayMeals);

  async function saveNote(input: NoteSaveInput) {
    setNoteActing(true);
    setNoteError(null);
    try {
      await api.createTrainerNote(
        relationshipId,
        {
          body: input.body,
          visibility: input.visibility,
        },
        createIdempotencyKey(),
      );
      setNoteOpen(false);
      setPicked(null);
    } catch (err) {
      reportError("diet-day-review.note", err);
      setNoteError("Couldn't save the note. Try again.");
    } finally {
      setNoteActing(false);
    }
  }

  return (
    <Screen
      v3
      title="Food"
      chrome="app"
      showHeader={false}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <Mast plain title="Food" leading={<HeaderBack onPage onPress={onBack} label={first} />} />
      <ReviewIdentity
        name={name}
        subtitle={planned > 0 ? `Plan ${formatNumber(planned)} kcal` : "No meals planned"}
      />
      <View style={styles.dates}>
        <IconButton
          icon="back"
          tone="card"
          accessibilityLabel="Previous day"
          onPress={() => setDate((d) => addDays(d, -1))}
        />
        <Text variant="bodyStrong" style={styles.date}>
          {date === today ? `Today · ${formatCivilDate(date)}` : formatCivilDate(date)}
        </Text>
        <IconButton
          icon="next"
          tone="card"
          accessibilityLabel="Next day"
          disabled={date >= today}
          onPress={() => setDate((d) => addDays(d, 1))}
        />
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      {loading ? (
        <View style={styles.loading}>
          <SectionLoading label="Nutrition" lines={3} />
          <SectionLoading label="Meals" lines={5} />
        </View>
      ) : !meals ? null : dayMeals.length === 0 ? (
        <StateHero
          icon="meal"
          title="No meals on this day"
          body={`Nothing was planned for ${first}.`}
          style={styles.empty}
        />
      ) : (
        <>
          <View testID="diet-day-summary">
            <NutritionPanel title="Nutrition" rings={rings} live={date === today} />
          </View>
          <SectionTitle
            title={`Meals · ${counts.logged} of ${counts.total} logged`}
            style={styles.section}
          />
          <Card flush>
            {dayMeals.map((meal, index) => {
              const badge = dietMealBadge(meal);
              const kcal = mealKcalPair(meal);
              const food =
                isMealLoggedForCount(meal.status) && meal.status === "modified"
                  ? (loggedFoodLine(meal) ?? planFoodLine(meal))
                  : planFoodLine(meal);
              return (
                <Pressable
                  key={meal.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${meal.mealName}, ${badge.label}`}
                  onPress={() => setPicked(meal)}
                  style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
                >
                  {index > 0 ? <View style={styles.rule} /> : null}
                  <IconTile
                    icon={MEAL_ICON[badge.kind] ?? "meal"}
                    tone={badge.kind === "as_planned" ? "good" : "brand"}
                  />
                  <View style={styles.copy}>
                    <Text variant="bodyStrong">
                      {[meal.mealName, mealTimeLabel(meal)].filter(Boolean).join(" · ")}
                    </Text>
                    <Text variant="caption" numberOfLines={2}>
                      {food}
                    </Text>
                    <View style={styles.chips}>
                      <StatusChip label={badge.label} tone={dietMealTone(badge)} />
                      {isClientEdited(meal.compliance) ? (
                        <View testID="diet-meal-edited-tag">
                          <StatusChip label="Edited" tone="neutral" />
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <View
                    style={styles.kcal}
                    accessible
                    accessibilityLabel={
                      kcal.logged != null
                        ? `${formatNumber(kcal.logged)} of ${formatNumber(kcal.planned)} kcal`
                        : `${formatNumber(kcal.planned)} kcal planned`
                    }
                  >
                    <Text variant="numberSm">
                      {kcal.logged != null ? formatNumber(kcal.logged) : "–"}
                    </Text>
                    <Text variant="caption">{`of ${formatNumber(kcal.planned)} kcal`}</Text>
                  </View>
                  <Glyph name="next" size={18} color={colors.ink3} />
                </Pressable>
              );
            })}
          </Card>
        </>
      )}

      <DietMealSheet
        visible={picked != null && !noteOpen}
        meal={picked}
        displayName={name}
        whatsappE164={whatsappE164}
        clientZone={clientZone}
        onDismiss={() => setPicked(null)}
        onAddNote={() => setNoteOpen(true)}
      />
      <NoteSheet
        visible={noteOpen}
        traineeDisplayName={name}
        acting={noteActing}
        errorMessage={noteError}
        onDismiss={() => {
          setNoteOpen(false);
          setNoteError(null);
        }}
        onSave={(input) => void saveNote(input)}
      />
    </Screen>
  );
}

const useStyles = createThemedStyles((t) => ({
  dates: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
    marginTop: 12,
  },
  date: { flex: 1, textAlign: "center" },
  loading: { gap: 12 },
  empty: { paddingTop: 40 },
  section: { marginTop: 20 },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 13,
  },
  rule: {
    backgroundColor: t.colors.line,
    height: 1,
    left: 13,
    position: "absolute",
    right: 13,
    top: 0,
  },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  kcal: { alignItems: "flex-end" },
}));
