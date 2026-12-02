/**
 * Expo Push Service sender (D-W2-9). Expo forwards to APNs / FCM with the
 * credentials uploaded to EAS; the Worker never holds APNs or FCM keys.
 *
 * Never put the access token, a device token or message text into an error or
 * a log line. Acceptance (a ticket id) is not delivery.
 */

import type { NotificationType, PushPayload } from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { writeStructuredLog } from "./log.js";
import type { PushSendOutcome } from "./push-provider.js";

export const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_PUSH_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
export const EXPO_PUSH_TIMEOUT_MS = 10_000;
export const EXPO_SEND_CHUNK_SIZE = 100;
export const EXPO_RECEIPT_CHUNK_SIZE = 1_000;

export type ExpoFailureCategory =
  | "DeviceNotRegistered"
  | "MessageTooBig"
  | "InvalidCredentials"
  | "MismatchSenderId"
  | "provider_error";

export type ExpoTicketResult =
  | { ok: true; ticketId: string }
  /**
   * `outcome` records whether Expo answered, at the one place that knows: a
   * recognised ticket-level error is a definite refusal (`answered`), while
   * anything that leaves the message's fate open — timeout, abort, connection
   * reset, non-2xx, unparseable body, a missing ticket — is `unknown`. Callers
   * read this field; they never infer certainty from `failureCategory`.
   */
  | { ok: false; outcome: PushSendOutcome; failureCategory: ExpoFailureCategory };

export type ExpoReceiptResult = { ok: true } | { ok: false; failureCategory: ExpoFailureCategory };

/** Lock-screen text the server stored for one notification (Z12-50: a coach's nudge). */
export type PushDisplayText = { title: string; body: string };

export type ExpoPushMessage = {
  to: string;
  payload: PushPayload;
  /**
   * Overrides the generic lock-screen text. Only for text the notification
   * already carries for display (a nudge's title and the coach's own body);
   * `data` stays the routing payload either way.
   */
  display?: PushDisplayText;
};

