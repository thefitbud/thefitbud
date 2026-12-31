const APP_VERSION = "0.0.0";
const SCREEN = "TW-28 Help";

/** A new email to support that already says which app and page it is about. */
export function supportMailto(supportEmail: string): string {
  const subject = encodeURIComponent(`FitBud support · Trainer web · ${SCREEN}`);
  const body = encodeURIComponent(
    `\n\n---\nApp: Trainer web\nVersion: ${APP_VERSION}\nRole: trainer\nScreen: ${SCREEN}\nLocal time: ${new Date().toISOString()}`,
  );
  return `mailto:${supportEmail}?subject=${subject}&body=${body}`;
}
