import type { AttentionGroup } from "../../lib/attentionIssueLine";
import { ExceptionDrawer } from "../ExceptionDrawer";
import type { useClientPanel } from "./useClientPanel";

/** The open client's panel, beside whichever list it was opened from (D-WEB-41). */
export function ClientPanel({
  panel,
  rows,
  onClose,
  onChanged,
}: {
  panel: ReturnType<typeof useClientPanel>;
  /** The clients on the page, for the name before the panel has loaded it. */
  rows: ReadonlyArray<{ group: AttentionGroup }>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { clientId, exceptionId, nextClient } = panel;
  if (!clientId && !exceptionId) return null;
  const group = rows.find((row) => row.group.relationshipId === clientId)?.group;
  return (
    <ExceptionDrawer
      key={clientId ? `client:${clientId}` : exceptionId}
      exceptionId={exceptionId}
      relationshipId={clientId}
      openSeq={panel.openSeq}
      knownClientName={group?.traineeDisplayName ?? null}
      onClose={onClose}
      onChanged={onChanged}
      nextClient={
        nextClient ? { name: nextClient.name, onOpen: () => panel.openClient(nextClient.id) } : null
      }
    />
  );
}
