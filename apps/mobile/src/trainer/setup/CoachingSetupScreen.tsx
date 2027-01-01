import { useCallback, useEffect, useRef, useState } from "react";
import { Switch, View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import {
  checkinCadenceSchema,
  mealPhotoRequirementSchema,
  STEPS_TARGET_MAX,
  STEPS_TARGET_MIN,
  type CheckinFormTemplateSummary,
  type ClientWorkspace,
  type CoachingConfiguration,
} from "@fitbud/contracts";
import { formatCivilDate, formatPersonName, labelFor } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ChoiceChips } from "../../components/ChoiceChips";
import { ChoiceRow } from "../../components/ChoiceRow";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { LinkButton } from "../../components/LinkButton";
import { ListRow } from "../../components/ListRow";
import { Mast, SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { StateHero } from "../../components/StateHero";
import { NumberRow, StepperRow } from "../../components/StepperRow";
import { Text } from "../../components/Text";
import { localDateInTimezone } from "../../lib/dates";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { useBackRef, type BackRef } from "../../lib/useBackRef";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { useDiscardGuard } from "../clientlog/useDiscardGuard";
import { setupLine } from "../clientStatus/infoModel";
import { SectionLoading } from "../clientStatus/SectionState";
import { readClientIntake } from "../intake/intakeModel";
import {
  changedElsewhere,
  GOAL_DETAIL_MAX,
  GOAL_MAX,
  saveSetup,
  setupForm,
  type SetupForm,
} from "./setupModel";

const STEPS_STEP = 1000;
const FITBUD_FORM = "FitBud check-in";

type Loaded = {
  header: ClientWorkspace["header"];
  /** Published before the setup was done: it goes on the schedule with it. */
  plan: { title: string; from: string } | null;
  saved: CoachingConfiguration | null;
  /** The goal was filled in from the client's answers. */
  goalFromIntake: boolean;
  steps: number | null;
  forms: CheckinFormTemplateSummary[];
};

/** The plan that is running or starts later, and its first day from today on. */
function publishedPlan(workspace: ClientWorkspace): Loaded["plan"] {
  const { plan, version } = workspace.plan;
  if (!plan || !version?.effectiveFrom) return null;
  const zone = workspace.header.traineeTimezone ?? "Asia/Kolkata";
  const today = localDateInTimezone(zone);
  const day = (iso: string) => localDateInTimezone(zone, new Date(iso));
  if (version.effectiveTo && day(version.effectiveTo) < today) return null;
  const from = day(version.effectiveFrom);
  return { title: plan.title, from: from > today ? from : today };
}

/**
 * The first coaching setup: the goal, how much is expected and what to ask for.
 * Finishing it turns coaching on, so a published plan gets its days.
 */
export function CoachingSetupScreen({
  relationshipId,
  displayName,
  backLabel,
  backRef,
  onBack,
  onSaved,
  onBuildPlan,
}: {
  relationshipId: string;
  displayName: string;
  /** Short name of the screen below, for the iOS back label. */
  backLabel?: string | undefined;
  /** Filled with this screen's own way back, for VoiceOver's scrub gesture. */
  backRef?: BackRef | undefined;
  onBack: () => void;
  /** Coaching is on: pages below show an older state. */
  onSaved: () => void;
  /** The next step for a client without a plan. */
  onBuildPlan: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [form, setForm] = useState<SetupForm | null>(null);
  const [steps, setSteps] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [timing, setTiming] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<{ text: string; changed?: boolean } | null>(null);
  const version = useRef(0);
  // One key per saved draft: a retry after a lost answer turns coaching on once.
  const sent = useRef<{ version: number; key: string } | null>(null);
  const lastSent = useRef<SetupForm | null>(null);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const load = useCallback(async () => {
    setFailed(null);
    setError(null);
    try {
      const [workspace, saved, intake, stepsRead, forms] = await Promise.all([
        api.getClientWorkspace(relationshipId),
        api.getCoachingConfiguration(relationshipId, { notFoundAsNull: true }),
        // Without these the setup still works: the goal starts empty, and the
        // steps target and the check-in form keep their usual values.
        readClientIntake(api, relationshipId).catch((err: unknown) => {
          reportError("coaching-setup.intake", err);
          return null;
        }),
        api.getClientSteps(relationshipId, "7d").catch((err: unknown) => {
          reportError("coaching-setup.steps", err);
          return null;
        }),
        api.listCheckinFormTemplates({ limit: 50 }).catch((err: unknown) => {
          reportError("coaching-setup.forms", err);
          return null;
        }),
      ]);
      const next = setupForm(saved, intake?.response ? { ...intake, response: intake.response } : null);
      version.current = saved?.recordVersion ?? 0;
      lastSent.current = null;
      setData({
        header: workspace.header,
        plan: publishedPlan(workspace),
        saved,
        goalFromIntake:
          !saved?.goalShort &&
          !saved?.goalDescription &&
          Boolean(next.goalShort || next.goalDescription),
        steps: stepsRead?.target ?? null,
        forms: forms?.items ?? [],
      });
      setForm(next);
      setSteps(stepsRead?.target ?? null);
      setTouched(false);
      // Finished on web in the meantime: the pages below don't know yet.
      if (saved?.status === "active") onSavedRef.current();
    } catch (err) {
      reportError("coaching-setup.load", err);
      setFailed(userFacingMessage(err, { fallback: "Couldn't load the setup. Try again." }));
    }
  }, [api, relationshipId]);

  useEffect(() => {
    void load();
  }, [load]);

  const { requestBack, dialog } = useDiscardGuard(
    touched && !done,
    onBack,
    // Turning coaching on is not undone by leaving: wait for the answer.
    () => sending,
    {
      title: "Leave the setup?",
      body: "What you changed won’t be saved.",
      keepLabel: "Keep editing",
      discardLabel: "Leave",
    },
  );
  useBackRef(backRef, requestBack);

  const name = formatPersonName(data?.header.traineeDisplayName || displayName);
  const first = name.split(" ")[0] || name;
  const plan = data?.plan ?? null;

  function change(patch: Partial<SetupForm>) {
    setTouched(true);
    setError(null);
    setForm((current) => (current ? { ...current, ...patch } : current));
  }

  async function finish() {
    if (!form || !data || sending) return;
    if (!form.goalShort.trim()) {
      setError({ text: `Add a short goal for ${first} first.` });
      return;
    }
    setSending(true);
    setError(null);
    try {
      const before = lastSent.current;
      lastSent.current = form;
      const saved = await saveSetup(api, relationshipId, form, version.current, before);
      version.current = saved.recordVersion;
      if (steps != null && steps !== data.steps) {
        await api.putClientStepsTarget(relationshipId, steps);
      }
      if (saved.status !== "active") {
        if (sent.current?.version !== saved.recordVersion) {
          sent.current = { version: saved.recordVersion, key: createIdempotencyKey() };
        }
        await api.activateConfiguration(
          relationshipId,
          { expectedVersion: saved.recordVersion },
          sent.current.key,
        );
      }
      onSaved();
      if (plan) setDone(true);
      else onBuildPlan();
    } catch (err) {
      reportError("coaching-setup.finish", err);
      setError(
        changedElsewhere(err)
          ? { text: "A newer version of this setup is already saved.", changed: true }
          : {
              text: userFacingMessage(err, {
                fallback: "Couldn't finish the setup. Try again.",
              }),
            },
      );
    } finally {
      setSending(false);
    }
  }

  const back = <HeaderBack onPress={requestBack} label={backLabel} />;

  if (done || data?.saved?.status === "active") {
    const today = localDateInTimezone(data?.header.traineeTimezone ?? "Asia/Kolkata");
    return (
      <Screen
        v3
        title=""
        showHeader={false}
        chrome="app"
        footer={<Button label="Done" onPress={onBack} />}
      >
        {back}
        <StateHero
          icon="check"
          tone="good"
          title={done ? `${first} is set up` : "Coaching is already set up"}
          body={
            done && plan
              ? plan.from === today
                ? `${plan.title} is on ${first}’s schedule from today.`
                : `${plan.title} starts ${formatCivilDate(plan.from)}.`
              : `${setupLine(data?.saved ?? null)}.`
          }
          style={styles.state}
        />
      </Screen>
    );
  }

  const ownForms = (data?.forms ?? []).filter((item) => item.ownership !== "global");
  const pickedForm = form?.formVersionId ?? null;
  const fitbudForm = (data?.forms ?? []).find((item) => item.ownership === "global");
  const isFitbud = pickedForm == null || pickedForm === fitbudForm?.latestVersionId;
  const formName = isFitbud
    ? FITBUD_FORM
    : (ownForms.find((item) => item.latestVersionId === pickedForm)?.name ??
      "An earlier version of your form");

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={
        form ? (
          <View style={styles.footer}>
            {error ? (
              error.changed ? (
                <Notice
                  icon="alert"
                  tone="attention"
                  text={error.text}
                  actionLabel="Load the latest"
                  onAction={() => {
                    setForm(null);
                    setData(null);
                    void load();
                  }}
                />
              ) : (
                <Text variant="subhead" tone="crit" accessibilityRole="alert">
                  {error.text}
                </Text>
              )
            ) : (
              <Text variant="caption" style={styles.center}>
                {plan
                  ? `${plan.title} goes on ${first}’s schedule once this is done.`
                  : `Nothing is scheduled for ${first} until you publish a plan.`}
              </Text>
            )}
            <Button
              testID="setup-finish"
              label={plan ? "Finish setup" : "Save and build the plan"}
              loading={sending}
              disabled={error?.changed}
              onPress={() => void finish()}
            />
          </View>
        ) : undefined
      }
    >
      <Mast plain title="Coaching setup" subtitle={name} leading={back} />
      {failed && !form ? (
        <StateHero icon="cloudAlert" title="Couldn’t load the setup" body={failed} style={styles.state}>
          <Button
            label="Try again"
            variant="tint"
            onPress={() => void load()}
            style={styles.stateButton}
          />
        </StateHero>
      ) : !form || !data ? (
        <View style={styles.loading}>
          <SectionLoading label="Goal" lines={3} />
          <SectionLoading label="Targets" lines={4} />
        </View>
      ) : (
        <View pointerEvents={sending ? "none" : "auto"}>
          <SectionTitle
            first
            title="Goal"
            right={data.goalFromIntake ? "From the intake" : undefined}
          />
          <Card style={styles.fields}>
            <Field
              label="Short goal"
              hint={`Shown with ${first}’s name in your client list.`}
              placeholder="Lose 6 kg"
              // So a goal longer than the box is wide can be read in full.
              multiline
              numberOfLines={2}
              blurOnSubmit
              value={form.goalShort}
              maxLength={GOAL_MAX}
              onChangeText={(text) => change({ goalShort: text.replace(/\n/g, " ") })}
            />
            <Field
              label="In detail"
              hint="Only you see this."
              multiline
              value={form.goalDescription}
              maxLength={GOAL_DETAIL_MAX}
              onChangeText={(goalDescription) => change({ goalDescription })}
            />
          </Card>

          <SectionTitle title="Targets" style={styles.section} />
          <Card style={styles.rows}>
            <NumberRow
              required
              label="Workouts a week"
              value={form.sessionsPerWeek}
              max={7}
              onChange={(next) => next != null && change({ sessionsPerWeek: next })}
            />
            <NumberRow
              required
              divider
              label="Meals a day"
              value={form.mealsPerDay}
              max={8}
              onChange={(next) => next != null && change({ mealsPerDay: next })}
            />
            {steps != null ? (
              <StepperRow
                divider
                label="Steps a day"
                onLess={steps > STEPS_TARGET_MIN ? () => stepTo(steps - STEPS_STEP) : undefined}
                onMore={steps < STEPS_TARGET_MAX ? () => stepTo(steps + STEPS_STEP) : undefined}
              >
                {steps.toLocaleString("en-IN")}
              </StepperRow>
            ) : null}
          </Card>
          {steps != null ? (
            <Text variant="caption" style={styles.foot}>
              {`Steps count once ${first} connects Apple Health or Health Connect.`}
            </Text>
          ) : null}

          <SectionTitle title="Check-ins" style={styles.section} />
          <Card flush>
            <ChoiceChips
              label="How often"
              options={checkinCadenceSchema.options.map((id) => ({
                id,
                label: labelFor("checkin_cadence", id),
              }))}
              value={[form.cadence]}
              onToggle={(cadence) => change({ cadence })}
              style={styles.chips}
            />
            {ownForms.length > 0 || !isFitbud ? (
              <ListRow
                divider
                icon={(color) => <Glyph name="note" size={18} color={color} />}
                title="Check-in form"
                subtitle={formName}
                onPress={() => setPicking(true)}
              />
            ) : null}
          </Card>

          <SectionTitle title={`Ask ${first} for`} style={styles.section} />
          <Card flush>
            {(
              [
                ["requireBodyWeight", "Body weight"],
                ["requireProgressPhotos", "Progress photos"],
                ["requireSessionRpe", "Effort after each workout (RPE)"],
              ] as const
            ).map(([key, label], index) => (
              <View key={key} style={[styles.toggle, index > 0 ? styles.rule : null]}>
                <Text variant="bodyStrong" style={styles.flex}>
                  {label}
                </Text>
                <Switch
                  accessibilityLabel={label}
                  trackColor={{ true: theme.colors.done, false: theme.colors.fill2 }}
                  thumbColor={theme.colors.white}
                  ios_backgroundColor={theme.colors.fill2}
                  value={form[key]}
                  onValueChange={(value) => change({ [key]: value })}
                />
              </View>
            ))}
            <View style={[styles.photos, styles.rule]}>
              <Text variant="bodyStrong">Meal photos</Text>
              <ChoiceChips
                label="Meal photos"
                options={mealPhotoRequirementSchema.options.map((id) => ({
                  id,
                  label: labelFor("meal_photo_requirement", id),
                }))}
                value={[form.photoRequirement]}
                onToggle={(photoRequirement) => change({ photoRequirement })}
              />
            </View>
          </Card>

          <SectionTitle
            title="Time to log"
            style={styles.section}
            right={
              <LinkButton
                label={timing ? "Close" : "Change"}
                accessibilityLabel={timing ? "Close time to log" : "Change time to log"}
                onPress={() => setTiming(!timing)}
              />
            }
          />
          <Card style={timing ? styles.rows : null}>
            {timing ? (
              <>
                <NumberRow
                  required
                  label="Workouts"
                  detail="Hours after it’s planned"
                  value={form.completionWindowHours}
                  max={72}
                  onChange={(next) => next != null && change({ completionWindowHours: next })}
                />
                <NumberRow
                  required
                  divider
                  label="Meals"
                  detail="Hours after the meal time"
                  value={form.confirmationWindowHours}
                  max={48}
                  onChange={(next) => next != null && change({ confirmationWindowHours: next })}
                />
                <NumberRow
                  required
                  divider
                  label="Check-ins"
                  detail="Hours after they open"
                  value={form.dueWindowHours}
                  max={168}
                  onChange={(next) => next != null && change({ dueWindowHours: next })}
                />
              </>
            ) : (
              <Text variant="body" tone="ink2">
                {`Workouts within ${form.completionWindowHours} h, meals within ${form.confirmationWindowHours} h, check-ins within ${form.dueWindowHours} h.`}
              </Text>
            )}
          </Card>
        </View>
      )}

      <BottomSheet
        visible={picking}
        title="Check-in form"
        subtitle={`What ${first} fills in at each check-in`}
        onDismiss={() => setPicking(false)}
      >
        <View accessibilityRole="radiogroup" accessibilityLabel="Check-in form">
          <ChoiceRow
            label={FITBUD_FORM}
            detail="Measurements, photos, energy and a note"
            selected={isFitbud}
            onPress={() => pick(null)}
          />
          {ownForms.map((item) => (
            <ChoiceRow
              key={item.id}
              divider
              label={item.name}
              detail="Your form"
              selected={item.latestVersionId === pickedForm}
              onPress={() => pick(item.latestVersionId)}
            />
          ))}
        </View>
      </BottomSheet>
      {dialog}
    </Screen>
  );

  function stepTo(next: number) {
    setTouched(true);
    setSteps(Math.min(STEPS_TARGET_MAX, Math.max(STEPS_TARGET_MIN, next)));
  }

  function pick(formVersionId: string | null) {
    change({ formVersionId });
    setPicking(false);
  }
}

const useStyles = createThemedStyles((t) => ({
  flex: { flex: 1 },
  footer: { gap: 9 },
  center: { textAlign: "center" },
  loading: { gap: 14 },
  state: { marginTop: 44 },
  stateButton: { marginTop: 16, minWidth: 180 },
  section: { marginTop: t.layout.section },
  fields: { paddingBottom: 0 },
  foot: { marginTop: 8 },
  rows: { paddingVertical: 4 },
  chips: { paddingHorizontal: t.layout.tileInset, paddingVertical: 13 },
  toggle: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 54,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 9,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  photos: { gap: 10, paddingBottom: 15, paddingHorizontal: t.layout.tileInset, paddingTop: 13 },
}));
