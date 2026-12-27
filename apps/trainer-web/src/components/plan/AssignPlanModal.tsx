import { useEffect, useMemo, useRef, useState } from "react";
import type { AssignPlanVersionResponse, PlanContent, DietAdjustmentScope } from "@fitbud/contracts";
import {
  addDaysToLocalDate,
  formatCivilDate,
  formatLocalDate,
  localDateTimeToUtcIso,
  nextCalendarWeekRange,
} from "@fitbud/core";
import { userFacingMessage } from "@fitbud/api-client";
import { stage1Api } from "../../lib/stage1-api";
import { createIdempotencyKey } from "../../lib/idempotency";
import type { PublishIssues } from "../builder/validation";
import { Button, DateInput, ErrorState, Field, Modal, ModalCancel, OfflineBanner, RadioCards } from "../ui";
import { DietScopePicker, type TodayMealsPreview } from "./DietScopePicker";
import { replacementText } from "./replacement";
import "./plan-modals.css";

export type AssignActivePlan = {
  title: string;
  versionNumber: number;
  content: PlanContent;
};

export type AssignPartialInfo = {
  planTitle: string;
  startLocalDate: string;
  traineeName: string;
};

type StartMode = "monday" | "today" | "pick";

const DEFAULT_WEEKS = 8;
const PICK_MAX_DAYS = 28;

function planKindLabel(content: PlanContent): string {
  const workouts = content.workoutDays.length > 0;
  const meals = content.mealPrescriptions.length > 0;
  if (workouts && !meals) return "Workout plan";
  if (meals && !workouts) return "Nutrition plan";
  return "Plan";
}

/** Inclusive last day after `weeks` full Mon–Sun blocks starting on `start`. */
function endAfterWeeks(start: string, weeks: number): string {
  return addDaysToLocalDate(start, weeks * 7 - 1);
}

function startForMode(mode: StartMode, today: string, picked: string): string | null {
  if (mode === "today") return today;
  if (mode === "monday") return nextCalendarWeekRange(today).fromDate;
  return picked || null;
}

