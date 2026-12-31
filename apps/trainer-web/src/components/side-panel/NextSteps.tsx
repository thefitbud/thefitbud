import { ArrowRight, ChevronRight } from "lucide-react";
import { Button } from "../Button";

export type NextClient = { name: string; onOpen: () => void };

/**
 * The panel's footer once something is resolved: what is left, and the way on
 * (D-WEB-48). It is there at once, beside Undo, so nobody waits for a countdown.
 * The client's next open item comes first, then the next client, then Close.
 */
export function NextSteps({
  text,
  nextItem = null,
  nextClient = null,
  onClose,
  textTestId,
}: {
  text: string | null;
  nextItem?: { label: string; onOpen: () => void } | null;
  nextClient?: NextClient | null;
  onClose: () => void;
  textTestId?: string;
}) {
  return (
    <div className="drawer-foot sp-foot sp-next">
      {text ? (
        <p className="sp-foot-summary" data-testid={textTestId}>
          {text}
        </p>
      ) : null}
      <div className="sp-actions">
        {nextItem ? (
          <Button variant="primary" onClick={nextItem.onOpen}>
            <span>Next: {nextItem.label}</span>
            <ChevronRight size={16} strokeWidth={2} aria-hidden />
          </Button>
        ) : (
          <>
            <Button variant={nextClient ? "secondary" : "primary"} onClick={onClose}>
              Close
            </Button>
            {nextClient ? (
              <Button
                variant="primary"
                data-testid="panel-next-client"
                onClick={nextClient.onOpen}
              >
                <span>Next client: {nextClient.name}</span>
                <ArrowRight size={16} strokeWidth={2} aria-hidden />
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
