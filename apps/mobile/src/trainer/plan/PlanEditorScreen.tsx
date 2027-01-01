import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  MealPrescription,
  PlanContent,
  WorkoutDay,
  WorkoutExercise,
} from "@fitbud/contracts";
import { formatPersonName, inferPlanTemplateType } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { DayTile } from "../../components/DayTile";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { IconTile } from "../../components/IconTile";
import { LinkButton } from "../../components/LinkButton";
import { SectionTitle } from "../../components/Mast";
import { Screen } from "../../components/Screen";
import { SegmentedControl } from "../../components/SegmentedControl";
import { Snackbar } from "../../components/Snackbar";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { useBackRef, type BackRef } from "../../lib/useBackRef";
import { useHardwareBack } from "../../lib/useHardwareBack";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { DiscardDialog } from "../clientlog/useDiscardGuard";
import { SectionLoading } from "../clientStatus/SectionState";
import { CoachingSetupScreen } from "../setup/CoachingSetupScreen";
import { TemplateSheet, type SheetTemplate } from "../templates/TemplateSheet";
import { ExerciseSheet, type ExerciseTarget } from "./ExerciseSheet";
import { MealSheet } from "./MealSheet";
import {
  openPlan,
  type OpenRequest,
  type EditorFocus,
  type OpenedPlan,
  type PlanEditorTarget,
} from "./openPlan";
import {
  copySession,
  isLastPart,
  newMeal,
  newSession,
  PLAN_LIMITS,
  putExercise,
  putMeal,
  putSession,
  removeExercise,
  removeMeal,
  removeSession,
} from "./planEdit";
import {
  dailyTotalLine,
  planDayRows,
  planMealRows,
  restDaysLine,
  setsLine,
  type PlanDayRow,
} from "./planModel";
import { PublishSheet } from "./PublishSheet";
import { SessionSheet } from "./SessionSheet";
import { usePlanDraft, type SaveState } from "./usePlanDraft";

type Props = {
  target: PlanEditorTarget;
  /** Short name of the screen below, for the iOS back label. */
  backLabel?: string | undefined;
  /** False while another screen is open above this one. */
  active?: boolean;
  onBack: () => void;
  /** A template was given to a client: their draft opens on top. */
  onOpenEditor: (target: PlanEditorTarget) => void;
  /** Filled with this screen's own way back, for VoiceOver's scrub gesture. */
  backRef?: BackRef | undefined;
};

/**
 * Edits a client's draft or a template. Every change is saved to the draft as
 * it is made; the plan the client follows changes only when it is published.
 */
export function PlanEditorScreen(props: Props) {
  const { target, backLabel, active = true, onBack, backRef } = props;
  const styles = useStyles();
  const { api } = useAuth();
  const [opened, setOpened] = useState<OpenedPlan | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Kept for retries: opening twice never makes two drafts.
  const request = useRef<OpenRequest>({ key: createIdempotencyKey() });
  const targetRef = useRef(target);

  useEffect(() => {
    let live = true;
    setFailed(null);
    openPlan(api, targetRef.current, request.current).then(
      (plan) => {
        if (live) setOpened(plan);
      },
      (err: unknown) => {
        reportError("plan-editor.open", err);
        // A definite refusal: the next try is a new request.
        if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
          request.current = { key: createIdempotencyKey() };
        }
        if (live) setFailed(userFacingMessage(err, { fallback: "Couldn't open the plan." }));
      },
    );
    return () => {
      live = false;
    };
  }, [api, attempt]);

  // Until the plan is open, back just goes back; then the editor takes over.
  useBackRef(backRef, onBack, active && !opened);
  if (opened) return <Editor {...props} active={active} opened={opened} />;
  return (
    <Screen v3 title="" showHeader={false} chrome="app">
      <HeaderBack onPress={onBack} label={backLabel} />
      {failed ? (
        <StateHero icon="cloudAlert" title="Couldn’t open the plan" body={failed} style={styles.state}>
          <Button
            label="Try again"
            variant="tint"
            onPress={() => setAttempt((n) => n + 1)}
            style={styles.stateButton}
          />
        </StateHero>
      ) : (
        <View style={styles.loading}>
          <SectionLoading label="Plan" lines={3} />
          <SectionLoading label="Sessions" lines={5} />
        </View>
      )}
    </Screen>
  );
}

