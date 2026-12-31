import { useState } from "react";
import type { CreateInvitationResponse } from "@fitbud/contracts";
import { formatCivilDate, formatClockTime, formatLocalDate, formatPersonName } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { BackLink } from "../components/BackLink";
import {
  AddClientForm,
  type AddClientPhase,
  type ChosenIntake,
} from "../components/invite/AddClientForm";
import { inviteSteps } from "../components/invite/inviteSteps";
import { PhonePreview, PhoneWaiting } from "../components/phone/PhonePreview";
import { Steps } from "../components/ui";
import { useMediaQuery } from "../hooks/useMediaQuery";
import "./AddClientPage.css";

function firstNameOf(raw: string): string | null {
  return formatPersonName(raw).split(/\s+/)[0] || null;
}

/**
 * Add client (D-WEB-49): the fields, the intake on a phone beside them where there is room,
 * and the way to the first plan underneath. Once the invite exists the same steps stand
 * beside it, with the first one done.
 */
export function AddClientPage() {
  const { me } = useAuth();
  const [phase, setPhase] = useState<AddClientPhase>("form");
  const [clientName, setClientName] = useState("");
  /** Undefined while the forms load; null when they did not. */
  const [intake, setIntake] = useState<ChosenIntake | null>();
  const [invite, setInvite] = useState<CreateInvitationResponse | null>(null);
  const roomForPhone = useMediaQuery("(min-width: 1280px)");

  const ready = phase === "success" && invite;
  const beside = roomForPhone && !ready && intake !== null;
  const firstName = firstNameOf(
    ready ? invite.recipientDisplayName || invite.recipientEmail.split("@")[0]! : clientName,
  );
  const steps = inviteSteps({
    firstName: firstName ?? "Your client",
    formName: intake?.name,
    sent: ready ? sentStep(invite, me?.timezone) : undefined,
  });

  return (
    <section
      className={beside ? "page add-client-page has-phone" : "page add-client-page"}
      data-testid="screen-TW-07"
    >
      <header className="page-header">
        <BackLink to="/clients">Clients</BackLink>
        <h1>Add client</h1>
      </header>
      <div className={ready ? "add-client-layout is-success" : "add-client-layout"}>
        <div className="add-client-form-card">
          <AddClientForm
            onPhaseChange={setPhase}
            onSuccess={setInvite}
            onClientNameChange={setClientName}
            onIntakeChange={setIntake}
            previewBeside={beside}
          />
        </div>
        <aside className="add-client-side-card" aria-labelledby="add-client-next">
          <h2 id="add-client-next">What happens next</h2>
          {phase === "reactivate" ? (
            <p className="whats-next-reactivate">
              Reactivating sends {firstName ?? "your client"} a request they confirm in the app.
              Reminders and check-ins start again after you assign a plan.
            </p>
          ) : (
            <Steps
              key={ready ? "ready" : "form"}
              steps={steps}
              label="From the invite to the first plan"
              across={!ready}
            />
          )}
        </aside>
      </div>
      {beside ? (
        <div className="phone-col">
          {intake ? (
            <PhonePreview key={intake.version.id} kind="onboarding" fields={intake.version.fields} />
          ) : (
            <PhoneWaiting />
          )}
        </div>
      ) : null}
    </section>
  );
}

function sentStep(invite: CreateInvitationResponse, timezone: string | null | undefined) {
  if (!invite.emailSentAt) return { title: "Invite created", detail: "The link is ready to send." };
  const zone = timezone ?? undefined;
  const day = formatCivilDate(formatLocalDate(new Date(invite.emailSentAt), zone ?? "UTC"));
  return {
    title: "Invite emailed",
    detail: `${day}, ${formatClockTime(invite.emailSentAt, zone)}`,
  };
}
