import type { MealAssignment } from "@fitbud/contracts";
import { Link, useOutletContext, useParams } from "react-router-dom";
import {
  formatInstant,
  formatKcal,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import { coachEntryTag, isWithinWindow } from "../../pages/log-entry/logEntryModel";
import type { WorkspaceOutletContext } from "../../pages/workspaceContext";
import { LinkedMedia } from "../LinkedMedia";
import { Button } from "../Button";
import { WhatsAppGlyph } from "../WhatsAppGlyph";
import { clientWhatsappHref } from "../../lib/whatsapp";
import { FeedbackForm } from "./feedback";
import { activityMealChipLabel, clientEditLines, planEnergyKcal, windowLine } from "./activityUtils";
import "./activity.css";

export function MealPanel({
  assignment,
  clientTimezone,
  onAddToLibrary,
}: {
  assignment: MealAssignment;
  clientTimezone: string;
  onAddToLibrary?: (name: string) => void;
}) {
  const compliance = assignment.compliance;
  const { relationshipId = assignment.coachingRelationshipId } = useParams();
  const outlet = useOutletContext<WorkspaceOutletContext | undefined>();
  const ended = outlet?.ended ?? false;
  const header = outlet?.workspace?.header;
  const clientName = header?.traineeDisplayName ?? "Client";
  const clientWa = header?.clientWhatsappE164 ?? null;
  const today = formatLocalDate(new Date(), clientTimezone);
  const tag = compliance ? coachEntryTag(compliance, clientTimezone) : null;
  const clientEdit = clientEditLines(compliance, clientName, clientTimezone);
  // Ended clients are read-only; a trainer logs or edits a meal dated within 7 days (R2).
  const canLogOrEdit =
    !ended &&
    assignment.scheduleStatus === "scheduled" &&
    isWithinWindow(assignment.localDate, today);
  const plannedItems = assignment.prescription.items ?? [];
  const loggedItems = compliance?.loggedItems ?? [];
  const loggedTotals = compliance?.loggedTotals;
  const planKcal = planEnergyKcal(plannedItems);
  const energyDelta =
    loggedTotals?.energyKcal != null ? loggedTotals.energyKcal - planKcal : null;
  const stateLabel =
    activityMealChipLabel(assignment.status) ??
    labelFor("meal_assignment_status", assignment.status);
  const toneClass =
    assignment.status === "confirmed" || assignment.status === "logged_later"
      ? "activity-status-positive"
      : assignment.status === "modified"
        ? "activity-status-info"
        : assignment.status === "overdue" || assignment.status === "pending"
          ? "activity-status-attention"
          : "activity-status-neutral";

  const waHref = clientWhatsappHref({
    phoneE164: clientWa,
    name: clientName,
  });
  const firstName = clientName.trim().split(/\s+/)[0] || "Client";

  const window = compliance?.loggedAt
    ? `Logged ${formatInstant(compliance.loggedAt, clientTimezone)}`
    : windowLine(assignment.windowEndsAt, clientTimezone);

  return (
    <div className="activity-panel" data-testid="meal-panel">
      <div className="act-panel-top">
        <span className={`activity-status ${toneClass}`}>{stateLabel}</span>
        <span className="muted">{window}</span>
      </div>

      {tag ? (
        <p className="activity-panel-tag" data-testid="meal-coach-tag">
          <strong>{tag}</strong>
        </p>
      ) : null}
      {clientEdit ? (
        <p className="activity-panel-tag" data-testid="meal-client-edit">
          <strong>{clientEdit.by}</strong>
          {clientEdit.was ? (
            <>
              <br />
              <span className="muted">{clientEdit.was}</span>
            </>
          ) : null}
        </p>
      ) : null}

      <div className="act-compare">
        <section aria-labelledby="meal-planned-heading">
          <h3 id="meal-planned-heading">Planned</h3>
          <p className="act-compare-kcal">{planKcal > 0 ? formatKcal(planKcal) : "—"}</p>
          <ul>
            {plannedItems.map((item, index) => (
              <li key={`planned-${index}`}>
                <b>{"name" in item && typeof item.name === "string" ? item.name : "Food"}</b>
                {"portionLabel" in item && typeof item.portionLabel === "string" ? (
                  <span>{item.portionLabel}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
        <section className="is-logged" aria-labelledby="meal-actual-heading">
          <h3 id="meal-actual-heading">Logged</h3>
          <p className="act-compare-kcal">
            {loggedTotals?.energyKcal != null ? formatKcal(loggedTotals.energyKcal) : "—"}
          </p>
          {loggedItems.length > 0 ? (
            <ul>
              {loggedItems.map((row, index) => (
                <li key={`${row.name}-${index}`}>
                  <b>{row.name}</b>
                  {row.servingLabel ? <span>{row.servingLabel}</span> : null}
                  {row.custom ? (
                    <span className="activity-custom-food">Custom · not in library</span>
                  ) : null}
                  {row.custom && onAddToLibrary ? (
                    <Button
                      type="button"
                      variant="tinted"
                      className="button-sm"
                      onClick={() => onAddToLibrary(row.name)}
                    >
                      Add to my food library
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              {!compliance
                ? "Not logged yet."
                : compliance.outcome === "skipped"
                  ? "Skipped"
                  : "No itemised log."}
            </p>
          )}
        </section>
        {energyDelta != null && energyDelta !== 0 ? (
          <p className="act-compare-diff">
            {formatKcal(Math.abs(energyDelta))} {energyDelta > 0 ? "more" : "less"} than planned
          </p>
        ) : null}
      </div>

      {compliance?.notes?.trim() ? (
        <div className="act-words">
          <h3>{firstName}&apos;s note</h3>
          <blockquote>{compliance.notes.trim()}</blockquote>
        </div>
      ) : null}

      {compliance?.mediaAssetId ? (
        <LinkedMedia
          mediaAssetId={compliance.mediaAssetId}
          label={`${assignment.mealName} photo`}
        />
      ) : null}

      {compliance && !ended ? (
        <FeedbackForm
          key={assignment.id}
          relationshipId={relationshipId}
          about={{ subjectType: "meal", subjectId: assignment.id, label: assignment.mealName }}
        />
      ) : null}

      {!ended ? (
        <div className="activity-panel-actions">
          {canLogOrEdit ? (
            <Link
              className="ui-btn ui-btn-secondary le-entry-link"
              to={`/clients/${relationshipId}/log-entry/meal/${assignment.id}`}
            >
              {compliance ? "Edit meal" : "Log meal"}
            </Link>
          ) : null}
          <Link className="ui-btn ui-btn-secondary" to={`/clients/${relationshipId}/overview?note=1`}>
            Add note
          </Link>
          {waHref ? (
            <a className="ui-btn ui-btn-secondary" href={waHref} target="_blank" rel="noreferrer">
              <WhatsAppGlyph />
              Message on WhatsApp
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
