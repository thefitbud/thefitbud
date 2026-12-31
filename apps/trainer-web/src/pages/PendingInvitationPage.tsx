import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { Invitation, OnboardingFormVersion } from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatLocalDate,
  formatPersonName,
  labelFor,
  whatsappHref,
} from "@fitbud/core";
import { MailCheck, Smartphone } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { apiClient } from "../lib/api";
import { BackLink } from "../components/BackLink";
import { Card, CardColumns, CardLoading } from "../components/card/Card";
import { inviteSteps } from "../components/invite/inviteSteps";
import { clientToneClass } from "../lib/avatar";
import { intakeFormName } from "../lib/intakeFormName";
import { ErrorState, LoadingCards, NotFoundState } from "../components/StatePanels";
import { Button } from "../components/Button";
import { OverflowMenu } from "../components/OverflowMenu";
import { WhatsAppGlyph } from "../components/WhatsAppGlyph";
import { PhonePreviewDialog } from "../components/phone/PhonePreview";
import { ConfirmDialog, Steps } from "../components/ui";
import { useOnline } from "../hooks/useOnline";
import { formatPhone } from "./client-settings/clientSettingsFormat";
import "../components/workspace/workspace-header.css";
import "./PendingInvitationPage.css";

/** The exact form this invite was made with. Undefined while it loads, null when it can't. */
type PinnedForm = { name: string; definition: OnboardingFormVersion } | null | undefined;

/** Questions shown before "and 5 more". */
const QUESTIONS = 5;

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function firstNameOf(name: string): string {
  return name.split(/\s+/)[0] || name;
}

function possessiveFirstName(name: string): string {
  const first = firstNameOf(name);
  return /s$/i.test(first) ? `${first}'` : `${first}'s`;
}

function dayOf(iso: string, timeZone: string | null | undefined): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  try {
    return formatCivilDate(timeZone ? formatLocalDate(at, timeZone) : iso.slice(0, 10));
  } catch {
    return formatCivilDate(iso.slice(0, 10));
  }
}

async function loadPinnedForm(versionId: string): Promise<PinnedForm> {
  const { items } = await apiClient.listOnboardingFormTemplates({ limit: 50 });
  // Nearly always a form's latest version, so those are asked first.
  const likely = [...items].sort(
    (a, b) => Number(b.latestVersionId === versionId) - Number(a.latestVersionId === versionId),
  );
  for (const summary of likely) {
    const detail = await apiClient.getOnboardingFormTemplate(summary.id);
    const definition = detail.versions.find((v) => v.id === versionId);
    if (definition) return { name: intakeFormName(detail), definition };
  }
  return null;
}

