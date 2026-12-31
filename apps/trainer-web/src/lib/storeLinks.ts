/**
 * Where the FitBud app is, for the environment this site belongs to. The ids are the ones in
 * apps/mobile/eas.json; the invite page on the API holds the same two (invite-landing.ts).
 * During a closed beta the build can point at the testing links instead.
 */
const LIVE_HOST = "app.thefitbud.com";

export function storeLinks(host: string = window.location.hostname) {
  const live = host === LIVE_HOST;
  return {
    apple:
      import.meta.env.VITE_APP_STORE_URL ||
      `https://apps.apple.com/app/id${live ? "6830533558" : "6837745310"}`,
    google:
      import.meta.env.VITE_PLAY_STORE_URL ||
      `https://play.google.com/store/apps/details?id=com.thefitbud.mobile${live ? "" : ".staging"}`,
  };
}
