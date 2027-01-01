import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import { useDiscardGuard } from "../useDiscardGuard";
import type { MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName, labelFor } from "@fitbud/core";
import { useAuth } from "../../../auth/AuthProvider";
import { Button } from "../../../components/Button";
import { Field } from "../../../components/Field";
import { ListSkeleton } from "../../../components/ListSkeleton";
import { SectionTitle } from "../../../components/Mast";
import { Screen } from "../../../components/Screen";
import { Text } from "../../../components/Text";
import { localDateInTimezone } from "../../../lib/dates";
import { reportError } from "../../../lib/reportError";
import { createThemedStyles } from "../../../providers/ThemeProvider";
import { FoodSearchScreen } from "../../../trainee/FoodSearchScreen";
import { SomethingDifferentSheet } from "../../../trainee/SomethingDifferentSheet";
import { MealLogBody } from "../../diet/MealLogBody";
import { dateStrip } from "../model";
import {
  DateStrip,
  EndedView,
  ErrorBox,
  LogHeader,
  LogScope,
  MessageCard,
  Pill,
  ReloadButton,
  SaveButton,
  useLogSave,
} from "./LogShell";
import {
  NOTE_MAX,
  OUTCOMES,
  authorshipLabel,
  buildCoachDeviateBody,
  buildMealBody,
  isChanged,
  isComplete,
  isFoodListEntry,
  mealsOn,
  putCoachMeal,
  setOutcome,
  startDraft,
  type CoachDeviateBody,
  type MealDraft,
} from "./model";

type Props = {
  relationshipId: string;
  displayName: string;
  /** Ended clients are read-only (frame d5). */
  ended: boolean;
  /** The client's calendar decides "today" and the 7-day window. */
  clientZone: string;
  onBack: () => void;
  /** Called after a save, with the toast text. */
  onSaved: (message: string) => void;
};

type DifferentView = "closed" | "menu" | "food_search";

export function ClientLogMealScreen(props: Props) {
  return (
    <LogScope>
      <MealLog {...props} />
    </LogScope>
  );
}

