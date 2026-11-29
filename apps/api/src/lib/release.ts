import { sentryRelease } from "./sentry.js";

/**
 * The git commit the deployed Worker was built from, as `/health` reports it: the
 * deploy script's `SENTRY_RELEASE` var when it is a commit SHA, otherwise `null`.
 * Anything else in the var is never echoed back.
 */
export function deployedRelease(env: object): string | null {
  const release = sentryRelease(env)?.toLowerCase();
  return release && /^[0-9a-f]{7,40}$/.test(release) ? release : null;
}