function saveLine(state: SaveState, isTemplate: boolean): string {
  switch (state) {
    case "saved":
      return isTemplate ? "Saved" : "Saved to the draft";
    case "waiting":
    case "saving":
      return "Saving…";
    default:
      return "Not saved";
  }
}

type Side = "training" | "nutrition";
type Confirm = "leave" | "remove" | null;

function Editor({
  target,
  backLabel,
  active,
  onBack,
  onOpenEditor,
  backRef,
  opened,
}: Props & { active: boolean; opened: OpenedPlan }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { client, templateId } = opened;
  const isTemplate = client == null;
  const draft = usePlanDraft(opened.draft, opened.store);
  const { title, content } = draft.doc;
  const focus: EditorFocus = (target.owner === "client" ? target.focus : undefined) ?? {};

  const [side, setSide] = useState<Side>(
    focus.side ??
      (focus.mealId || content.workoutDays.length === 0 ? "nutrition" : "training"),
  );
  // A session from an earlier version may be gone: then the week's first opens.
  const [openId, setOpenId] = useState<string | null>(() => {
    const rows = planDayRows(content);
    return (rows.find((row) => row.id === focus.sessionId) ?? rows[0])?.id ?? null;
  });
  const [session, setSession] = useState<{ value: WorkoutDay; isNew: boolean } | null>(null);
  const [exercise, setExercise] = useState<ExerciseTarget | null>(null);
  const [meal, setMeal] = useState<{ value: MealPrescription; isNew: boolean } | null>(() => {
    const found = content.mealPrescriptions.find((item) => item.id === focus.mealId);
    return found ? { value: found, isNew: false } : null;
  });
  const [reviewing, setReviewing] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [using, setUsing] = useState<SheetTemplate | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [leaving, setLeaving] = useState(false);
  const [undo, setUndo] = useState<{ message: string; content: PlanContent } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const gone = useRef(false);
  const publishSent = useRef<{ from: string; key: string } | null>(null);

  const first = client ? formatPersonName(client.name).split(" ")[0] || "the client" : null;
  const stuck = draft.state === "conflict" || draft.state === "closed";

  function edit(next: PlanContent) {
    setUndo(null);
    draft.change({ title, content: next });
  }
  function take(next: PlanContent, message: string) {
    draft.change({ title, content: next });
    setUndo({ message, content });
  }

  async function leave() {
    if (leaving) return;
    if (gone.current || draft.state === "closed") {
      onBack();
      return;
    }
    setLeaving(true);
    if (opened.isNew && !draft.touched()) {
      // Opened and nothing changed: no empty draft is left behind.
      draft.stop();
      await opened.remove().catch((err: unknown) => reportError("plan-editor.tidy", err));
      onBack();
      return;
    }
    const saved = await draft.flush();
    setLeaving(false);
    if (saved) onBack();
    else setConfirm("leave");
  }

  async function removeAll() {
    setConfirm(null);
    setLeaving(true);
    setProblem(null);
    try {
      await opened.remove();
      draft.stop();
      gone.current = true;
      onBack();
    } catch (err) {
      reportError("plan-editor.remove", err);
      setProblem(
        userFacingMessage(err, {
          fallback: isTemplate ? "Couldn't delete the template." : "Couldn't discard the draft.",
        }),
      );
      setLeaving(false);
    }
  }

  async function finish() {
    if (!(await draft.flush())) return;
    if (client) setReviewing(true);
    else if (templateId) {
      setUsing({
        id: templateId,
        title: title.trim(),
        recordVersion: draft.recordVersion(),
        // As it was just saved: which half it holds may have changed here.
        templateType: inferPlanTemplateType(content),
      });
    }
  }

  useHardwareBack(() => {
    if (confirm) setConfirm(null);
    else void leave();
    return true;
  }, active);

  useBackRef(backRef, () => void leave(), active && !settingUp);

  if (settingUp && client) {
    // The plan is out: the editor makes way for what puts it on the schedule.
    return (
      <CoachingSetupScreen
        relationshipId={client.relationshipId}
        displayName={client.name}
        backLabel={backLabel}
        backRef={backRef}
        onBack={onBack}
        onSaved={() => undefined}
        onBuildPlan={onBack}
      />
    );
  }

  const rest = restDaysLine(content);
  const total = dailyTotalLine(content);
  const meals = planMealRows(content);

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={
        <View style={styles.footer}>
          {undo && !stuck ? (
            <Snackbar
              message={undo.message}
              actionLabel="Undo"
              onAction={() => {
                draft.change({ title, content: undo.content });
                setUndo(null);
              }}
              onDismiss={() => setUndo(null)}
            />
          ) : null}
          {client ? (
            <Text variant="caption" style={styles.center}>
              {client.live
                ? "The active plan stays in place until you publish."
                : `${first} sees the plan once you publish it.`}
            </Text>
          ) : null}
          <Button
            label={client ? (client.live ? "Review changes" : "Review and publish") : "Use for a client"}
            disabled={stuck}
            loading={leaving}
            onPress={() => void finish()}
          />
        </View>
      }
    >
      <View style={styles.top}>
        <HeaderBack onPress={() => void leave()} label={backLabel} />
        <LinkButton label="Save & close" disabled={leaving} onPress={() => void leave()} style={styles.link} />
      </View>

      <View style={styles.heading}>
        <Text variant="largeTitle" accessibilityRole="header">
          {client ? (client.live ? "Edit plan" : "New plan") : "Edit template"}
        </Text>
        <Text variant="caption" accessibilityLiveRegion="polite">
          {[client ? formatPersonName(client.name) : null, saveLine(draft.state, isTemplate)]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>

      <SaveProblem
        state={draft.state}
        problem={problem ?? draft.problem}
        isTemplate={isTemplate}
        onRetry={() => {
          setProblem(null);
          void draft.flush();
        }}
        onSettle={(keep) => {
          // Undo would put back a plan from before the other copy.
          setUndo(null);
          void draft.settle(keep);
        }}
        onLeave={onBack}
      />

      <Card style={styles.name}>
        <Text variant="label" tone="brandInk">
          {opened.versionNumber ? `Draft · v${opened.versionNumber}` : "Template"}
        </Text>
        {client?.live ? (
          <Text variant="title">{title}</Text>
        ) : (
          <View style={styles.nameField}>
            <Field
              label="Plan name"
              value={title}
              maxLength={160}
              editable={!stuck}
              onChangeText={(value) => draft.change({ title: value, content }, "typing")}
            />
          </View>
        )}
      </Card>

      <SegmentedControl<Side>
        options={[
          { id: "training", label: "Training" },
          { id: "nutrition", label: "Nutrition" },
        ]}
        value={side}
        onChange={setSide}
      />

      <View style={stuck ? styles.stuck : null} pointerEvents={stuck ? "none" : "auto"}>
        {side === "training" ? (
          <>
            <SectionTitle title="Weekly schedule" right={rest?.replace("Rest days", "Rest")} style={styles.section} />
            {content.workoutDays.length === 0 ? (
              <Card>
                <Text variant="body" tone="ink2">
                  No sessions yet.
                </Text>
              </Card>
            ) : null}
            {planDayRows(content).map((row) => (
              <SessionCard
                key={row.id}
                row={row}
                open={openId === row.id}
                onToggle={() => setOpenId(openId === row.id ? null : row.id)}
                onEdit={() => setSession({ value: row.day, isNew: false })}
                onExercise={(item) => setExercise({ session: row.day, exercise: item })}
              />
            ))}
            {content.workoutDays.length < PLAN_LIMITS.sessions ? (
              <Button
                label="Add session"
                variant="tint"
                icon={<Glyph name="plus" size={18} color={colors.brandInk} />}
                onPress={() => setSession({ value: newSession(content), isNew: true })}
              />
            ) : null}
          </>
        ) : (
          <>
            <SectionTitle title="Daily meals" style={styles.section} />
            <Card flush style={styles.meals}>
              {meals.length === 0 ? (
                <Text variant="body" tone="ink2" style={styles.empty}>
                  No meals yet.
                </Text>
              ) : null}
              {meals.map((row, index) => (
                <EditRow
                  key={row.id}
                  divider={index > 0}
                  lead={<IconTile icon="meal" />}
                  title={row.title}
                  line={[row.days, row.foods].filter(Boolean).join(" · ")}
                  value={row.kcal}
                  onPress={() => setMeal({ value: row.meal, isNew: false })}
                />
              ))}
            </Card>
            {total ? (
              <Text variant="caption" style={styles.total}>
                {total}
              </Text>
            ) : null}
            {content.mealPrescriptions.length < PLAN_LIMITS.meals ? (
              <Button
                label="Add meal"
                variant="tint"
                icon={<Glyph name="plus" size={18} color={colors.brandInk} />}
                onPress={() => setMeal({ value: newMeal(content), isNew: true })}
              />
            ) : null}
          </>
        )}
      </View>

      <LinkButton
        label={isTemplate ? "Delete template" : "Discard draft"}
        danger
        disabled={leaving || draft.state === "closed"}
        onPress={() => setConfirm("remove")}
        style={styles.remove}
      />

      <SessionSheet
        session={session?.value ?? null}
        isNew={session?.isNew ?? false}
        content={content}
        onDismiss={() => setSession(null)}
        onSave={(next) => {
          edit(putSession(content, next));
          setOpenId(next.id);
          setSession(null);
        }}
        onCopy={
          content.workoutDays.length < PLAN_LIMITS.sessions
            ? (value) => {
                const kept = putSession(content, value);
                const copy = copySession(kept, value);
                edit(putSession(kept, copy));
                setOpenId(copy.id);
                setSession(null);
              }
            : undefined
        }
        onRemove={
          isLastPart(content)
            ? undefined
            : (value) => {
                take(removeSession(content, value.id), `${value.name} removed`);
                setSession(null);
              }
        }
      />
      <ExerciseSheet
        target={exercise}
        onDismiss={() => setExercise(null)}
        onSave={(sessionId, value: WorkoutExercise, place) => {
          edit(putExercise(content, sessionId, value, place));
          setExercise(null);
        }}
        onRemove={(sessionId, value) => {
          take(removeExercise(content, sessionId, value.id), `${value.name} removed`);
          setExercise(null);
        }}
      />
      <MealSheet
        meal={meal?.value ?? null}
        isNew={meal?.isNew ?? false}
        content={content}
        onDismiss={() => setMeal(null)}
        onSave={(value) => {
          edit(putMeal(content, value));
          setMeal(null);
        }}
        onRemove={
          isLastPart(content)
            ? undefined
            : (value) => {
                take(removeMeal(content, value.id), `${value.name} removed`);
                setMeal(null);
              }
        }
      />
      {client && reviewing ? (
        <PublishSheet
          visible
          title={title.trim()}
          content={content}
          client={{ ...client, name: formatPersonName(client.name) }}
          sent={publishSent}
          onDismiss={() => setReviewing(false)}
          onPublished={() => {
            draft.stop();
            gone.current = true;
          }}
          onSetUp={() => {
            setReviewing(false);
            setSettingUp(true);
          }}
          onDone={onBack}
        />
      ) : null}
      <TemplateSheet
        open={using ? { template: using, view: "clients" } : null}
        onDismiss={() => setUsing(null)}
        onOpenEditor={onOpenEditor}
      />
      <DiscardDialog
        title={
          confirm === "leave"
            ? "Leave without saving?"
            : isTemplate
              ? "Delete this template?"
              : "Discard this draft?"
        }
        body={
          confirm === "leave"
            ? `Your last changes aren’t saved. ${draft.problem ?? ""}`.trim()
            : isTemplate
              ? "Plans already made from it stay as they are."
              : client?.live
                ? `${first}’s active plan stays as it is.`
                : `${first} hasn’t seen this plan.`
        }
        keepLabel="Keep editing"
        discardLabel={confirm === "leave" ? "Leave" : isTemplate ? "Delete" : "Discard"}
        visible={confirm != null}
        onKeep={() => setConfirm(null)}
        onDiscard={() => {
          if (confirm === "remove") {
            void removeAll();
            return;
          }
          setConfirm(null);
          draft.stop();
          onBack();
        }}
      />
    </Screen>
  );
}

