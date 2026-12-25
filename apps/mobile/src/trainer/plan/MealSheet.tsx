import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import type {
  FoodLibraryItem,
  MealFoodItem,
  MealPrescription,
  MealType,
  PlanContent,
} from "@fitbud/contracts";
import { formatHhMmTime, formatNumber, labelFor } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { ChoiceChips } from "../../components/ChoiceChips";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { SearchField } from "../../components/SearchField";
import { NumberRow, StepperRow } from "../../components/StepperRow";
import { StatRow } from "../../components/StatRow";
import { Text } from "../../components/Text";
import { weighedServing, weightText } from "../../lib/foodServing";
import { reportError } from "../../lib/reportError";
import { stage1Api } from "../../lib/stage1Api";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import { foodLine, LibraryRow, LibraryRows, useFoodLibrary, useLast } from "./library";
import {
  EVERY_DAY,
  foodQuantity,
  MEAL_TYPES,
  mealDefaults,
  PLAN_LIMITS,
  putMeal,
  firstPortion,
  fitsServing,
  inServing,
  usableServings,
  withQuantity,
} from "./planEdit";
import { dailyTotalLine, foodPortion, kcalText, mealTotals } from "./planModel";
import { DayChips, EditFooter, FieldLabel, SumBand } from "./SheetParts";

const STEP_MINUTES = 15;

type Props = {
  isNew: boolean;
  content: PlanContent;
  onDismiss: () => void;
  onSave: (meal: MealPrescription) => void;
  /** Left out when it is the last thing in the plan. */
  onRemove?: ((meal: MealPrescription) => void) | undefined;
};

/** One meal: its time, days and foods. The food library opens inside the same sheet. */
export function MealSheet({ meal, ...props }: Props & { meal: MealPrescription | null }) {
  const shown = useLast(meal);
  const [opened, setOpened] = useState(0);
  const [was, setWas] = useState<MealPrescription | null>(null);
  if (meal !== was) {
    setWas(meal);
    if (meal) setOpened(opened + 1);
  }
  return shown ? (
    <Sheet key={opened} visible={meal != null} meal={meal ?? shown} {...props} />
  ) : null;
}

type View_ =
  | { kind: "form" }
  | { kind: "library" }
  /** `index` is the food being changed; none adds it. */
  | { kind: "portion"; index: number | null; item: MealFoodItem; food: FoodLibraryItem | null };

function shiftTime(time: string | null, minutes: number): string {
  if (!time) return "12:00";
  const [hours = 0, mins = 0] = time.split(":").map(Number);
  const next = (hours * 60 + mins + minutes + 24 * 60) % (24 * 60);
  return `${String(Math.floor(next / 60)).padStart(2, "0")}:${String(next % 60).padStart(2, "0")}`;
}

