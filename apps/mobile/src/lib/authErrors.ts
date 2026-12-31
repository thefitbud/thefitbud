import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { isZodError, reportError } from "./reportError";

/**
 * Honest auth failures (D-W3-12). A catch must not blame a cause it did not
 * check: every failure is classified here, known API codes get their own copy
 * and everything else shows a short code that matches the dev console line.
 *
 * `verifyCode` (the login code screen) is owned by `verifyCodeError.ts` and is
 * not routed through here.
 */

export type AuthErrorCode =
  | "AUTH-NET"
  | "AUTH-RATE"
  | "AUTH-SRV"
  | "AUTH-PARSE"
  | "AUTH-SESSION"
  | "AUTH-UNK";

/** Which call failed; decides the copy for the codes the API sends. */
export type AuthErrorContext =
  | "password-login"
  | "code-send"
  | "reset-send"
  | "reset-verify"
  | "reset-set"
  | "invite-send"
  | "invite-verify"
  | "invite-accept"
  | "general"
  | "session";

/**
 * Which inline state a screen shows for a failure (TR-01e, TR-01f). Set only
 * when the API status or code proves it; everything else has no kind and
 * shows its copy in the generic banner.
 */
export type AuthErrorKind = "wrong-credentials" | "rate-limited";

export type AuthFailure = {
  code: AuthErrorCode | null;
  copy: string;
  kind?: AuthErrorKind;
};

export const PARSE_COPY = "Couldn't finish signing in. Try again.";
export const SESSION_COPY = "Couldn't finish signing in. Try again.";
export const NET_COPY =
  "Couldn't reach FitBud. Check your connection and try again.";
export const SRV_COPY =
  "FitBud had a problem on our side. Try again in a moment.";
export const UNK_COPY = "Something went wrong. Try again.";
export const RATE_COPY = "Too many tries. Wait a minute, then try again.";
export const WRONG_CREDENTIALS_COPY =
  "That mobile number or email and password don't match.";
/** TR-01e, inline under the password, for a mobile-number identifier. */
export const WRONG_NUMBER_PASSWORD_COPY = "That number and password don't match.";
/** TR-01e for an email identifier. */
export const WRONG_EMAIL_PASSWORD_COPY = "That email and password don't match.";
/**
 * TR-01f. The API's 429 carries no retry window, so there is no countdown
 * (the mock's "Wait 4:59" has no backend source).
 */
export const LOGIN_RATE_COPY =
  "Too many tries. Wait a few minutes or sign in with a code.";
export const CODE_SEND_RATE_COPY =
  "Too many codes requested. Try again in 1 hour or use your password.";
export const RESET_CODE_COPY = "That code didn't work. Request a new code.";
export const INVITE_CODE_COPY =
  "That code didn't work. Check the latest email or resend.";

export function isOtpRejected(err: unknown): boolean {
  return (
    err instanceof ApiClientError &&
    (err.code === "OTP_INVALID" || err.code === "OTP_EXPIRED")
  );
}

/** Why an invite can no longer be used. */
export type InviteGone = "expired" | "revoked" | "used" | "missing";

export const INVITE_GONE_COPY: Record<InviteGone, string> = {
  expired: "This invite has expired. Ask your coach to send a new one.",
  revoked: "This invite is no longer active. Ask your coach to send a new one.",
  used: "This invite was already used. Sign in, or ask your coach for a new one.",
  missing: "We can't find this invite. Check the link, or ask your coach to send it again.",
};
/** The code was for another email, or it was confirmed too long ago. */
export const INVITE_PROOF_COPY =
  "We couldn't match this email to the invite. Check it's the one your coach used, then get a new code.";

export const INVITE_MOBILE_COPY =
  "Another FitBud account already uses this number. Use a different one, or leave it empty.";

/** The invited email has an account (D-MFX1-37). The invite waits while they sign in. */
export const INVITE_ACCOUNT_COPY =
  "This email already has a FitBud account. Sign in to join your coach.";

/** Set only when the API's own code says the invite is gone. */
export function inviteGone(err: unknown): InviteGone | null {
  if (!(err instanceof ApiClientError)) return null;
  switch (err.code) {
    case "INVITATION_EXPIRED":
      return "expired";
    case "INVITATION_REVOKED":
      return "revoked";
    case "INVITATION_ALREADY_ACCEPTED":
    case "INVITATION_NOT_ACCEPTABLE":
      return "used";
    case "INVITATION_NOT_FOUND":
      return "missing";
    default:
      return null;
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof ApiClientError) return false;
  if (!(err instanceof Error)) return false;
  return (
    err.name === "AbortError" ||
    err.name === "TimeoutError" ||
    (err instanceof TypeError &&
      /network request failed|failed to fetch|network error|load failed/i.test(
        err.message,
      ))
  );
}