/** Why the last change is not saved, and what to do about it. */
function SaveProblem({
  state,
  problem,
  isTemplate,
  onRetry,
  onSettle,
  onLeave,
}: {
  state: SaveState;
  problem: string | null;
  isTemplate: boolean;
  onRetry: () => void;
  onSettle: (keep: "mine" | "theirs") => void;
  onLeave: () => void;
}) {
  const styles = useStyles();
  const thing = isTemplate ? "template" : "draft";
  if (state === "conflict") {
    return (
      <Card style={styles.problem}>
        <Text variant="bodyStrong" accessibilityRole="alert">
          {`This ${thing} was also changed somewhere else`}
        </Text>
        <Text variant="body" tone="ink2">
          {problem ?? "Choose which copy to keep. The other one is replaced."}
        </Text>
        <View style={styles.choices}>
          <Button label="Keep mine" style={styles.flex} onPress={() => onSettle("mine")} />
          <Button
            label="Use the other"
            variant="tint"
            style={styles.flex}
            onPress={() => onSettle("theirs")}
          />
        </View>
      </Card>
    );
  }
  if (state === "closed") {
    return (
      <Card style={styles.problem}>
        <Text variant="bodyStrong" accessibilityRole="alert">
          {isTemplate
            ? "This template was deleted somewhere else"
            : "This draft was published or discarded somewhere else"}
        </Text>
        <Text variant="body" tone="ink2">
          Your last change wasn’t saved.
        </Text>
        <Button label="Close" variant="tint" onPress={onLeave} />
      </Card>
    );
  }
  if (!problem) return null;
  return (
    <Card style={styles.problem}>
      <Text variant="body" accessibilityRole="alert">
        {problem}
      </Text>
      {state === "failed" ? (
        <Button label="Save again" variant="tint" size="sm" onPress={onRetry} />
      ) : null}
    </Card>
  );
}

