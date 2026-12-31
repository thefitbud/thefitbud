import type { StepItem } from "../ui";

/**
 * From the invite to the first plan, in the same words on Add client, the ready invite and
 * the invited client's page (D-WEB-49). A joined client's Overview carries on from step two
 * (StartChecklist), so the names match those too.
 */
export function inviteSteps({
  firstName,
  formName,
  sent,
}: {
  /** "Your client" until a name is typed. */
  firstName: string;
  formName?: string | null;
  /** Once the invite exists: how it reached the client. */
  sent?: { title: string; detail?: string };
}): StepItem[] {
  return [
    {
      key: "invite",
      title: sent?.title ?? "You create the invite",
      detail: sent ? sent.detail : "FitBud emails the link. Send it on WhatsApp too.",
      done: Boolean(sent),
    },
    {
      key: "joined",
      title: `${firstName} joins`,
      detail: "On their phone, from the link.",
      done: false,
    },
    {
      key: "intake",
      title: `${firstName} fills the intake`,
      detail: formName ?? undefined,
      done: false,
    },
    { key: "review", title: "You review the intake", detail: "Goals, health notes and food.", done: false },
    {
      key: "setup",
      title: "You set up coaching",
      detail: "Workouts, meals and check-ins.",
      done: false,
    },
    { key: "plan", title: "You publish a plan", detail: "Reminders start.", done: false },
  ];
}