/** An invited client until they join (D-WEB-49): where it stands, the invite, the intake. */
export function PendingInvitationPage() {
  const { invitationId = "" } = useParams();
  const navigate = useNavigate();
  const online = useOnline();
  const { me } = useAuth();
  const trainerTz = me?.timezone ?? null;

  const [invite, setInvite] = useState<Invitation | null>(null);
  const [pinnedForm, setPinnedForm] = useState<PinnedForm>();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [acting, setActing] = useState(false);
  const [confirmReissue, setConfirmReissue] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  // Search opens one invited client from another's page. Nothing of the first may stay: their
  // link would go to the next person. A new link moves this page to its own address, and stays.
  const [shownId, setShownId] = useState(invitationId);
  if (shownId !== invitationId) {
    setShownId(invitationId);
    if (invite?.id !== invitationId) {
      setInvite(null);
      setPinnedForm(undefined);
      setInviteUrl(null);
      setLoading(true);
      setMissing(false);
      setError(null);
      setRevokeError(null);
      setActing(false);
      setConfirmReissue(false);
      setConfirmRevoke(false);
      setShowPreview(false);
      setCopied(false);
    }
  }
  /** The invite on screen now, for an answer that arrives after the trainer has moved on. */
  const onScreen = useRef(invitationId);
  useEffect(() => {
    onScreen.current = invitationId;
    return () => {
      onScreen.current = "";
    };
  }, [invitationId]);

  const load = useCallback(async () => {
    if (!invitationId) return;
    const left = () => onScreen.current !== invitationId;
    setLoading(true);
    setMissing(false);
    setError(null);
    try {
      const result = await apiClient.getInvitation(invitationId);
      if (left()) return;
      setInvite(result);
      if (result.status === "accepted" && result.coachingRelationshipId) {
        navigate(`/clients/${result.coachingRelationshipId}`, { replace: true });
      }
    } catch (err) {
      if (left()) return;
      setMissing(err instanceof ApiClientError && err.status === 404);
      setError(
        userFacingMessage(err, { fallback: "Couldn't load this invite. Try again." }),
      );
    } finally {
      if (!left()) setLoading(false);
    }
  }, [invitationId, navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  // The questions arrive after the page: the invite does not wait for them.
  const versionId = invite?.onboardingFormTemplateVersionId;
  useEffect(() => {
    if (!versionId) return;
    let live = true;
    loadPinnedForm(versionId).then(
      (form) => {
        if (live) setPinnedForm(form);
      },
      () => {
        if (live) setPinnedForm(null);
      },
    );
    return () => {
      live = false;
    };
  }, [versionId]);

  async function onReissue() {
    if (!invitationId || !online) return;
    const left = () => onScreen.current !== invitationId;
    setActing(true);
    setError(null);
    try {
      const result = await apiClient.reissueInvitation(invitationId);
      if (left()) return;
      setInvite(result);
      setInviteUrl(result.inviteUrl);
      setConfirmReissue(false);
      try {
        await navigator.clipboard.writeText(result.inviteUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        // Clipboard may be unavailable; the new link still goes into the WhatsApp message.
      }
      if (left()) return;
      navigate(`/invitations/${result.id}`, { replace: true });
    } catch (err) {
      if (left()) return;
      setError(
        userFacingMessage(err, { fallback: "Could not create a new link." }),
      );
    } finally {
      if (!left()) setActing(false);
    }
  }

  async function onRevoke() {
    if (!invitationId || !online) return;
    const left = () => onScreen.current !== invitationId;
    setActing(true);
    setRevokeError(null);
    try {
      const result = await apiClient.revokeInvitation(invitationId);
      if (left()) return;
      setInvite(result);
      setConfirmRevoke(false);
      setInviteUrl(null);
    } catch (err) {
      if (left()) return;
      setRevokeError(userFacingMessage(err, { fallback: "Could not revoke invite." }));
    } finally {
      if (!left()) setActing(false);
    }
  }

  if (loading && !invite) return <LoadingCards rail label="Loading invitation…" />;
  if (missing) {
    return (
      <NotFoundState
        title="This invite isn't here any more"
        message="The link may be old, or the invite was replaced by a new one. Find the client in your list."
      />
    );
  }
  if (error && !invite) {
    return <ErrorState message={error} onRetry={() => void load()} />;
  }
  if (!invite) return null;

  if (invite.status === "accepted" && invite.coachingRelationshipId) {
    return <Navigate to={`/clients/${invite.coachingRelationshipId}`} replace />;
  }

  const name = formatPersonName(invite.recipientDisplayName) || invite.recipientEmail;
  const shortName = firstNameOf(name);
  const invitedDay = dayOf(invite.createdAt, trainerTz);
  const expiresDay = dayOf(invite.expiresAt, trainerTz);
  const invitedAt = [invitedDay, formatClockTime(invite.createdAt, trainerTz || undefined)]
    .filter(Boolean)
    .join(", ");

  const revoked = invite.status === "revoked";
  // The server marks a link as expired only when someone tries it, so the date decides too.
  const expired =
    invite.status === "expired" ||
    (invite.status === "pending" && Date.parse(invite.expiresAt) <= Date.now());
  const waiting = !revoked && !expired;

  const status = waiting
    ? { value: "invited", label: labelFor("onboarding_status", "invited") }
    : {
        value: revoked ? "revoked" : "expired",
        label: labelFor("invitation_status", revoked ? "revoked" : "expired"),
      };
  const standing = revoked
    ? `Revoked on ${dayOf(invite.updatedAt, trainerTz) ?? "an earlier day"}`
    : expired
      ? `The link expired on ${expiresDay ?? "an earlier day"}`
      : `Not joined yet · Link works until ${expiresDay ?? "it is used"}`;

  const waLink =
    invite.recipientWhatsappE164 && waiting
      ? whatsappHref({
          phoneE164: invite.recipientWhatsappE164,
          draftText: inviteUrl
            ? `Hi ${shortName}, here's your FitBud invite: ${inviteUrl}`
            : `Hi ${shortName}, please accept your FitBud invitation so we can start onboarding.`,
        })
      : null;

  const steps = inviteSteps({
    firstName: shortName,
    formName: pinnedForm?.name,
    sent: { title: invite.emailSentAt ? "Invite emailed" : "Invite created", detail: invitedAt },
  });
  const questions = pinnedForm?.definition.fields ?? [];

  return (
    <section className="page pending-invite-page" data-testid="screen-TW-08">
      <header className="wsh wsh-v3 pending-invite-header">
        <div className="wsh-in">
          <BackLink to="/clients">Clients</BackLink>
          <div className="wsh-r1">
            <span
              className={`avatar workspace-avatar lg wsh-avatar ${clientToneClass(name)}`}
              aria-hidden="true"
            >
              {initialsOf(name) || "?"}
            </span>
            <div className="wsh-id">
              <div className="wsh-name-row">
                <h1 className="workspace-title">{name}</h1>
                <span
                  className="pending-invite-pill"
                  data-kind="lifecycle"
                  data-value={status.value}
                >
                  <span>{status.label}</span>
                </span>
              </div>
              <p className="wsh-meta">{standing}</p>
            </div>
            <div className="wsh-acts">
              {invite.status === "pending" ? (
                <OverflowMenu
                  label="More actions"
                  items={[
                    {
                      id: "revoke",
                      label: "Revoke invite",
                      destructive: true,
                      onSelect: () => {
                        setRevokeError(null);
                        setConfirmRevoke(true);
                      },
                      disabled: !online || acting,
                    },
                  ]}
                />
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {!online ? (
        <p className="offline-inline" role="status">
          You&apos;re offline. Changes can&apos;t be saved.
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <Card
        className="pending-invite-way"
        title={waiting ? `Waiting for ${shortName} to join` : `${shortName} hasn't joined`}
        sub={
          waiting
            ? "Their plan, check-ins and progress open here once they do."
            : revoked
              ? "The link no longer works. Invite them again when you're both ready."
              : "Create a new link to go on."
        }
        action={
          revoked ? (
            <Link className="ui-btn ui-btn-primary" to="/clients/add">
              Invite again
            </Link>
          ) : null
        }
      >
        <Steps steps={steps} label="Onboarding progress" across started={waiting} />
      </Card>

      <CardColumns
        main={
          <Card className="pending-invite-card" title="Invite">
            <dl className="pending-invite-fields">
              <div>
                <dt>Email</dt>
                <dd>
                  {invite.recipientEmail}
                  {invite.emailSentAt ? (
                    <small>
                      <MailCheck size={15} strokeWidth={1.9} aria-hidden />
                      FitBud emailed the link
                    </small>
                  ) : invite.emailSentAt === null ? (
                    <small>FitBud did not email this link. Send it yourself.</small>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>
                  {invite.recipientWhatsappE164
                    ? formatPhone(invite.recipientWhatsappE164)
                    : "No number on this invite"}
                </dd>
              </div>
              <div>
                <dt>Invite link</dt>
                <dd>
                  {invite.emailSentAt ? "Sent" : "Created"} {invitedDay} · {expired ? "expired" : "expires"} {expiresDay}
                </dd>
              </div>
            </dl>

            {revoked ? null : (
              <div className="pending-invite-actions">
                {confirmReissue ? (
                  <div className="pending-invite-reissue" role="group">
                    <p>Create a new link? The old link will stop working.</p>
                    <div className="button-row">
                      <Button
                        variant="primary"
                        disabled={acting || !online}
                        onClick={() => void onReissue()}
                      >
                        {acting ? "Creating…" : "Create new link"}
                      </Button>
                      <Button variant="tertiary" onClick={() => setConfirmReissue(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {waLink ? (
                      <a
                        className="ui-btn ui-btn-primary"
                        href={waLink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <WhatsAppGlyph />
                        Remind on WhatsApp
                      </a>
                    ) : null}
                    <Button
                      variant={waLink ? "secondary" : "primary"}
                      disabled={acting || !online}
                      onClick={() => setConfirmReissue(true)}
                    >
                      {copied ? "Copied" : "Copy new link"}
                    </Button>
                    <p className="pending-invite-helper">
                      Copy new link replaces the old one. The old link will stop working.
                    </p>
                  </>
                )}
              </div>
            )}
          </Card>
        }
        side={
          <Card
            className="pending-invite-card"
            title={`What ${shortName} is asked`}
            sub={pinnedForm?.name}
            action={
              pinnedForm ? (
                <Button variant="secondary" onClick={() => setShowPreview(true)}>
                  <Smartphone className="ui-i" strokeWidth={1.75} aria-hidden />
                  Try it
                </Button>
              ) : null
            }
          >
            {pinnedForm === undefined ? (
              <CardLoading label="Loading the questions…" lines={3} />
            ) : pinnedForm === null ? (
              <p className="pending-invite-none">The questions didn&apos;t load.</p>
            ) : (
              <ol className="pending-invite-questions">
                {questions.slice(0, QUESTIONS).map((field) => (
                  <li key={field.id}>{field.label}</li>
                ))}
                {questions.length > QUESTIONS ? (
                  <li className="is-more">and {questions.length - QUESTIONS} more</li>
                ) : null}
              </ol>
            )}
          </Card>
        }
      />

      <ConfirmDialog
        open={confirmRevoke}
        onClose={() => setConfirmRevoke(false)}
        title={`Revoke ${possessiveFirstName(name)} invite?`}
        confirmLabel="Revoke invite"
        busyLabel="Revoking…"
        busy={acting}
        blocked={!online}
        error={revokeError ?? (online ? null : "You're offline. Reconnect to revoke.")}
        onConfirm={() => void onRevoke()}
      >
        <p>
          {expired
            ? `The link has already expired. Revoking takes ${shortName} off your client list.`
            : `The invite link stops working right away. ${shortName} won't be able to join until you invite again.`}
        </p>
      </ConfirmDialog>

      {showPreview && pinnedForm ? (
        <PhonePreviewDialog
          title={`What ${shortName} will see`}
          kind="onboarding"
          fields={pinnedForm.definition.fields}
          onClose={() => setShowPreview(false)}
        />
      ) : null}
    </section>
  );
}
