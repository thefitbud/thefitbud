import type { ResponsivenessResponse } from "@fitbud/contracts";
import { DetailRow } from "./DetailRow";
import { quietHoursLine, reminderLine } from "./model";

/** Read-only summary of how the client responds to reminders (TW-31 headline). */
export function RemindersRow({
  data,
  failed,
  divider,
}: {
  data: ResponsivenessResponse | null;
  failed: boolean;
  divider?: boolean;
}) {
  if (!data && !failed) return null;
  return (
    <DetailRow
      icon="bell"
      title="Reminders"
      accessibilityLabel="Reminders"
      divider={divider}
      lines={[
        data ? reminderLine(data) : "Couldn't load reminders.",
        data ? quietHoursLine(data) : null,
      ]}
    />
  );
}