export type ExpoClientOptions = {
  accessToken?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const KNOWN_ERRORS = new Set<ExpoFailureCategory>([
  "DeviceNotRegistered",
  "MessageTooBig",
  "InvalidCredentials",
  "MismatchSenderId",
]);

/** Expo error codes are short identifiers; anything else is not logged. */
const SAFE_ERROR_CODE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/**
 * `InvalidCredentials` and `MismatchSenderId` are credential problems on the
 * sending side (FCM / APNs config), not a dead token: the token is kept and
 * only `DeviceNotRegistered` revokes it. An unrecognised `details.error` stays
 * `provider_error`, and its code string alone (no payload, token or message
 * text) is logged so a new Expo error is visible.
 */
function categoryFor(value: unknown): ExpoFailureCategory {
  const error =
    value && typeof value === "object"
      ? (value as { details?: { error?: unknown } }).details?.error
      : undefined;
  if (typeof error === "string" && KNOWN_ERRORS.has(error as ExpoFailureCategory)) {
    return error as ExpoFailureCategory;
  }
  if (typeof error === "string" && SAFE_ERROR_CODE.test(error)) {
    writeStructuredLog({
      level: "warn",
      message: "expo_push.unrecognised_error",
      errorCode: error,
    });
  }
  return "provider_error";
}

/**
 * The failure for one ticket slot of an Expo response the Worker could parse.
 * A recognised ticket error is Expo refusing that message outright, so nothing
 * is in flight. Anything else — an error code FitBud does not recognise (it may
 * describe a transient condition in which the message was still queued), a
 * ticket with no id, a missing ticket — leaves the message's fate unknown, and
 * a retry must not send it again.
 */
function ticketFailure(
  ticket: Record<string, unknown> | undefined,
): Extract<ExpoTicketResult, { ok: false }> {
  const failureCategory = ticket?.status === "error" ? categoryFor(ticket) : "provider_error";
  return failureCategory === "provider_error"
    ? { ok: false, outcome: "unknown", failureCategory: "provider_error" }
    : { ok: false, outcome: "answered", failureCategory };
}

/**
 * Android notification channel per push group (D-W14-13, Z14-4). The groups
 * and their notification types mirror the app's `pushGroupFor`
 * (apps/mobile/src/notifications/copy.ts, Z12-47). Every group except the
 * daily summary moves to a new `_v2` channel created at IMPORTANCE_HIGH by the
 * app (Z14-6), because Android never raises an existing channel's importance.
 * The summary stays on its DEFAULT-importance channel.
 */
export const EXPO_ANDROID_CHANNEL_IDS = [
  "workout_v2",
  "meal_v2",
  "checkin_v2",
  "coach_v2",
  "plan_v2",
  "account_v2",
  "clients_v2",
  "summary",
] as const;
export type ExpoAndroidChannelId = (typeof EXPO_ANDROID_CHANNEL_IDS)[number];

/**
 * The one mapping table from notification type to Android channel. A
 * `Record` over every type, so a new notification type does not compile until
 * it is given a channel (expo-push.test.ts also checks every type maps).
 */
export const EXPO_ANDROID_CHANNEL_BY_TYPE: Readonly<Record<NotificationType, ExpoAndroidChannelId>> = {
  meal_reminder: "meal_v2",
  workout_reminder: "workout_v2",
  checkin_reminder: "checkin_v2",
  daily_summary: "summary",
  activity_nudge: "coach_v2",
  trainer_note_shared: "coach_v2",
  checkin_reviewed: "coach_v2",
  coach_answered: "coach_v2",
  coach_log_updated: "coach_v2",
  plan_published: "plan_v2",
  subscription_renewal_reminder: "account_v2",
  reminders_paused: "account_v2",
  relationship_ended: "account_v2",
  reactivation_requested: "account_v2",
  admin_whatsapp_budget: "account_v2",
  trainer_ask_coach: "clients_v2",
  trainer_checkin_submitted: "clients_v2",
  trainer_intake_submitted: "clients_v2",
  trainer_renewal: "clients_v2",
  trainer_meal_times_changed: "clients_v2",
  trainer_client_log_edited: "clients_v2",
  trainer_critical_digest: "clients_v2",
};

export function expoAndroidChannelFor(type: NotificationType): ExpoAndroidChannelId {
  return EXPO_ANDROID_CHANNEL_BY_TYPE[type];
}

/**
 * Lock-screen text: the app name and the notification type label only. It
 * carries no coaching detail (final copy is X4c, W3).
 */
export function expoNotificationText(payload: PushPayload): { title: string; body: string } {
  return { title: "FitBud", body: labelFor("notification_type", payload.notificationType) };
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function headers(accessToken: string | undefined): Record<string, string> {
  const result: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const token = accessToken?.trim();
  if (token) {
    result.Authorization = `Bearer ${token}`;
  }
  return result;
}

/** One POST with a timeout. Resolves to parsed JSON, or null on any failure. */
async function postJson(url: string, body: unknown, options: ExpoClientOptions): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? EXPO_PUSH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: headers(options.accessToken),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    return (await response.json()) as unknown;
  } catch {
    // Timeout, network error or invalid JSON. Drop the cause: it may echo the request.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends messages in requests of at most 100. Returns one result per message,
 * in input order. A failed request maps every message in it to `provider_error`
 * with an `unknown` outcome: Expo may already have accepted it.
 */
export async function sendExpoPushMessages(
  messages: readonly ExpoPushMessage[],
  options: ExpoClientOptions = {},
): Promise<ExpoTicketResult[]> {
  const results: ExpoTicketResult[] = [];
  for (const part of chunk(messages, EXPO_SEND_CHUNK_SIZE)) {
    const body = part.map((message) => ({
      to: message.to,
      ...(message.display ?? expoNotificationText(message.payload)),
      data: message.payload,
      sound: "default",
      // Android: land on the push group's channel and wake the device so a
      // HIGH-importance channel shows a heads-up banner (D-W14-13). iOS maps
      // "high" to APNs priority 10, which Expo already uses for alerts.
      channelId: expoAndroidChannelFor(message.payload.notificationType),
      priority: "high",
    }));
    const json = await postJson(EXPO_PUSH_SEND_URL, body, options);
    const tickets = (json as { data?: unknown } | null)?.data;
    for (let i = 0; i < part.length; i += 1) {
      const ticket = Array.isArray(tickets) ? (tickets[i] as Record<string, unknown> | undefined) : undefined;
      if (ticket?.status === "ok" && typeof ticket.id === "string" && ticket.id) {
        results.push({ ok: true, ticketId: ticket.id });
      } else {
        results.push(ticketFailure(ticket));
      }
    }
  }
  return results;
}

/**
 * Fetches receipts in requests of at most 1,000 ids. Ids Expo has no receipt
 * for yet (or whose request failed) are absent from the map.
 */
export async function getExpoPushReceipts(
  ticketIds: readonly string[],
  options: ExpoClientOptions = {},
): Promise<Map<string, ExpoReceiptResult>> {
  const results = new Map<string, ExpoReceiptResult>();
  for (const part of chunk(ticketIds, EXPO_RECEIPT_CHUNK_SIZE)) {
    const json = await postJson(EXPO_PUSH_RECEIPTS_URL, { ids: part }, options);
    const data = (json as { data?: unknown } | null)?.data;
    if (!data || typeof data !== "object") continue;
    for (const id of part) {
      const receipt = (data as Record<string, unknown>)[id] as Record<string, unknown> | undefined;
      if (receipt?.status === "ok") {
        results.set(id, { ok: true });
      } else if (receipt?.status === "error") {
        results.set(id, { ok: false, failureCategory: categoryFor(receipt) });
      }
    }
  }
  return results;
}