export function AssignPlanModal({
  relationshipId,
  planId,
  versionId,
  content,
  planTitle = "Plan",
  traineeName,
  traineeTimezone,
  activePlan,
  nutritionOnly = false,
  issues,
  ended = false,
  online = true,
  /** When true, a successful publish surfaces the reminders partial-failure state (frame 157). */
  forcePartialReminders = false,
  onClose,
  onAssigned,
  onPartialReminders,
}: {
  relationshipId: string;
  planId: string;
  versionId: string;
  content: PlanContent;
  planTitle?: string;
  traineeName: string;
  traineeTimezone: string;
  trainerTimezone?: string | null;
  activePlan: AssignActivePlan | null;
  nutritionOnly?: boolean;
  issues: PublishIssues;
  ended?: boolean;
  online?: boolean;
  forcePartialReminders?: boolean;
  onClose: () => void;
  onAssigned: (result: AssignPlanVersionResponse) => void;
  onPartialReminders?: (info: AssignPartialInfo) => void;
}) {
  const today = useMemo(() => formatLocalDate(new Date(), traineeTimezone), [traineeTimezone]);
  const monday = useMemo(() => nextCalendarWeekRange(today).fromDate, [today]);
  const pickMax = useMemo(() => addDaysToLocalDate(today, PICK_MAX_DAYS), [today]);

  const [startMode, setStartMode] = useState<StartMode>("monday");
  const [pickedDate, setPickedDate] = useState("");
  const [dietScope, setDietScope] = useState<DietAdjustmentScope>("today_onward");
  const [todayMeals, setTodayMeals] = useState<TodayMealsPreview>({ status: "loading" });
  const [todayMealsEpoch, setTodayMealsEpoch] = useState(0);
  const [acting, setActing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const keyRef = useRef<{ signature: string; key: string } | null>(null);

  const effectiveFrom = startForMode(startMode, today, pickedDate);
  const effectiveTo = effectiveFrom ? endAfterWeeks(effectiveFrom, DEFAULT_WEEKS) : "";
  const endsLabel = effectiveFrom
    ? `After ${DEFAULT_WEEKS} weeks · ${formatCivilDate(effectiveTo)}`
    : "Choose a start date first";

  const effectiveFromError =
    startMode === "pick" && !pickedDate
      ? "Choose a start date."
      : effectiveFrom && effectiveFrom < today
        ? "The plan can't start in the past."
        : startMode === "pick" && pickedDate && pickedDate > pickMax
          ? "Pick a date within the next 4 weeks."
          : null;

  const formError = effectiveFromError;
  const blocked = issues.blocking.length > 0 || Boolean(formError) || ended || !online || !effectiveFrom;

  useEffect(() => {
    if (!nutritionOnly) return;
    let cancelled = false;
    setTodayMeals({ status: "loading" });
    stage1Api
      .listMealAssignments(relationshipId, { fromDate: today, toDate: today })
      .then((result) => {
        if (cancelled) return;
        const live = result.items.filter((item) => item.scheduleStatus === "scheduled");
        setTodayMeals({
          status: "ready",
          total: live.length,
          changing: live.filter((item) => item.compliance == null).map((item) => item.mealName),
          protectedMeals: live.filter((item) => item.compliance != null).map((item) => item.mealName),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setTodayMeals({
          status: "error",
          message: userFacingMessage(err, { fallback: "Couldn't load today's meals." }),
          onRetry: () => setTodayMealsEpoch((value) => value + 1),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [nutritionOnly, relationshipId, today, todayMealsEpoch]);

  async function publish(overrideFrom?: string) {
    const from = overrideFrom ?? effectiveFrom;
    if ((!overrideFrom && blocked) || acting || !from) return;
    if (ended || !online || issues.blocking.length > 0) return;
    setActing(true);
    setFailure(null);
    const to = endAfterWeeks(from, DEFAULT_WEEKS);
    const range = { fromDate: from, toDate: addDaysToLocalDate(from, 6) };
    const body = {
      window: 7,
      effectiveFrom: localDateTimeToUtcIso(from, traineeTimezone, 0, 0, 0),
      effectiveTo: localDateTimeToUtcIso(to, traineeTimezone, 23, 59, 59),
      windowFrom: range.fromDate,
      windowTo: range.toDate,
      dietChangeScope: nutritionOnly ? dietScope : undefined,
      notifyClient: true,
      dryRun: false as const,
    };
    const sig = JSON.stringify(body);
    if (!keyRef.current || keyRef.current.signature !== sig) {
      keyRef.current = { signature: sig, key: createIdempotencyKey() };
    }
    try {
      const result = await stage1Api.assignPlanVersion(
        planId,
        versionId,
        body,
        keyRef.current.key,
      );
      if (forcePartialReminders && onPartialReminders) {
        onPartialReminders({
          planTitle,
          startLocalDate: from,
          traineeName,
        });
        return;
      }
      onAssigned(result);
    } catch (err) {
      setFailure(
        userFacingMessage(err, { fallback: "Couldn't create this week's schedule" }),
      );
    } finally {
      setActing(false);
    }
  }

  const halvesText = activePlan
    ? replacementText(
        activePlan.content,
        {
          workouts:
            JSON.stringify(activePlan.content.workoutDays) !==
            JSON.stringify(content.workoutDays),
          meals:
            JSON.stringify(activePlan.content.mealPrescriptions) !==
            JSON.stringify(content.mealPrescriptions),
        },
        {
          workouts: content.workoutDays.length > 0,
          meals: content.mealPrescriptions.length > 0,
        },
      )
    : "";

  const mondayLabel = formatCivilDate(monday);
  const startOptions: Array<{ value: StartMode; title: string; detail: string }> = [
    {
      value: "monday",
      title: `Start ${mondayLabel}`,
      detail: "Next Monday. Reminders start the night before.",
    },
    {
      value: "today",
      title: "Start today",
      detail: "Today's sessions show right away.",
    },
    {
      value: "pick",
      title: "Pick a date",
      detail: "Up to 4 weeks ahead.",
    },
  ];

  // Nutrition-only adjustment: frame 156 diet-scope modal is the primary surface.
  if (nutritionOnly) {
    return (
      <DietScopePicker
        value={dietScope}
        onChange={setDietScope}
        preview={todayMeals}
        today={today}
        changeSummary={`${planTitle} · Nutrition adjustment for ${traineeName}`}
        acting={acting}
        error={failure}
        onCancel={onClose}
        onApply={() => void publish(today)}
      />
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Publish & schedule"
      subtitle={`${planTitle} · ${planKindLabel(content)} for ${traineeName}`}
      busy={acting}
      testId="screen-TW-16"
      footer={
        <>
          <ModalCancel />
          <Button disabled={blocked || acting} onClick={() => void publish()}>
            {acting ? "Publishing…" : "Publish"}
          </Button>
        </>
      }
    >
      <div className="ui-form">
        {ended ? (
          <ErrorState>Coaching has ended. This plan can&apos;t be published.</ErrorState>
        ) : null}
        {!online ? <OfflineBanner>You&apos;re offline. Reconnect to publish.</OfflineBanner> : null}
        {issues.blocking.length > 0 || issues.notes.length > 0 ? (
          <section
            className="publish-issues"
            aria-label="Before you publish"
            data-testid="publish-issues"
          >
            {issues.blocking.length > 0 ? (
              <ul className="publish-blocking">
                {issues.blocking.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : null}
            {issues.notes.length > 0 ? (
              <ul className="publish-notes">
                {issues.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <RadioCards
          aria-label="Start date"
          value={startMode}
          onChange={setStartMode}
          disabled={acting}
          options={startOptions}
        />

        {startMode === "pick" ? (
          <Field
            id="assign-pick-date"
            label="Start date"
            error={pickedDate ? effectiveFromError : null}
          >
            <DateInput
              value={pickedDate}
              min={today}
              max={pickMax}
              disabled={acting}
              onChange={setPickedDate}
            />
          </Field>
        ) : effectiveFromError ? (
          <ErrorState>{effectiveFromError}</ErrorState>
        ) : null}

        <p className="publish-ends">
          <span>Ends</span>
          <b data-testid="assign-ends">{endsLabel}</b>
        </p>

        {activePlan ? (
          <p className="publish-note" role="status" data-testid="assign-replace">
            From {effectiveFrom ? formatCivilDate(effectiveFrom) : "the start date"}, this replaces{" "}
            <b>
              {activePlan.title} v{activePlan.versionNumber}
            </b>
            . {halvesText} Anything already logged stays as it is.
          </p>
        ) : null}

        {failure ? (
          <ErrorState retryLabel="Retry" onRetry={() => void publish()}>
            {failure}
          </ErrorState>
        ) : null}
      </div>
    </Modal>
  );
}
