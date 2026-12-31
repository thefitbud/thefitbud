import { Link } from "react-router-dom";
import type { ClientWorkspace } from "@fitbud/contracts";
import { Card } from "../card/Card";
import { Steps } from "../ui";
import "./StartChecklist.css";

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
  const doneCount = steps.filter((step) => step.done).length;
  const current = steps.findIndex((step) => !step.done);
  return (
    <Card
      className="start-list"
      title="Getting started"
      sub={`${doneCount} of ${steps.length} done`}
      testId="start-checklist"
    >
      <Steps
        label="Getting started"
        steps={steps.map((step, index) => ({
          key: step.key,
          title: step.title,
          // Later steps are only named: what matters now is the one step in front.
          detail: index <= current || step.done ? step.detail : undefined,
          done: step.done,
          action: step.action ? (
            <Link className="ui-btn ui-btn-secondary" to={step.action.to}>
              {step.action.label}
            </Link>
          ) : null,
        }))}
      />
    </Card>
  );
}