function Sheet({
  visible,
  meal,
  isNew,
  content,
  onDismiss,
  onSave,
  onRemove,
}: Props & { visible: boolean; meal: MealPrescription }) {
  const styles = useStyles();
  const [form, setForm] = useState(meal);
  const [view, setView] = useState<View_>({ kind: "form" });
  const [query, setQuery] = useState("");
  const days = form.applicableWeekdays?.length ? form.applicableWeekdays : EVERY_DAY;
  const name = form.name.trim();
  const totals = mealTotals([form]);
  const least = totals.unknown ? "≥ " : "";

  const titles = {
    form: isNew ? "Add meal" : `Edit ${meal.name.toLowerCase()}`,
    library: "Add food",
    portion: view.kind === "portion" ? cleanFoodLabel(view.item.name) : "",
  };

  function keepFood(item: MealFoodItem, index: number | null) {
    setForm({
      ...form,
      items:
        index == null
          ? [...form.items, item]
          : form.items.map((entry, at) => (at === index ? item : entry)),
    });
    setQuery("");
    setView({ kind: "form" });
  }

  return (
    <BottomSheet
      visible={visible}
      title={titles[view.kind]}
      subtitle={view.kind === "form" ? undefined : name || undefined}
      onDismiss={onDismiss}
      pinned={
        view.kind === "library" ? (
          <SearchField value={query} onChangeText={setQuery} placeholder="Search foods" />
        ) : undefined
      }
      footer={
        view.kind === "form" ? (
          <EditFooter
            disabled={!name}
            problem={name ? null : "Give the meal a name to save it."}
            onSave={() =>
              onSave({
                ...form,
                name,
                applicableWeekdays: days,
                instructions: form.instructions?.trim() || null,
              })
            }
            onCancel={onDismiss}
            removeLabel="Remove meal"
            onRemove={!isNew && onRemove ? () => onRemove(meal) : undefined}
          />
        ) : view.kind === "portion" ? (
          <EditFooter
            saveLabel={view.index == null ? "Add food" : "Done"}
            onSave={() => keepFood(view.item, view.index)}
            cancelLabel={view.index == null ? "Back to foods" : "Cancel"}
            onCancel={() => setView({ kind: view.index == null ? "library" : "form" })}
            removeLabel="Remove food"
            onRemove={
              view.index == null
                ? undefined
                : () => {
                    setForm({ ...form, items: form.items.filter((_, at) => at !== view.index) });
                    setView({ kind: "form" });
                  }
            }
          />
        ) : undefined
      }
    >
      {view.kind === "library" ? (
        <Foods
          query={query}
          onBack={() => setView({ kind: "form" })}
          onPick={(food) => {
            const item = firstPortion(food);
            if (item) setView({ kind: "portion", index: null, food, item });
          }}
        />
      ) : view.kind === "portion" ? (
        <Portion
          item={view.item}
          food={view.food}
          onChange={(item) => setView({ ...view, item })}
          onFood={(food) =>
            setView((now) => (now.kind === "portion" ? { ...now, food } : now))
          }
        />
      ) : (
        <View>
          {isNew ? (
            <ChoiceChips<MealType>
              label="Kind of meal"
              style={styles.kinds}
              options={MEAL_TYPES.map((id) => ({ id, label: labelFor("meal_type", id) }))}
              value={form.mealType ? [form.mealType] : []}
              onToggle={(mealType) => {
                const from = mealDefaults(form.mealType ?? "other");
                const to = mealDefaults(mealType);
                // Only what still has its suggested value moves with the kind.
                setForm({
                  ...form,
                  mealType,
                  name: form.name.trim() === from.name ? to.name : form.name,
                  localTime: form.localTime === from.time ? to.time : form.localTime,
                });
              }}
            />
          ) : null}
          <Field
            label="Meal name"
            value={form.name}
            placeholder="Pre-workout"
            maxLength={120}
            onChangeText={(value) => setForm({ ...form, name: value })}
          />
          <StepperRow
            label="Time"
            detail={form.localTime ? null : "Needed before you publish"}
            lessLabel="Earlier"
            moreLabel="Later"
            onLess={() => setForm({ ...form, localTime: shiftTime(form.localTime ?? null, -STEP_MINUTES) })}
            onMore={() => setForm({ ...form, localTime: shiftTime(form.localTime ?? null, STEP_MINUTES) })}
          >
            {form.localTime ? formatHhMmTime(form.localTime) : "Not set"}
          </StepperRow>
          <View style={styles.block}>
            <FieldLabel>Days</FieldLabel>
            <DayChips
              multiple
              value={days}
              onToggle={(weekday) => {
                const next = days.includes(weekday)
                  ? days.filter((day) => day !== weekday)
                  : [...days, weekday];
                // A meal with no day would never be planned.
                if (next.length > 0) setForm({ ...form, applicableWeekdays: next.sort() });
              }}
            />
          </View>
          <View style={styles.block}>
            <FieldLabel
              right={
                form.items.length < PLAN_LIMITS.foods ? (
                  <LinkButton
                    label="+ Add food"
                    onPress={() => setView({ kind: "library" })}
                    style={styles.link}
                  />
                ) : undefined
              }
            >
              Foods
            </FieldLabel>
            {form.items.length === 0 ? (
              <Text variant="body" tone="ink2" style={styles.none}>
                No foods yet.
              </Text>
            ) : null}
            {form.items.map((item, index) => (
              <FoodRow
                key={`${index}-${item.name}`}
                item={item}
                divider={index > 0}
                onPress={() => setView({ kind: "portion", index, item, food: null })}
              />
            ))}
          </View>
          {form.items.length > 0 ? (
            <StatRow
              style={styles.stats}
              items={[
                { label: "Protein", value: `${least}${formatNumber(totals.proteinG)}`, unit: " g" },
                { label: "Carbs", value: `${least}${formatNumber(totals.carbsG)}`, unit: " g" },
                { label: "Fat", value: `${least}${formatNumber(totals.fatG)}`, unit: " g" },
              ]}
            />
          ) : null}
          <SumBand
            over={`${name || "This meal"} · ${kcalText(totals)}`}
            title={dailyTotalLine(putMeal(content, { ...form, applicableWeekdays: days })) ?? ""}
          />
          <View style={styles.block}>
            <Field
              label="Coach note (optional)"
              accessibilityLabel="Coach note"
              value={form.instructions ?? ""}
              placeholder="Shown with the meal"
              multiline
              maxLength={2000}
              onChangeText={(value) => setForm({ ...form, instructions: value })}
            />
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

function FoodRow({
  item,
  divider,
  onPress,
}: {
  item: MealFoodItem;
  divider: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const kcal = kcalText(itemTotals(item));
  const name = cleanFoodLabel(item.name);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${name}, ${foodPortion(item)}, ${kcal}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.food,
        divider ? styles.rule : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={styles.copy}>
        <Text variant="bodyStrong">{name}</Text>
        <Text variant="caption">{`${foodPortion(item)} · ${kcal}`}</Text>
      </View>
      <Glyph name="edit" size={17} color={colors.brandInk} />
    </Pressable>
  );
}

function Foods({
  query,
  onBack,
  onPick,
}: {
  query: string;
  onBack: () => void;
  onPick: (food: FoodLibraryItem) => void;
}) {
  const styles = useStyles();
  const list = useFoodLibrary(query);
  return (
    <View style={styles.library}>
      <LibraryRows
        list={{ ...list, items: list.items.filter((food) => usableServings(food).length > 0) }}
        empty="No foods match."
      >
        {(food, index) => (
          <LibraryRow
            key={food.id}
            icon="meal"
            title={cleanFoodLabel(food.name)}
            line={foodLine(food) ?? ""}
            divider={index > 0}
            end="plus"
            onPress={() => onPick(food)}
          />
        )}
      </LibraryRows>
      <LinkButton label="Back to the meal" onPress={onBack} style={styles.link} />
    </View>
  );
}

/** "100 g", or "100 × 1 katori (150 g)". */
function mostOf(serving: FoodLibraryItem["servings"][number]): string {
  return (
    weightText(serving, PLAN_LIMITS.servings) ??
    `${PLAN_LIMITS.servings} × ${cleanFoodLabel(serving.label)}`
  );
}

function Portion({
  item,
  food,
  onChange,
  onFood,
}: {
  item: MealFoodItem;
  food: FoodLibraryItem | null;
  onChange: (next: MealFoodItem) => void;
  onFood: (food: FoodLibraryItem) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const sourceId = item.sourceFoodLibraryItemId;
  // A food already in the meal: its other servings come from the library.
  useEffect(() => {
    if (food || !sourceId || item.snapshotKind !== "calculated") return;
    let live = true;
    stage1Api(api)
      .getFoodLibraryItem(sourceId)
      .then((found) => {
        if (live) onFood(found);
      })
      .catch((err: unknown) => reportError("plan-editor.food", err));
    return () => {
      live = false;
    };
    // Once per food shown.
  }, [api, sourceId]);

  const totals = itemTotals(item);
  const least = totals.unknown ? "≥ " : "";
  const servings = food ? usableServings(food) : [];
  const fixed = item.snapshotKind !== "calculated";
  const weighed = weighedServing(item.serving);
  // A serving this portion is too big for: said, never quietly cut down.
  const [over, setOver] = useState<string | null>(null);
  const overServing = servings.find(
    (serving) => serving.id === over && !fitsServing(item, food!, serving.id),
  );
  return (
    <View>
      {servings.length > 1 && !fixed ? (
        <View style={styles.block}>
          <FieldLabel>Serving</FieldLabel>
          <ChoiceChips
            label="Serving"
            options={servings.map((serving) => ({
              id: serving.id,
              label: WEIGHT_NAME[weighedServing(serving)?.unit ?? ""] ?? cleanFoodLabel(serving.label),
            }))}
            value={
              item.snapshotKind === "calculated" && item.sourceServingId
                ? [item.sourceServingId]
                : []
            }
            onToggle={(id) => {
              const fits = fitsServing(item, food!, id);
              setOver(fits ? null : id);
              if (fits) onChange(inServing(item, food!, id));
            }}
          />
          {overServing ? (
            <Text variant="caption" style={styles.over} accessibilityLiveRegion="polite">
              {`That serving goes up to ${mostOf(overServing)}. Lower the amount first.`}
            </Text>
          ) : null}
        </View>
      ) : null}
      {fixed ? (
        <Text variant="body" tone="ink2" style={styles.none}>
          {`${item.serving.label}. This food has one fixed portion.`}
        </Text>
      ) : weighed ? (
        <NumberRow
          label="Amount"
          detail={WEIGHT_NAME[weighed.unit]}
          value={Math.round(foodQuantity(item) * weighed.amount)}
          step={5}
          min={1}
          max={Math.round(PLAN_LIMITS.servings * weighed.amount)}
          required
          onChange={(next) => onChange(withQuantity(item, (next ?? 1) / weighed.amount))}
        />
      ) : (
        <NumberRow
          label="Servings"
          detail={cleanFoodLabel(item.serving.label)}
          value={foodQuantity(item)}
          step={0.5}
          min={0.25}
          max={PLAN_LIMITS.servings}
          decimals
          required
          onChange={(next) => onChange(withQuantity(item, next ?? 0.25))}
        />
      )}
      <View style={styles.gap} />
      <SumBand over={foodPortion(item)} title={kcalText(totals)} />
      <StatRow
        style={styles.portionStats}
        items={[
          { label: "Protein", value: `${least}${formatNumber(totals.proteinG)}`, unit: " g" },
          { label: "Carbs", value: `${least}${formatNumber(totals.carbsG)}`, unit: " g" },
          { label: "Fat", value: `${least}${formatNumber(totals.fatG)}`, unit: " g" },
        ]}
      />
    </View>
  );
}

const WEIGHT_NAME: Record<string, string> = { g: "Grams", ml: "Millilitres" };

function itemTotals(item: MealFoodItem) {
  return mealTotals([{ items: [item] } as unknown as MealPrescription]);
}

const useStyles = createThemedStyles((t) => ({
  kinds: { marginBottom: 14 },
  block: { marginTop: 12 },
  over: { marginHorizontal: 2, marginTop: 8 },
  link: { minHeight: 44 },
  none: { paddingVertical: 10 },
  food: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    minHeight: 56,
    paddingVertical: 9,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  stats: { marginBottom: 14, marginTop: 8 },
  portionStats: { marginTop: 14 },
  library: { minHeight: 320 },
  gap: { height: 12 },
}));