function SessionCard({
  row,
  open,
  onToggle,
  onEdit,
  onExercise,
}: {
  row: PlanDayRow;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  /** Null adds one. */
  onExercise: (exercise: WorkoutExercise | null) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const line = [row.line, row.minutes].filter(Boolean).join(" · ");
  return (
    <Card flush style={styles.session}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${row.tile}, ${row.title}, ${line}`}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={onToggle}
        style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
      >
        <DayTile label={row.tile} active={open} />
        <View style={styles.copy}>
          <Text variant="bodyStrong">{row.title}</Text>
          <Text variant="caption">{line}</Text>
        </View>
        <Glyph name={open ? "up" : "down"} size={18} color={colors.ink3} />
      </Pressable>
      {open ? (
        <View>
          {[...row.day.exercises]
            .sort((a, b) => a.order - b.order)
            .map((item) => (
              <EditRow
                key={item.id}
                divider
                title={item.name}
                line={setsLine(item.setTargets)}
                onPress={() => onExercise(item)}
              />
            ))}
          <View style={styles.links}>
            {row.day.exercises.length < PLAN_LIMITS.exercises ? (
              <LinkButton
                label="+ Add exercise"
                accessibilityLabel={`Add exercise to ${row.title}`}
                onPress={() => onExercise(null)}
                style={styles.link}
              />
            ) : (
              <View />
            )}
            <LinkButton
              label="Edit session"
              accessibilityLabel={`Edit session ${row.title}`}
              onPress={onEdit}
              style={styles.link}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

function EditRow({
  lead,
  title,
  line,
  value = null,
  divider,
  onPress,
}: {
  lead?: ReactNode;
  title: string;
  line: string;
  value?: string | null;
  divider: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={["Edit " + title, line, value].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
    >
      {divider ? <View style={styles.rule} /> : null}
      {lead}
      <View style={styles.copy}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" numberOfLines={2}>
          {line}
        </Text>
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <Glyph name="edit" size={17} color={colors.brandInk} />
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  // The field brings its own space below; the card already has some.
  nameField: { marginBottom: -14 },
  state: { marginTop: 60 },
  stateButton: { marginTop: 16, minWidth: 180 },
  loading: { gap: 14, marginTop: 14 },
  top: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  link: { minHeight: 44 },
  heading: { gap: 3, marginBottom: 14, marginTop: 6 },
  problem: { gap: 9, marginBottom: t.layout.block },
  choices: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
  name: { gap: 8, marginBottom: t.layout.block },
  section: { marginTop: t.layout.section },
  stuck: { opacity: 0.5 },
  session: { marginBottom: t.layout.list },
  meals: { marginBottom: t.layout.list },
  empty: { padding: t.layout.tileInset },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 62,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 11,
  },
  rule: {
    backgroundColor: t.colors.line,
    height: 1,
    left: t.layout.tileInset,
    position: "absolute",
    right: t.layout.tileInset,
    top: 0,
  },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  value: { fontSize: 13, fontVariant: ["tabular-nums"], fontWeight: "600", lineHeight: 18 },
  links: {
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginHorizontal: t.layout.tileInset,
    paddingVertical: 4,
  },
  total: { marginBottom: 12 },
  remove: { alignSelf: "center", marginTop: 18, minHeight: 44 },
  footer: { gap: 9 },
  center: { textAlign: "center" },
}));
