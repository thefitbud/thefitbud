import type { RealtimeEvent } from "@fitbud/contracts";

export type Env = {
  DB: D1Database;
  /** R2 bucket for progress/meal/check-in media. Ownership lives in D1. */
  MEDIA: R2Bucket;
  /**
   * Optional Cloudflare Queue for reminder delivery.
   * When absent (tests / local without queue binding), delivery runs inline.
   */
  REMINDER_QUEUE?: Queue<{ notificationId: string; deliveryId: string }>;
  /**
   * Selected realtime fan-out: one Durable Object room per coaching relationship.
   * Optional so unit tests and workflows remain correct without WebSockets.
   */
  RELATIONSHIP_REALTIME?: DurableObjectNamespace;
  /**
   * Test-only sink for emitted realtime hints when DO binding is absent.
   * Never used in production configuration.
   */
  REALTIME_TEST_SINK?: RealtimeEvent[];
  FIREBASE_PROJECT_ID: string;
  SESSION_COOKIE_NAME: string;
  /** `test` uses the documented Firebase token test double. */
  AUTH_MODE: "test" | "firebase";
  /**
   * `test` records provider acceptance via a local double (local only).
   * `expo` sends through the Expo Push Service (staging, production).
   * `fcm` is kept for compatibility and is not configured.
   */
  PUSH_PROVIDER_MODE?: "test" | "fcm" | "expo";
  /** Optional Expo Push access token (Worker secret). Never logged. */
  EXPO_ACCESS_TOKEN?: string;
  /** HMAC secret for time-limited media upload/download URLs. */
  MEDIA_SIGNING_SECRET: string;
  ENVIRONMENT?: "local" | "staging" | "production" | "preview";
  EMAIL_PROVIDER?: "dev_sink" | "disabled" | "zeptomail" | "resend" | "ses";
  /** ZeptoMail send-mail token (Worker secret). Never logged. */
  ZEPTOMAIL_TOKEN?: string;
  SYSTEM_EMAIL_FROM?: string;
  SYSTEM_EMAIL_REPLY_TO?: string;
  ADMIN_ALERT_EMAILS?: string;
  SUPPORT_EMAIL?: string;
  APP_HOST?: string;
  /**
   * Where an invite sends a client who does not have the app yet. Unset, it is the
   * store page of this environment's app; during a closed beta it can be the
   * TestFlight or testing link instead.
   */
  APP_STORE_URL?: string;
  PLAY_STORE_URL?: string;
  /** Public host of this API, shown to trainers as the MCP address (AI-MCP). */
  API_HOST?: string;
  FLAG_WA_OTP?: string;
  FLAG_WA_AUTOMATION?: string;
  FLAG_STEPS_ENABLED?: string;
  /** AI-MCP: per-environment override of the `trainer_mcp` flag. */
  FLAG_TRAINER_MCP?: string;
  /** AI-MCP-V2: write-tier tools; default off (D-AIMCPV2-6). */
  FLAG_TRAINER_MCP_WRITES?: string;
  LIBRARY_MEDIA_BASE_URL?: string;
  /** R2 key prefix per env; applied only by mediaKey(). */
  MEDIA_PREFIX?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  /** Public Firebase Web API key; used for the server-side token exchange and refresh. */
  FIREBASE_WEB_API_KEY?: string;
  WA_PHONE_NUMBER_ID?: string;
  WA_ACCESS_TOKEN?: string;
  WA_APP_SECRET?: string;
  WA_WEBHOOK_VERIFY_TOKEN?: string;
  WA_MONTHLY_BUDGET_INR?: string;
  WA_HARD_CAP_INR?: string;
  /** Optional ISO instant for local demo captures. Unset in production. */
  NOW?: string;
  /**
   * Sentry DSN (Worker secret, one per env). Unset locally and in tests, which
   * keeps crash reporting off. Never commit a value (D-W4-5).
   */
  SENTRY_DSN?: string;
  /**
   * Sentry environment tag. Reporting runs only when this is `staging` or
   * `production` (D-W4-1, D-W4-6). A wrangler var, not a secret.
   */
  SENTRY_ENVIRONMENT?: string;
  /** `"on"` on staging only. Any other value, or unset, keeps the normal OTP path. */
  QA_TEST_OTP_ENABLED?: string;
  /** The 6-digit fixed QA code. Never logged, never written to the repo. */
  QA_TEST_OTP_CODE?: string;
};
export type Variables = {
  requestId: string;
  actor: ActorContext | null;
};

export type ActorContext = {
  userId: string;
  firebaseUid: string;
  /**
   * `archived` reaches a handler only on GET /account/status and
   * POST /account/reactivation; the auth middleware answers every other route
   * with 403 ACCOUNT_ARCHIVED (Z6-14, D-W6-27).
   */
  accountState: "active" | "disabled" | "archived";
  /**
   * When this credential's sign-in happened (ISO UTC): the Firebase token's
   * `auth_time` for bearer requests, `web_sessions.created_at` for cookie
   * sessions. Set by the auth middleware; null or absent when the credential
   * carries none (never fresh proof). Account deletion needs it within 5 minutes
   * (D-W6-31).
   */
  authTime?: string | null;
  timezone: string;
  permittedRoles: Array<"trainer" | "trainee">;
  selectedRole: "trainer" | "trainee" | null;
  /** `mcp`: a trainer's own AI app, only through `/mcp` (D-AIMCP-2). */
  surface: "trainer_web" | "mobile" | "mcp";
  trainerProfileId: string | null;
  traineeProfileId: string | null;
  /** `pat`: a trainer MCP token; REST auth never produces it (D-AIMCP-2). */
  authMethod: "bearer" | "session" | "pat";
};

/** Surfaces a REST credential can come from; a PAT is not one of them. */
export type RestSurface = Exclude<ActorContext["surface"], "mcp">;
