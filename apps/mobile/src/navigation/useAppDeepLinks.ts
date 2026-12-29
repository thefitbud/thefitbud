import { useEffect } from "react";
import * as Linking from "expo-linking";
import { inviteParamsFromUrl, type InviteLinkParams } from "../lib/inviteLink";
import { parseDeepLinkUrl, type ParsedDeepLink } from "./linking";

/**
 * Register fitbud:// and https /go/ cold-start + runtime URLs (TR-23).
 * Parsed links are handed to the app via onLink, invite links via onInvite.
 * Signed out, AuthScreen and AcceptInviteScreen read invite links themselves.
 */
export function useAppDeepLinks(
  onLink: (link: ParsedDeepLink) => void,
  onInvite: (invite: InviteLinkParams) => void,
): void {
  useEffect(() => {
    let cancelled = false;

    function handle(url: string | null) {
      if (!url || cancelled) return;
      if (/\/i\/|invite/i.test(url) && !/\/go\//i.test(url)) {
        const invite = inviteParamsFromUrl(url);
        if (invite.token) onInvite(invite);
        return;
      }
      const parsed = parseDeepLinkUrl(url);
      if (parsed) onLink(parsed);
    }

    void Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener("url", (event) => {
      handle(event.url);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [onLink, onInvite]);
}
