import { ApiClientError } from "@fitbud/api-client";
import { PARSE_COPY } from "../../lib/authErrors";
import { isZodError, reportError } from "../../lib/reportError";

export const OTP_INVALID_COPY =
  "That code didn't work. Check the latest message or tap Resend.";
/**
 * TR-01g. Only behind the API's `OTP_EXPIRED` code. Today's API answers an
 * expired code with `OTP_INVALID` (it does not tell the two apart), so this
 * shows once the API sends the code; until then an expired code reads as
 * `OTP_INVALID_COPY`, which also says to tap Resend.
 */
export const OTP_EXPIRED_COPY = "This code has expired. Send a new one.";
export const OTP_RATE_LIMITED_COPY = "Too many tries. Wait a minute, then tap Resend.";
export const OTP_NETWORK_COPY =
  "Couldn't reach FitBud. Check your connection and try again.";
export const OTP_SERVER_ERROR_COPY = "Something went wrong on our side. Try again.";
export const OTP_FINISH_FAILED_COPY =
  "Your code worked, but we couldn't finish signing you in. Try again.";

/**
 * Maps a failure of `/auth/otp/verify` to the inline error copy (D-QA1-4).
 * Only a 401 OTP_INVALID says the code was wrong. Neither the server message
 * nor a status number is shown (D-DPF-4); other statuses read as a server problem.
 */
export function verifyCodeError(err: unknown): string {
  // D-W3-18: a response the app cannot read is a client/server disagreement,
  // not a connection problem and not a wrong code.
  if (isZodError(err)) {
    reportError("verifyCode", err);
    return PARSE_COPY;
  }
  if (err instanceof ApiClientError) {
    if (err.status === 401 && err.code === "OTP_INVALID") return OTP_INVALID_COPY;
    if (err.status === 401 && err.code === "OTP_EXPIRED") return OTP_EXPIRED_COPY;
    if (err.status === 429) return OTP_RATE_LIMITED_COPY;
    // D-DPF-4: friendly copy on screen; the status goes to Sentry.
    reportError("verifyCode", err);
    return OTP_SERVER_ERROR_COPY;
  }
  // Network failure (TypeError), timeout (AbortError) or anything without a status.
  return OTP_NETWORK_COPY;
}
