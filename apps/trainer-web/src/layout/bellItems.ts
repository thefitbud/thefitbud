import type { CoachAsk, Notification } from "@fitbud/contracts";
import { labelFor, trainerNotificationCopy } from "@fitbud/core";
import type { BellItem } from "../components/NotificationPopover";
import { askDateLabel, askItemLabel } from "../lib/coachAskOrder";

/**
 * Z14-16 (D-W14-23 b, g): the web bell rows for clients' meal-log changes.
 * Unread only, newest first, at most five. The title is the same shared copy the
 * push and the trainer app show. The link opens that client's Activity on the
 * meal day with the entry's panel open (a removed entry: the day only).
 */
export function logEditBellItems(
  notifications: readonly Notification[],
  names: ReadonlyMap<string, string>,
  today: string,
): BellItem[] {
  return notifications
    .filter(
      (row) =>
        row.type === "trainer_client_log_edited" &&
        !row.readAt &&
        row.coachingRelationshipId &&
        row.logEdit,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5)
    .map((row) => {
      const edit = row.logEdit!;
      const rel = row.coachingRelationshipId!;
      const query = new URLSearchParams({ date: edit.mealDate });
      if (edit.action === "edited") query.set("entry", edit.entryId);
      const copy = trainerNotificationCopy(
        "trainer_client_log_edited",
        names.get(rel) ?? row.clientDisplayName,
        { logEdit: edit, today },
      );
      return {
        id: `log-${row.id}`,
        kind: "log" as const,
        title: copy.title,
        body: copy.body,
        at: row.createdAt,
        href: `/clients/${rel}/activity?${query.toString()}`,
      };
    });
}

function firstName(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first && !/^clients?$/i.test(first) && !first.includes("_") ? first : null;
}

/** D-TWF1-6c: bell copy built here (core copy is shared with mobile and the API push): first name only, no pronouns. */
export function bellRowCopy(
  kind: "ask" | "checkin",
  clientName: string | null | undefined,
  ask?: CoachAsk,
): { title: string; body: string } {
  const first = firstName(clientName);
  if (kind === "ask") {
    return {
      title: first ? `${first} asked on WhatsApp` : "Asked on WhatsApp",
      body: ask
        ? [labelFor("coach_ask_topic", ask.topic), askItemLabel(ask), askDateLabel(ask)]
            .filter(Boolean)
            .join(" · ")
        : "Open the item asked about.",
    };
  }
  return {
    title: first ? `${first} sent a check-in` : "Check-in submitted",
    body: "Review when you're ready.",
  };
}