function MealLog({ relationshipId, displayName, ended, clientZone, onBack, onSaved }: Props) {
  const { api } = useAuth();
  const styles = useStyles();
  const name = formatPersonName(displayName);
  const first = name.split(" ")[0] || name;
  const today = localDateInTimezone(clientZone);
  const strip = useMemo(() => dateStrip(today), [today]);
  const [date, setDate] = useState(today);
  const [meals, setMeals] = useState<MealAssignment[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MealDraft>(startDraft(null));
  const [different, setDifferent] = useState<DifferentView>("closed");
  const { save, setSave, newEntry, run, idempotencyKey, rotateKeyAfterClientError } =
    useLogSave("client-log.meal");

  const load = useCallback(async () => {
    setLoadFailed(false);
    setMeals(null);
    try {
      const page = await api.listMealAssignments(relationshipId, { fromDate: date, toDate: date });
      setMeals(page.items);
    } catch (err) {
      reportError("client-log.meals", err);
      setLoadFailed(true);
    }
  }, [api, relationshipId, date]);

  useEffect(() => {
    if (!ended) void load();
  }, [ended, load]);

  const offered = useMemo(() => mealsOn(meals ?? [], date), [meals, date]);
  const meal = offered.find((m) => m.id === pickedId) ?? offered[0] ?? null;
  const existing = meal?.compliance ?? null;
  const foodList = isFoodListEntry(existing);

  // A different meal or version is a different logical entry: reset the draft and the
  // idempotency key during render, so no click can land between a render and a reset.
  const formKey = `${meal?.id ?? "none"}:${existing?.recordVersion ?? "new"}`;
  const [seenKey, setSeenKey] = useState(formKey);
  if (seenKey !== formKey) {
    setSeenKey(formKey);
    setDraft(startDraft(existing));
    setDifferent("closed");
    newEntry();
  }

  function change(next: MealDraft) {
    setDraft(next);
    if (save.state === "failed" && !save.stale) setSave({ state: "idle" });
  }

  function pickOutcome(outcome: (typeof OUTCOMES)[number]) {
    const next = setOutcome(draft, outcome);
    change(next);
    // Z12-52: Modified opens TR-08a; each option has its own editor.
    if (outcome === "modified" && !foodList) {
      setDifferent("menu");
    } else {
      setDifferent("closed");
    }
  }

  const canSave =
    meal != null &&
    save.state !== "saving" &&
    draft.outcome !== "modified" &&
    isComplete(draft) &&
    isChanged(draft, existing) &&
    !(save.state === "failed" && save.stale);

  // Trainee food-list entries: only the note is editable (D-W6-40).
  const canSaveFoodListNote =
    meal != null &&
    foodList &&
    save.state !== "saving" &&
    draft.outcome === "modified" &&
    draft.deviationKind === "logged_foods" &&
    isChanged(draft, existing) &&
    !(save.state === "failed" && save.stale);

  async function doSave() {
    if (!meal || !(canSave || canSaveFoodListNote)) return;
    await run(async (key) => {
      await putCoachMeal(api, meal.id, date, buildMealBody(draft, existing), key);
      return existing ? "Edited by you" : "Logged by you";
    }, onSaved);
  }

  async function saveCoachDeviate(body: CoachDeviateBody) {
    if (!meal) return;
    // Reuse the entry key so a retry after network/5xx replays the same write (Bugbot).
    try {
      await putCoachMeal(
        api,
        meal.id,
        date,
        buildCoachDeviateBody(body, existing),
        idempotencyKey(),
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        rotateKeyAfterClientError();
      }
      throw err;
    }
  }

  function afterDifferentSaved() {
    setDifferent("closed");
    onSaved(existing ? "Edited by you" : "Logged by you");
  }

  const dirty =
    save.state !== "saving" && JSON.stringify(draft) !== JSON.stringify(startDraft(existing));
  const { requestBack, dialog } = useDiscardGuard(dirty, onBack, () => {
    // Inner views step out one at a time, as their own Back does.
    if (different === "food_search") {
      setDifferent("menu");
      return true;
    }
    if (different === "menu") {
      setDifferent("closed");
      return true;
    }
    return false;
  });
  const header = <LogHeader title="Log meal" name={name} ended={ended} onBack={requestBack} />;
  if (ended) {
    return (
      <Screen v3 title="" showHeader={false} chrome="app">
        <EndedView header={header} first={first} noun="meals" onBack={onBack} />
      </Screen>
    );
  }

  // Full-screen TR-26a when the coach picks "Log it myself".
  if (different === "food_search" && meal) {
    return (
      <FoodSearchScreen
        assignment={meal}
        relationshipId={relationshipId}
        authorMode="coach"
        clientName={name}
        onBack={() => setDifferent("menu")}
        onSaved={afterDifferentSaved}
        onCoachSave={saveCoachDeviate}
      />
    );
  }

  // TR-08a / TR-08b / TR-08c for in-person Something different (Z12-52).
  if (different === "menu" && meal) {
    return (
      <SomethingDifferentSheet
        assignment={meal}
        relationshipId={relationshipId}
        variant="screen"
        authorMode="coach"
        clientName={name}
        coachName={name}
        onCancel={() => setDifferent("closed")}
        onDone={afterDifferentSaved}
        onOpenFoodSearch={() => setDifferent("food_search")}
        onCoachSave={saveCoachDeviate}
      />
    );
  }

  const authorship = authorshipLabel(existing);
  const footer = meal ? (
    <SaveButton
      save={save}
      canSave={canSave || canSaveFoodListNote}
      idleLabel={existing ? "Save changes" : "Save meal"}
      onPress={() => void doSave()}
    />
  ) : undefined;

  return (
    <Screen v3 title="" showHeader={false} chrome="app" footer={footer}>
      {header}
      {dialog}
      {save.state === "failed" ? <ErrorBox message={save.message} /> : null}
      <DateStrip
        strip={strip}
        date={date}
        zone={clientZone}
        noun="meals"
        onPick={(d) => {
          setDate(d);
          setPickedId(null);
          setDifferent("closed");
        }}
      />
      <SectionTitle title="Meal" style={styles.section} />
      {loadFailed ? (
        <MessageCard title="Couldn’t load the meals">
          <Button label="Try again" variant="tint" onPress={() => void load()} />
        </MessageCard>
      ) : meals == null ? (
        <ListSkeleton label="Loading the meals" rows={2} />
      ) : offered.length === 0 ? (
        <MessageCard
          title={`Nothing planned on ${formatCivilDate(date)}`}
          body="There is no meal to log on this day."
        />
      ) : (
        <>
          <View style={styles.pills}>
            {offered.map((m) => (
              <Pill
                key={m.id}
                label={m.mealName}
                selected={m.id === meal?.id}
                onPress={() => {
                  setPickedId(m.id);
                  setDifferent("closed");
                }}
              />
            ))}
          </View>
          {meal ? (
            <View style={styles.card}>
              <View>
                <Text variant="title">{meal.mealName}</Text>
                <Text variant="caption">
                  Planned for {formatCivilDate(meal.localDate)}
                  {existing ? ` · ${labelFor("meal_compliance_outcome", existing.outcome)}` : ""}
                  {authorship ? ` · ${authorship}` : ""}
                </Text>
              </View>
              {/* A note the coach wrote is in the Note field, never shown as the client's words. */}
              <MealLogBody
                meal={authorship ? withoutNote(meal) : meal}
                displayName={name}
                first={first}
                zone={clientZone}
              />
            </View>
          ) : null}
          <SectionTitle title="Outcome" style={styles.section} />
          <View style={styles.pills}>
            {OUTCOMES.map((o) => (
              <Pill
                key={o}
                label={labelFor("meal_compliance_outcome", o)}
                selected={draft.outcome === o}
                disabled={foodList}
                dimmed={foodList && o !== "modified"}
                onPress={() => pickOutcome(o)}
              />
            ))}
          </View>
          {draft.outcome === "modified" && foodList ? (
            <Text variant="subhead" style={styles.line}>
              {first} logged the foods for this meal, so only the note can be changed.
            </Text>
          ) : null}
          {draft.outcome === "modified" && !foodList ? (
            <Button
              label="Something different"
              variant="tint"
              onPress={() => setDifferent("menu")}
              style={styles.line}
            />
          ) : null}
          {draft.outcome !== "modified" || foodList ? (
            <View style={styles.note}>
              <Field
                label="Note"
                value={draft.notes}
                onChangeText={(notes) => change({ ...draft, notes })}
                maxLength={NOTE_MAX}
                multiline
              />
            </View>
          ) : null}
        </>
      )}
      {save.state === "failed" && save.stale ? (
        <ReloadButton
          onPress={() => {
            setSave({ state: "idle" });
            void load();
          }}
        />
      ) : null}
    </Screen>
  );
}

function withoutNote(meal: MealAssignment): MealAssignment {
  return meal.compliance ? { ...meal, compliance: { ...meal.compliance, notes: null } } : meal;
}

const useStyles = createThemedStyles((t) => ({
  section: { marginTop: t.layout.section },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  card: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    gap: 13,
    padding: t.spacing.lg,
  },
  line: { marginTop: 4 },
  note: { marginTop: 14 },
}));
