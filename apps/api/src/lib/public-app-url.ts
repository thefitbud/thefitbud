/** Build the public app origin for invite deep links (scheme from ENVIRONMENT). */
export function publicAppOrigin(env: {
  APP_HOST?: string;
  ENVIRONMENT?: string;
}): string {
  return publicOrigin(env.APP_HOST ?? "localhost:5173", env.ENVIRONMENT);
}

/** The address a trainer gives their AI app (D-AIMCP-27). */
export function mcpPublicUrl(env: { API_HOST?: string; ENVIRONMENT?: string }): string {
  return `${publicOrigin(env.API_HOST ?? "localhost:8787", env.ENVIRONMENT)}/mcp`;
}

function publicOrigin(host: string, environment: string | undefined): string {
  const raw = host.trim().replace(/\/$/, "");
  if (/^https?:\/\//i.test(raw)) return raw;
  const local =
    !environment ||
    environment === "local" ||
    environment === "development" ||
    environment === "dev";
  const scheme = local ? "http" : "https";
  return `${scheme}://${raw}`;
}

export function invitePublicUrl(
  env: { APP_HOST?: string; ENVIRONMENT?: string },
  token: string,
): string {
  return `${publicAppOrigin(env)}/i/${token}`;
}
