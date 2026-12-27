import type { PlanContent } from "@fitbud/contracts";
import { PhonePreviewDialog } from "../phone/PhonePreview";

/** The plan on the client's phone, opened on the day being edited. */
export function PlanPreview({
  content,
  clientName,
  planName,
  half,
  weekday,
  onClose,
}: {
  content: PlanContent;
  clientName?: string;
  planName?: string;
  half: "workout" | "nutrition";
  /** Left out when no one weekday is being edited. */
  weekday?: number;
  onClose: () => void;
}) {
  return (
    <PhonePreviewDialog
      title={`Preview as ${clientName ?? "client"}`}
      kind="plan"
      content={content}
      planName={planName}
      weekday={weekday}
      tab={half === "workout" ? "workout" : "diet"}
      onClose={onClose}
    />
  );
}
