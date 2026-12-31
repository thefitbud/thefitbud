import type { ReactNode } from "react";
import { SECTION_STATUS_LABEL, type SectionStatus } from "./sectionStatus";

/** Done / To do / Editing, said in words. */
export function SectionBadge({ status }: { status: SectionStatus }) {
  return (
    <span
      className={`cs-section-badge is-${status}`}
      data-testid="configure-section-badge"
    >
      {SECTION_STATUS_LABEL[status]}
    </span>
  );
}

/**
 * One row of the Coaching setup list (frames 148/149, W-IP07): title, summary
 * and state on the left, the fields on the right (`wide` puts the fields under
 * the label, for tables).
 */
export function AccordionSection({
  id,
  title,
  summary,
  status,
  children,
  error,
  wide = false,
}: {
  id: string;
  title: string;
  summary: string;
  status?: SectionStatus;
  children: ReactNode;
  error?: string | null;
  wide?: boolean;
}) {
  return (
    <div
      className={`configure-accordion cfg-row${wide ? " is-wide" : ""}${error ? " has-error" : ""}`}
      data-testid="configure-row"
    >
      <div className="cfg-row-label">
        <span className="configure-accordion-title">{title}</span>
        <span className="configure-accordion-summary">{summary}</span>
        {status ? <SectionBadge status={status} /> : null}
      </div>
      <div className="configure-accordion-body cfg-row-body" id={id}>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
