import { Hono } from "hono";
import { operation } from "../openapi/document";
import type { Env, Variables } from "../types";

/**
 * Z6-14: public account-deletion page for the Google Play listing. Static HTML
 * with the spec's exact text; it reads no data and needs no sign-in.
 */
export const ACCOUNT_DELETION_PAGE_TEXT = [
  "Clients: delete your account in the FitBud app: More → Privacy → Delete account. Trainers: More → Delete account in the FitBud app, or Settings → Privacy and data → Delete account on the web.",
  "Your account is archived for 6 months and you can bring it back by signing in again.",
  "After 6 months it is deleted for good: your sign-in details, name, contact details and photos.",
  "The coaching record you shared with your trainer or client stays, under the name Deleted user.",
  "To delete it permanently straight away, email tech@thefitbud.com from the email or phone number on your account.",
] as const;

const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Delete your FitBud account</title>
<meta name="color-scheme" content="light dark"/>
<style>
body{font-family:system-ui,sans-serif;padding:2rem 1rem;max-width:36rem;margin:auto;line-height:1.5;color:#1a1a1a;background:#fff}
a{color:#4527c6}
@media (prefers-color-scheme: dark){body{color:#ececf1;background:#14141a}a{color:#b9a8ff}}
</style>
</head>
<body>
<h1>Delete your FitBud account</h1>
<p>${ACCOUNT_DELETION_PAGE_TEXT[0]} ${ACCOUNT_DELETION_PAGE_TEXT[1]} ${ACCOUNT_DELETION_PAGE_TEXT[2]} ${ACCOUNT_DELETION_PAGE_TEXT[3]} ${ACCOUNT_DELETION_PAGE_TEXT[4].replace(
  "tech@thefitbud.com",
  '<a href="mailto:tech@thefitbud.com">tech@thefitbud.com</a>',
)}</p>
<p>The full explanation is in our <a href="https://app.thefitbud.com/privacy#delete-account">Privacy Policy</a>.</p>
</body>
</html>`;

export const accountDeletionPageRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

accountDeletionPageRoutes.get(
  "/delete",
  operation({
    tag: "Account",
    summary: "Public account deletion page",
    description:
      "Public HTML page for the store listing that explains how to delete a FitBud account: in the app for clients, in the app or on the web for trainers, archived for 6 months and reactivatable by signing in again, then deleted for good, except the shared coaching record, which stays without the person's name; permanent deletion straight away by email. Reads no data.",
    security: "public",
    defaultErrors: false,
    html: true,
    successDescription: "HTML account deletion page.",
  }),
  (c) => {
    c.header("Cache-Control", "public, max-age=3600");
    return c.html(PAGE_HTML);
  },
);
