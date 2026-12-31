import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { renderSVG } from "uqr";
import { createDb } from "../db/client.js";
import { clientInvitations, trainerProfiles } from "../db/schema.js";
import { nowIso, sha256Hex } from "../lib/crypto.js";
import { invitePublicUrl } from "../lib/public-app-url.js";
import { operation } from "../openapi/document.js";
import type { Env, Variables } from "../types.js";

/**
 * Public invite page at APP_HOST/i/:token (TR-02, D-WEB-49).
 *
 * Clients use FitBud in the app only, so this page has one job: get them into it.
 * On a phone it opens the app, or the right store when the app is not there yet. On a
 * computer it shows a code to scan with the phone. There is no "continue on web".
 *
 * It is a page and not a straight redirect because a browser can't tell whether an app
 * is installed until someone taps. Android's `intent:` link does both in one tap. An
 * iPhone has no such link, so the store button sits beside it and takes the lead when
 * nothing opened.
 */

/** The store page of the app each environment talks to (apps/mobile/eas.json). */
const STORE_APPS = {
  production: { appleId: "6830533558", androidId: "com.thefitbud.mobile" },
  staging: { appleId: "6837745310", androidId: "com.thefitbud.mobile.staging" },
} as const;

export type InviteDevice = "ios" | "android" | "desktop";

export function inviteDevice(userAgent: string | undefined): InviteDevice {
  if (/android/i.test(userAgent ?? "")) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent ?? "")) return "ios";
  return "desktop";
}

export function storeLinks(env: Pick<Env, "ENVIRONMENT" | "APP_STORE_URL" | "PLAY_STORE_URL">) {
  const app = env.ENVIRONMENT === "production" ? STORE_APPS.production : STORE_APPS.staging;
  return {
    ...app,
    apple: env.APP_STORE_URL || `https://apps.apple.com/app/id${app.appleId}`,
    google:
      env.PLAY_STORE_URL || `https://play.google.com/store/apps/details?id=${app.androidId}`,
  };
}

/** Opens the app at this invite, or Google Play when the app is not installed. */
export function androidInviteLink(path: string, androidId: string, playUrl: string): string {
  return `intent://${path}#Intent;scheme=fitbud;package=${androidId};S.browser_fallback_url=${encodeURIComponent(playUrl)};end`;
}

export const inviteLandingRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px 20px;
  background:#f5f5f7;color:#17122e;font:400 16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  -webkit-text-size-adjust:100%}
