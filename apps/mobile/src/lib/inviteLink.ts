/**
 * Invite tokens from app and https links (TR-02).
 *
 * expo-linking's parse() treats `fitbud://invite/TOKEN` as hostname=invite and
 * path=TOKEN, so a path regex for `invite/` never matches. Read hostname and
 * path together, plus the `invite` / `email` query params.
 */

export type InviteLinkParams = {
  token: string | null;
  email: string | null;
};

const EMPTY: InviteLinkParams = { token: null, email: null };

function firstQueryValue(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim()) {
    return value[0].trim();
  }
  return null;
}

function decodeToken(raw: string): string | null {
  try {
    const token = decodeURIComponent(raw).trim();
    return token || null;
  } catch {
    const token = raw.trim();
    return token || null;
  }
}

function tokenFromHostAndPath(hostname: string, pathname: string): string | null {
  const host = hostname.replace(/^\.+|\.+$/g, "").toLowerCase();
  const path = pathname.replace(/\/+$/, "");
  const parts = path.replace(/^\//, "").split("/").filter(Boolean);

  if ((host === "invite" || host === "i") && parts[0]) {
    return decodeToken(parts[0]);
  }

  const combined = [host, ...parts].filter(Boolean).join("/");
  const inviteMatch = combined.match(/(?:^|\/)invite\/([^/?#]+)/i);
  if (inviteMatch?.[1]) return decodeToken(inviteMatch[1]);
  const iMatch = combined.match(/(?:^|\/)i\/([^/?#]+)/i);
  if (iMatch?.[1]) return decodeToken(iMatch[1]);
  return null;
}

/** Parse invite token and email from a deep link or https invite URL. */
export function inviteParamsFromUrl(url: string | null): InviteLinkParams {
  if (!url?.trim()) return EMPTY;
  try {
    const parsed = new URL(url.trim());
    const email = firstQueryValue(parsed.searchParams.get("email") ?? undefined);
    const queryInvite = firstQueryValue(parsed.searchParams.get("invite") ?? undefined);
    if (queryInvite) return { token: queryInvite, email };
    const token = tokenFromHostAndPath(parsed.hostname, parsed.pathname);
    if (token) return { token, email };
  } catch {
    // Fall through to a raw-string match for odd but still useful links.
  }

  const emailMatch = url.match(/[?&]email=([^&#]+)/i);
  const email = emailMatch?.[1] ? decodeToken(emailMatch[1]) : null;
  const queryInvite = url.match(/[?&]invite=([^&#]+)/i);
  if (queryInvite?.[1]) {
    const token = decodeToken(queryInvite[1]);
    if (token) return { token, email };
  }
  const inviteMatch = url.match(/(?:invite\/|\/i\/)([^/?#]+)/i);
  if (inviteMatch?.[1]) {
    const token = decodeToken(inviteMatch[1]);
    if (token) return { token, email };
  }
  return EMPTY;
}
