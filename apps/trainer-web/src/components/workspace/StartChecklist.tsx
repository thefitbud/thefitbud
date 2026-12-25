import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import type { ClientWorkspace } from "@fitbud/contracts";
import "./StartChecklist.css";

type StepState = "done" | "now" | "later";

type Step = {
  key: string;
  title: string;
  detail: string;
  done: boolean;
  /** Offered while this is the current step. */
  action?: { label: string; to: string };
};

/** True until this client has an active setup and a published plan. */
export function isGettingStarted(workspace: ClientWorkspace): boolean {
  const { onboardingStatus } = workspace.header;
  if (onboardingStatus === "ended") return false;
  return stepsFor(workspace, "").some((step) => !step.done);
}

function stepsFor(workspace: ClientWorkspace, base: string): Step[] {
  const status = workspace.header.onboardingStatus;
  const firstName =
    workspace.header.traineeDisplayName.split(" ")[0] || "Your client";
  const submitted = status !== "invited" && status !== "onboarding_pending";
  const reviewed = status === "coaching_ready" || status === "active";
  return [
    {
      key: "joined",
      title: `${firstName} joined FitBud`,
      detail: "Invite accepted.",
      done: status !== "invited",
    },
    {
      key: "intake",
      title: `${firstName} fills the intake`,
      detail: submitted
        ? "Answers received."
        : "Waiting for their answers. You can see what they were asked.",
      done: submitted,
      action: { label: "Open intake", to: `${base}/onboarding` },
    },
    {
      key: "review",
      title: "You review the intake",
      detail: "Check goals, health notes and food before you set targets.",
      done: reviewed,
      action: { label: "Review intake", to: `${base}/onboarding` },
    },
    {
      key: "setup",
      title: "You set up coaching",
      detail: "Workouts a week, meals a day, check-ins and reminders.",
      done:
        status === "active" ||
        workspace.configuration.configuration?.status === "active",
      action: { label: "Set up coaching", to: `${base}/settings#coaching` },
    },
    {
      key: "plan",
      title: "You publish a plan",
      detail: `${firstName} sees it in the app and reminders start.`,
      done: workspace.plan.version != null,
      action: { label: "Build the plan", to: `${base}/plan` },
    },
  ];
}

/** What is left before coaching starts, with one button for the next step. */
export function StartChecklist({
  workspace,
  relationshipId,
}: {
  workspace: ClientWorkspace;
  relationshipId: string;
}) {
  const steps = stepsFor(workspace, `/clients/${relationshipId}`);
  const current = steps.findIndex((step) => !step.done);
  const doneCount = steps.filter((step) => step.done).length;
  return (
    <section
      className="ov-card start-list"
      aria-labelledby="start-list-title"
      data-testid="start-checklist"
    >
      <div className="ov-card-h">
        <h2 className="t-h3" id="start-list-title">
          Getting started
        </h2>
        <span className="start-list-count">
          {doneCount} of {steps.length} done
        </span>
      </div>
      <ol>
        {steps.map((step, index) => {
          const state: StepState = step.done
            ? "done"
            : index === current
              ? "now"
              : "later";
          return (
            <li
              key={step.key}
              className={`is-${state}`}
              aria-current={state === "now" ? "step" : undefined}
            >
              <span className="start-list-mark" aria-hidden="true">
                {step.done ? <Check size={14} strokeWidth={2.5} /> : index + 1}
              </span>
              <div>
                <p className="start-list-title">
                  {step.title}
                  {step.done ? <span className="sr-only"> (done)</span> : null}
                </p>
                {state === "later" ? null : (
                  <p className="start-list-detail">{step.detail}</p>
                )}
              </div>
              {state === "now" && step.action ? (
                <Link className="ui-btn ui-btn-secondary" to={step.action.to}>
                  {step.action.label}
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