main{width:100%;max-width:26rem;padding:28px 24px;border-radius:24px;background:#fff}
.mark{display:flex;align-items:center;gap:10px;margin:0 0 24px;font-weight:600}
h1{margin:0;font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
p{margin:0}
ul{margin:20px 0 24px;padding:0;list-style:none;display:grid;gap:10px;color:#4b475c}
li{display:grid;grid-template-columns:8px 1fr;gap:12px}
li::before{content:"";width:8px;height:8px;margin-top:8px;border-radius:50%;background:#17122e}
.btn{display:flex;align-items:center;justify-content:center;min-height:52px;padding:12px 20px;
  border:1px solid #17122e;border-radius:14px;background:#17122e;color:#fff;font-weight:600;
  text-align:center;text-decoration:none}
.btn+.btn{margin-top:10px}
.btn.quiet{border-color:#d9d8df;background:#fff;color:#17122e}
.btn:focus-visible{outline:3px solid #ff587d;outline-offset:2px}
.note{margin-top:16px;color:#6a6678;font-size:14px}
.note strong{color:#17122e;font-weight:600;overflow-wrap:anywhere}
.lede{margin-top:8px;color:#4b475c}
.code{display:grid;place-items:center;margin:24px 0 0;padding:20px;border:1px solid #e6e5ea;border-radius:18px}
.code svg{display:block;width:200px;height:200px}
.on-phone{display:none}
.is-phone .on-phone{display:block}
.is-phone .on-desktop{display:none}
.no-app .store{border-color:#17122e;background:#17122e;color:#fff}
.no-app .open{border-color:#d9d8df;background:#fff;color:#17122e}
`;

const MARK = `<p class="mark"><svg viewBox="0 34 100 32" width="44" height="14" aria-hidden="true">
<circle cx="14" cy="50" r="10.8" fill="#17122e"/><circle cx="38" cy="50" r="10.8" fill="#17122e"/>
<circle cx="62" cy="50" r="10.8" fill="#17122e"/><circle cx="86" cy="50" r="9" fill="none" stroke="#ff587d" stroke-width="4"/>
</svg>FitBud</p>`;

/**
 * An iPad says it is a Mac, so touch decides. On an iPhone nothing reports that the app is
 * missing: if the page is still here a moment after the tap, the store button takes the lead.
 * It never jumps to the store by itself, which would interrupt "Open in FitBud?".
 */
const SCRIPT = `(function(){
var page=document.body;
if(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)page.classList.add("is-phone");
var open=document.querySelector("a.open");
if(!open||open.protocol==="intent:")return;
open.addEventListener("click",function(){setTimeout(function(){
if(!document.hidden)page.classList.add("no-app");},1500);});
})();`;

function page(input: { title: string; body: string; phone?: boolean; head?: string; script?: boolean }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="robots" content="noindex"/>
<title>${input.title}</title>
${input.head ?? ""}<style>${STYLE}</style>
</head>
<body${input.phone ? ' class="is-phone"' : ""}>
<main>${MARK}${input.body}</main>
${input.script ? `<script>${SCRIPT}</script>` : ""}
</body>
</html>`;
}

inviteLandingRoutes.get(
  "/:token",
  operation({
    tag: "Invitations",
    summary: "Invite deep-link landing page",
    description:
      "Public HTML landing for APP_HOST/i/{token} (TR-02). Resolves the invite token, shows who sent it, and opens the FitBud app: on a phone the app or its store page, on a computer a code to scan with the phone. Not an authenticated JSON API.",
    security: "public",
    defaultErrors: false,
    html: true,
    successDescription: "HTML invite landing page.",
    parameters: [
      {
        name: "token",
        in: "path",
        required: true,
        description: "Raw invite token from the email or WhatsApp link.",
        schema: { type: "string", minLength: 8 },
      },
    ],
    errors: [
      { status: 404, description: "Invite token missing, unknown, or invalid." },
    ],
  }),
  async (c) => {
    // The address holds the invite: no cache keeps it, and no store is told about it.
    c.header("Cache-Control", "private, no-store");
    c.header("Referrer-Policy", "no-referrer");

    const token = c.req.param("token")?.trim() ?? "";
    if (!token || token.length < 8) {
      return c.html(
        page({
          title: "Invite · FitBud",
          body: `<h1>Invite link not found</h1><p class="lede">Ask your coach to send a new invite.</p>`,
        }),
        404,
      );
    }

    const db = createDb(c.env.DB);
    const tokenHash = await sha256Hex(token);
    const [invitation] = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.tokenHash, tokenHash))
      .limit(1);

    let trainerName = "Your coach";
    let status: string = "missing";
    if (invitation) {
      status = invitation.status;
      if (status === "pending" && invitation.expiresAt <= nowIso()) {
        status = "expired";
      }
      const [trainer] = await db
        .select()
        .from(trainerProfiles)
        .where(eq(trainerProfiles.userId, invitation.trainerUserId))
        .limit(1);
      trainerName = trainer?.displayName || "Your coach";
    }

    const safeName = escapeHtml(trainerName);
    if (status === "expired" || status === "revoked" || status === "missing") {
      return c.html(
        page({
          title: `Join ${safeName} on FitBud`,
          body: `<h1>This invite link has expired or was already used</h1>
<p class="lede">Ask ${safeName} for a new one.</p>`,
        }),
        invitation ? 200 : 404,
      );
    }

    // "Your coach" is a fallback, not a person's name, so it is never cut to "Your".
    const first = escapeHtml(
      trainerName === "Your coach" ? trainerName : (trainerName.split(/\s+/)[0] ?? trainerName),
    );
    const recipientEmail = invitation?.recipientEmail?.trim() || null;
    const invitePath = `invite/${encodeURIComponent(token)}${
      recipientEmail ? `?email=${encodeURIComponent(recipientEmail)}` : ""
    }`;
    const store = storeLinks(c.env);
    const device = inviteDevice(c.req.header("user-agent"));
    const appLink = `fitbud://${invitePath}`;
    const usedEmail = recipientEmail
      ? `<p class="note">Your invite is for <strong>${escapeHtml(recipientEmail)}</strong>.</p>`
      : "";

    const phone =
      device === "android"
        ? `<a class="btn open" href="${escapeHtml(androidInviteLink(invitePath, store.androidId, store.google))}">Open in FitBud</a>
<p class="note">No app yet? This opens Google Play. Install FitBud, then come back here and tap <strong>Open in FitBud</strong> again.</p>`
        : `<a class="btn open" href="${escapeHtml(appLink)}">Open in FitBud</a>
<a class="btn quiet store" href="${escapeHtml(store.apple)}">Get FitBud on the App Store</a>
<p class="note">Just installed it? Come back here and tap <strong>Open in FitBud</strong>.</p>`;

    const desktop =
      // Nothing left to join with a used invite.
      device === "desktop" && status !== "accepted"
        ? `<div class="on-desktop">
<div class="code" role="img" aria-label="Code that opens this invite on your phone">${renderSVG(
            invitePublicUrl(c.env, token),
            { border: 0, blackColor: "#17122e", whiteColor: "#ffffff" },
          )}</div>
<p class="note">Point your phone's camera at the code. FitBud is an app for iPhone and Android, so you join from your phone.</p>
</div>`
        : "";

    return c.html(
      page({
        title: `Join ${safeName} on FitBud`,
        // Safari's own "Open" or "Get" bar, once the app is on the App Store.
        head:
          device === "android"
            ? ""
            : `<meta name="apple-itunes-app" content="app-id=${store.appleId}, app-argument=${escapeHtml(appLink)}"/>\n`,
        phone: device !== "desktop",
        script: true,
        body: `${
          status === "accepted"
            ? `<h1>You already joined with this invite</h1>
<p class="lede">Sign in to FitBud on your phone to see your plan.</p>`
            : `<h1>${safeName} invited you to coaching on FitBud</h1>`
        }
<ul>
<li>Your plan, day by day</li>
<li>Log meals and workouts in a tap</li>
<li>${first} sees your progress</li>
</ul>
<div class="on-phone">
${phone}
</div>
${desktop}
${usedEmail}`,
      }),
    );
  },
);
