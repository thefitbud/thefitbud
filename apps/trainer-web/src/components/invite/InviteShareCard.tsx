import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MailCheck, MailWarning } from "lucide-react";
import type { CreateInvitationResponse } from "@fitbud/contracts";
import { formatPersonName, whatsappHref } from "@fitbud/core";
import { Button } from "../Button";
import { WhatsAppGlyph } from "../WhatsAppGlyph";

type Props = {
  invite: CreateInvitationResponse;
  name: string;
  /** Full trainer display name for "Signed as you, …". */
  trainerDisplayName: string;
  /** In the first-run steps the way on is "Go to Home", not the client's page. */
  embedded?: boolean;
  onInviteAnother: () => void;
};

function firstNameOf(raw: string): string {
  const formatted = formatPersonName(raw);
  return formatted.split(/\s+/)[0] || formatted || "there";
}

/** The invite, ready: what FitBud already sent, and what the trainer can send on top. */
export function InviteShareCard({
  invite,
  name,
  trainerDisplayName,
  embedded = false,
  onInviteAnother,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null | "failed">(null);

  const { inviteUrl } = invite;
  const shortName = firstNameOf(name);
  const draft = `Hi ${shortName}, I've set up your coaching on FitBud. Join here: ${inviteUrl}`;
  const waLink = invite.recipientWhatsappE164
    ? whatsappHref({ phoneE164: invite.recipientWhatsappE164, draftText: draft })
    : null;
  const mailLink = `mailto:${invite.recipientEmail}?subject=${encodeURIComponent(
    "You're invited to FitBud coaching",
  )}&body=${encodeURIComponent(`Join me on FitBud:\n${inviteUrl}`)}`;

  useEffect(() => {
    // qrcode is loaded on demand (TWL-16).
    let cancelled = false;
    void import("qrcode")
      .then(({ default: QRCode }) => QRCode.toDataURL(inviteUrl, { width: 296, margin: 0 }))
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        // No code: the link, copy and WhatsApp still work.
        if (!cancelled) setQr("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [inviteUrl]);

  async function copyLink() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
      } else {
        throw new Error("clipboard unavailable");
      }
    } catch {
      const ta = document.createElement("textarea");
      ta.value = inviteUrl;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="invite-share-card" data-testid="invite-share-card">
      <h2>Invite ready for {shortName}</h2>
      {invite.emailSentAt ? (
        <p className="invite-sent" role="status">
          <MailCheck size={18} strokeWidth={1.9} aria-hidden />
          <span>
            FitBud emailed the link to <b>{invite.recipientEmail}</b>.
          </span>
        </p>
      ) : invite.emailSentAt === null ? (
        <p className="invite-sent is-failed" role="status">
          <MailWarning size={18} strokeWidth={1.9} aria-hidden />
          <span>
            FitBud couldn&apos;t email <b>{invite.recipientEmail}</b>. Send the link yourself.
          </span>
        </p>
      ) : null}

      <div className="invite-share-body">
        <div className="invite-share-msg">
          <h3>{invite.emailSentAt ? "Send it on WhatsApp too" : "Send it on WhatsApp"}</h3>
          <div className="invite-share-preview">
            <p>{draft}</p>
          </div>
          <p className="invite-share-signed">
            Signed as you, {formatPersonName(trainerDisplayName) || "you"}. You can edit it before
            you press Send.
          </p>
          <div className="invite-share-actions">
            {waLink ? (
              <a
                className="ui-btn ui-btn-primary ui-btn-lg"
                href={waLink}
                target="_blank"
                rel="noreferrer"
              >
                <WhatsAppGlyph />
                Send on WhatsApp
              </a>
            ) : null}
            <Button
              variant={waLink ? "secondary" : "primary"}
              className="btn-lg"
              onClick={() => void copyLink()}
            >
              {copied ? "Copied" : "Copy invite link"}
            </Button>
            {invite.emailSentAt ? null : (
              <a className="ui-btn ui-btn-secondary ui-btn-lg" href={mailLink}>
                Email it yourself
              </a>
            )}
          </div>
        </div>
        {qr === "failed" ? null : (
          <figure className="invite-qr">
            {qr ? (
              <img src={qr} width={148} height={148} alt="Invite QR code" />
            ) : (
              <span className="ui-skel" />
            )}
            <figcaption>Or scan it with their phone</figcaption>
          </figure>
        )}
      </div>

      <p className="invite-share-note">The link works once and expires in 14 days.</p>
      <div className="invite-share-more">
        {embedded ? null : (
          <Link className="ui-btn ui-btn-secondary" to={`/invitations/${invite.id}`}>
            Open {shortName}&apos;s page
          </Link>
        )}
        <Button variant="tertiary" onClick={onInviteAnother}>
          Invite another client
        </Button>
      </div>
    </div>
  );
}
