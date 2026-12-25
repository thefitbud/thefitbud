import type { ReactNode } from "react";
import { BellButton } from "../../components/BellButton";
import { IconButton } from "../../components/IconTile";
import { Mast } from "../../components/Mast";
import { pillFromStatus, type IndicatorKind } from "../../sync/outboxCopy";
import { useApiReachable, useSyncView } from "../../sync/useSyncStatus";

/**
 * The sync button's state, from the same outbox view as `SyncIndicator`
 * (`useSyncView`, Z12-41): "Saved on phone" while a log waits, "Sending…"
 * while one is in flight, "Couldn't send" after a refusal. The button is
 * always there (TR-06a), so the idle state is "Synced". An outbox that could
 * not be read says so; it is never "Synced".
 */
export function useSyncButtonState(): { kind: IndicatorKind; label: string } {
  const view = useSyncView();
  const reachable = useApiReachable();
  if (!view) return { kind: "problem", label: "Couldn't check" };
  const pill = pillFromStatus(view.status);
  if (pill) return pill;
  // Nothing waiting but the API was last seen unreachable (TR-06e): the
  // button must not say "Synced" about a phone that can't reach FitBud.
  if (reachable === false) return { kind: "waiting", label: "Offline" };
  return { kind: "synced", label: "Synced" };
}

/** The sync button in the header block; its spoken name carries the state. */
export function SyncButton({ onPress }: { onPress: () => void }) {
  const syncState = useSyncButtonState();
  return (
    <IconButton
      round
      icon={syncState.kind === "synced" ? "cloudCheck" : syncState.kind === "problem" ? "cloudAlert" : "cloud"}
      accessibilityLabel={`Sync status, ${syncState.label}`}
      onPress={onPress}
    />
  );
}

/**
 * Today's header block: a greeting, the day shown, sync and notifications,
 * and the week strip (`children`).
 */
export function TodayHeader({
  title,
  eyebrow,
  unreadNotifications,
  onOpenSync,
  onOpenNotifications,
  children,
}: {
  title: string;
  /** `dayEyebrow(selectedDate, kind)` (`useDayState.ts`). */
  eyebrow: string;
  unreadNotifications: number;
  onOpenSync: () => void;
  onOpenNotifications: () => void;
  children?: ReactNode;
}) {
  return (
    <Mast
      title={title}
      subtitle={eyebrow}
      subtitleTestID="day-eyebrow"
      actions={
        <>
          <SyncButton onPress={onOpenSync} />
          <BellButton unread={unreadNotifications} onPress={onOpenNotifications} />
        </>
      }
    >
      {children}
    </Mast>
  );
}
