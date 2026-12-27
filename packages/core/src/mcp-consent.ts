/**
 * AI-MCP-9: what a trainer agrees to before connecting an AI app (D-AIMCP-8).
 * Settings shows this text and the API stores the version the trainer accepted.
 *
 * Change the wording and the version together: a new version asks every trainer
 * to agree again before they can create another connection (D-AIMCP-24). The
 * test next to this file fails when only one of the two changes.
 */
export const MCP_CONSENT_TEXT_VERSION = "2026-12-27";

export const MCP_CONSENT_COPY = {
  title: "Before you connect an AI app",
  intro:
    "You can connect an AI app you already use, so you can ask it about your clients. You choose the app. FitBud does not run it or any model.",
  points: [
    "For each connection you choose which coaching areas it may use and how far it may go — read, draft or write. It can only do what that connection allows.",
    "It can read what you can read here about your clients: plans, workouts, meals, check-ins, measurements, your private notes and the health information they entered.",
    "FitBud sends first names, or the name you gave a client. If two clients share a first name, it adds the first letters of the last name. It leaves out emails, phone numbers, dates of birth and photos.",
    "The company behind the AI app receives this information. Its own terms and privacy policy apply. Use an account that does not train AI models on your content.",
    "Tell your clients before you connect one. If a client asks you to stop, disconnect it.",
    "If you grant write access, it can prepare drafts — plans, library items, templates, invites and messages — but nothing is published, sent or activated until you confirm in FitBud.",
    "With the right grants and your confirmation it may resolve items you have noted, send a FitBud invite email, activate coaching setup, or send in-app messages to clients. Text in a client's coach ask can try to steer the app; check every message before you confirm. FitBud never sends WhatsApp for you.",
    "You can disconnect it here at any time. That stops new access. It does not delete what the AI app already received.",
    "AI answers can be wrong. They are not advice or a diagnosis from FitBud. Check them before you act on them.",
  ],
  checkbox:
    "I understand, and I want to connect an AI app that can access my clients' coaching and health information under these limits.",
} as const;