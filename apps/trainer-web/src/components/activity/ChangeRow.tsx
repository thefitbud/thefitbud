import { Link } from "react-router-dom";
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatCivilDate, formatKcal, mealRemovedActivityLine } from "@fitbud/core";
import {
  CalendarX2,
  Dumbbell,
  MessageSquare,
  Pencil,
  Trash2,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Button } from "../ui";
import { formatActivityTime } from "./activityUtils";
import {
  ChangeFeedbackForm,
  FeedbackButton,
  FeedbackSent,
  useChangeFeedback,
} from "./feedback";

type Props = {
  event: ActivityFeedEvent;
  relationshipId: string;
  clientName: string | null;
  clientTimezone: string;
  trainerTimezone: string;
  /** Ended clients are read-only: no feedback and no plan changes. */
  readOnly?: boolean;
  onViewWorkout: (assignmentId: string) => void;
  onViewMeal: (assignmentId: string) => void;
};

type Shape = {
  icon: LucideIcon;
  title: string;
  detail: string | null;
  /** The client's own words, shown as a quotation. */
  quote?: string | null;
  feedbackAbout: { subjectType: string; subjectId: string; label: string } | null;
  adjustDayId?: string;
  viewWorkoutId?: string;
  viewMealId?: string;
  viewLogHref?: string;
};

/** What a non-set change reads as, and the actions that belong to it. */
function shapeOf(event: ActivityFeedEvent, relationshipId: string, clientName: string | null): Shape | null {
  const workout = event.workout;
  const meal = event.meal;
  switch (event.type) {
    case "workout_skipped":
    case "workout_missed":
      if (!workout) return null;
      return {
        icon: event.type === "workout_missed" ? CalendarX2 : Dumbbell,
        title: event.summary,
        detail:
          event.type === "workout_missed"
            ? `Planned ${formatCivilDate(workout.localDate)} · nothing logged`
            : `Planned ${formatCivilDate(workout.localDate)}`,
        feedbackAbout: {
          subjectType: "workout_session",
          subjectId: workout.assignmentId,
          label: workout.workoutName,
        },
        adjustDayId: workout.workoutDayId,
        viewWorkoutId: workout.assignmentId,
      };
    case "workout_note":
      if (!workout) return null;
      return {
        icon: MessageSquare,
        title: `Note on ${workout.workoutName}`,
        detail: formatCivilDate(workout.localDate),
        quote: workout.note ?? null,
        feedbackAbout: {
          subjectType: "workout_session",
          subjectId: workout.assignmentId,
          label: workout.workoutName,
        },
        viewWorkoutId: workout.assignmentId,
      };
    case "meal_changed":
      if (!meal) return null;
      return {
        icon: UtensilsCrossed,
        title: event.summary,
        detail: [
          formatCivilDate(meal.localDate),
          event.kcal != null ? `${formatKcal(event.kcal)} logged` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        feedbackAbout: {
          subjectType: "meal",
          subjectId: meal.assignmentId,
          label: meal.mealName,
        },
        viewMealId: meal.assignmentId,
      };
    case "client_removed":
      return {
        icon: Trash2,
        title: mealRemovedActivityLine({
          clientName,
          summary: event.summary,
          mealDate: event.mealDate ?? null,
          previousKcal: event.previousKcal ?? null,
          previousAteOut: event.previousAteOut,
        }),
        detail: null,
        feedbackAbout: null,
      };
    case "client_edited":
      return {
        icon: Pencil,
        title: event.summary,
        detail: [
          event.mealDate ? formatCivilDate(event.mealDate) : null,
          event.previousKcal != null ? `was ${formatKcal(event.previousKcal)}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        feedbackAbout: null,
        viewLogHref:
          event.mealDate && event.entryId
            ? `/clients/${relationshipId}/activity?type=meal&date=${event.mealDate}&entry=${event.entryId}`
            : undefined,
      };
    default:
      return null;
  }
}

/**
 * One change that is not a set: a skipped or missed session, a workout note, a
 * meal logged differently or skipped, a meal edit or removal. Reading or
 * replying changes nothing; the entry stays in the list.
 */
export function ChangeRow({
  event,
  relationshipId,
  clientName,
  clientTimezone,
  trainerTimezone,
  readOnly = false,
  onViewWorkout,
  onViewMeal,
}: Props) {
  const shape = shapeOf(event, relationshipId, clientName);
  const feedback = useChangeFeedback({
    relationshipId,
    subjectType: shape?.feedbackAbout?.subjectType ?? "none",
    subjectId: shape?.feedbackAbout?.subjectId ?? event.id,
  });
  if (!shape) return null;
  const time = formatActivityTime(event.occurredAt, clientTimezone, trainerTimezone);
  const Icon = shape.icon;
  const meal = event.meal != null || event.type === "client_edited" || event.type === "client_removed";
  const workout = event.workout != null;
  return (
    <li className="activity-feed-row" data-testid="activity-change-row" data-change-type={event.type}>
      <time className="activity-feed-time" dateTime={event.occurredAt} title={time.title}>
        {time.label}
      </time>
      <span className={`activity-tile ${meal ? "is-meal" : workout ? "is-workout" : "is-neutral"}`} aria-hidden="true">
        <Icon size={20} strokeWidth={1.75} />
      </span>
      <div className="activity-feed-main">
        <p className="activity-feed-title">{shape.title}</p>
        {shape.detail ? <p className="activity-feed-detail">{shape.detail}</p> : null}
        {shape.quote ? (
          <blockquote className="activity-feed-quote">{shape.quote}</blockquote>
        ) : null}
        <FeedbackSent feedback={feedback} />
        {shape.feedbackAbout ? (
          <ChangeFeedbackForm feedback={feedback} label={shape.feedbackAbout.label} />
        ) : null}
      </div>
      <div className="activity-feed-trail">
        {!readOnly && shape.feedbackAbout ? <FeedbackButton feedback={feedback} /> : null}
        {!readOnly && shape.adjustDayId ? (
          <Link
            className="button-secondary"
            to={`/clients/${relationshipId}/plan?adjust=${encodeURIComponent(shape.adjustDayId)}`}
          >
            Adjust plan
          </Link>
        ) : null}
        {shape.viewWorkoutId ? (
          <Button
            type="button"
            variant="secondary"
            aria-label={`View workout: ${event.workout?.workoutName ?? ""}`}
            onClick={() => onViewWorkout(shape.viewWorkoutId!)}
          >
            View workout
          </Button>
        ) : null}
        {shape.viewMealId ? (
          <Button
            type="button"
            variant="secondary"
            aria-label={`View meal: ${event.meal?.mealName ?? ""}`}
            onClick={() => onViewMeal(shape.viewMealId!)}
          >
            View meal
          </Button>
        ) : null}
        {shape.viewLogHref ? (
          <Link className="button-secondary" to={shape.viewLogHref}>
            View log
          </Link>
        ) : null}
      </div>
    </li>
  );
}
