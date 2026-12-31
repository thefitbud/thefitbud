import type { TemplateUsedBy } from "@fitbud/contracts";
import type { ApplyClient } from "./shared";

/**
 * "Used by" cell (W-168): how many clients, from the list response's `usedBy`. "Not used yet" only when the count really is 0
 * (D-WEB-2); a row with no `usedBy` at all (forms) shows a dash.
 */
export function UsedByCell({
  usedBy,
  clients,
}: {
  usedBy: TemplateUsedBy | null | undefined;
  clients: ApplyClient[];
}) {
  if (!usedBy) {
    return (
      <span className="templates-used-none" data-testid="used-by-unknown">
        —
      </span>
    );
  }
  if (usedBy.count === 0) {
    return (
      <span className="templates-used-none" data-testid="used-by-empty">
        Not used yet
      </span>
    );
  }
  const everyone = clients.length > 1 && usedBy.count === clients.length;
  return (
    <span className="templates-used-n" data-testid="used-by">
      {everyone ? "All clients" : usedBy.count === 1 ? "1 client" : `${usedBy.count} clients`}
    </span>
  );
}
