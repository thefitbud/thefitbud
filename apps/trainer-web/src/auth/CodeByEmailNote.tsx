import { Mail } from "lucide-react";

/** Where a sign-in or reset code goes. Email is the only way until WhatsApp codes are on. */
export function CodeByEmailNote({ whatsApp = false }: { whatsApp?: boolean }) {
  return (
    <div className="auth-note auth-code-note">
      <Mail size={16} strokeWidth={1.75} aria-hidden="true" />
      {whatsApp ? (
        <span>
          We&apos;ll send the same 6-digit code to your WhatsApp and your email. Use whichever
          arrives first.
        </span>
      ) : (
        <span>
          We&apos;ll email the code. Check spam if you don&apos;t see it.{" "}
          <span data-testid="wa-otp-coming-soon">Codes on WhatsApp are coming soon.</span>
        </span>
      )}
    </div>
  );
}