function known(err: unknown, context: AuthErrorContext): AuthFailure | null {
  if (!(err instanceof ApiClientError)) return null;
  switch (context) {
    case "password-login":
      if (err.status === 401 && err.code === "INVALID_CREDENTIALS") {
        return { code: null, copy: WRONG_CREDENTIALS_COPY, kind: "wrong-credentials" };
      }
      if (err.status === 429) {
        return { code: "AUTH-RATE", copy: LOGIN_RATE_COPY, kind: "rate-limited" };
      }
      return null;
    case "code-send":
      if (err.status === 429) return { code: "AUTH-RATE", copy: CODE_SEND_RATE_COPY };
      return null;
    case "reset-verify":
      if (isOtpRejected(err)) return { code: null, copy: RESET_CODE_COPY };
      return null;
    case "invite-verify":
      if (isOtpRejected(err)) return { code: null, copy: INVITE_CODE_COPY };
      return null;
    case "reset-set":
      if (err.code === "RESET_PROOF_INVALID") {
        return {
          code: null,
          copy: "That reset has expired. Go back and request a new code.",
        };
      }
      return null;
    case "invite-accept": {
      const gone = inviteGone(err);
      if (gone) return { code: null, copy: INVITE_GONE_COPY[gone] };
      if (err.code === "ALREADY_COACHED") {
        return {
          code: null,
          copy: "You already have a coach. That coaching has to end before you can join another.",
        };
      }
      if (err.code === "INVITATION_UNAVAILABLE") {
        return { code: null, copy: "This invite can't be used right now. Ask your coach about it." };
      }
      if (err.code === "OTP_PROOF_INVALID") return { code: null, copy: INVITE_PROOF_COPY };
      if (err.code === "ACCOUNT_EXISTS") return { code: null, copy: INVITE_ACCOUNT_COPY };
      if (err.code === "MOBILE_IN_USE") return { code: null, copy: INVITE_MOBILE_COPY };
      // The account was made before the session could be: signing in is all that is left.
      if (err.code === "AUTH_EXCHANGE_FAILED") {
        return {
          code: null,
          copy: "Your account is ready, but we couldn't sign you in. Use Sign in with your email and new password.",
        };
      }
      return null;
    }
    default:
      return null;
  }
}

/** Pure mapping, no logging. */
export function classifyAuthError(
  err: unknown,
  context: AuthErrorContext,
): AuthFailure {
  const specific = known(err, context);
  if (specific) return specific;
  if (isZodError(err)) return { code: "AUTH-PARSE", copy: PARSE_COPY };
  if (isNetworkFailure(err)) return { code: "AUTH-NET", copy: NET_COPY };
  if (err instanceof ApiClientError) {
    if (err.status === 429) return { code: "AUTH-RATE", copy: RATE_COPY };
    if (err.status >= 500) return { code: "AUTH-SRV", copy: SRV_COPY };
  }
  // A 4xx from the API carries the API's own curated message in its one error
  // body (for example "Invitation not found."). Only on these two contexts,
  // and only for ApiClientError: no other error's message is ever shown.
  if (
    err instanceof ApiClientError &&
    (context === "invite-accept" || context === "general") &&
    err.message
  ) {
    return { code: null, copy: userFacingMessage(err) };
  }
  if (context === "session") return { code: "AUTH-SESSION", copy: SESSION_COPY };
  return { code: "AUTH-UNK", copy: UNK_COPY };
}

/**
 * The server answered 200 but with a different shape than this call expects
 * (for example another `purpose`). Client and server disagree; the user did
 * not type a wrong code.
 */
export function mismatchedResponseCopy(where: string): string {
  reportError(where, new Error("response did not match the request"));
  return PARSE_COPY;
}

/**
 * TR-01e copy for the identifier the user typed: an email says "email",
 * anything else (a mobile number) says "number".
 */
export function wrongPasswordCopy(identifier: string): string {
  return identifier.includes("@")
    ? WRONG_EMAIL_PASSWORD_COPY
    : WRONG_NUMBER_PASSWORD_COPY;
}

/** Maps a failure to its copy and writes the dev log line. */
export function authErrorCopy(
  err: unknown,
  context: AuthErrorContext,
  where: string = context,
): string {
  return authFailure(err, context, where).copy;
}

/** Like `authErrorCopy`, keeping the inline kind for the screen. */
export function authFailure(
  err: unknown,
  context: AuthErrorContext,
  where: string = context,
): AuthFailure {
  reportError(where, err);
  return classifyAuthError(err, context);
}
