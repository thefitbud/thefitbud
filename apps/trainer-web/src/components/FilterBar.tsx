import { Search } from "lucide-react";
import { FilterDropdown, type FilterDropdownProps } from "./FilterDropdown";

export type { FilterOption } from "./FilterDropdown";

type Props = {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  goal: FilterDropdownProps;
  /** These three describe current coaching; the Ended list leaves them out. */
  status?: FilterDropdownProps;
  adherence?: FilterDropdownProps;
  renewal?: FilterDropdownProps;
  /** Quick filter: clients with something waiting for the trainer. */
  updates?: { active: boolean; onToggle: () => void };
  /** Quick filter: clients the trainer has paused. */
  paused?: { active: boolean; onToggle: () => void };
  showClear: boolean;
  onClear: () => void;
};

/**
 * Clients toolbar (frames 136 and 140, D-W8-13): one row with search, the
 * Status / Adherence / Goal / Renewal dropdowns.
 */
export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = "Search clients",
  status,
  adherence,
  goal,
  renewal,
  updates,
  paused,
  showClear,
  onClear,
}: Props) {
  return (
    <div className="filter-bar" data-testid="filter-bar">
      <div className="filter-bar-row">
        <label className="filter-search">
          <Search size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className="sr-only">Search</span>
          <input
            type="search"
            value={search}
            placeholder={searchPlaceholder}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </label>
        <div className="filter-dropdowns" role="group" aria-label="Filters">
          {status ? <FilterDropdown {...status} /> : null}
          {adherence ? <FilterDropdown {...adherence} /> : null}
          <FilterDropdown {...goal} />
          {renewal ? <FilterDropdown {...renewal} /> : null}
          {updates ? (
            <button
              type="button"
              className={`filter-toggle${updates.active ? " is-on" : ""}`}
              aria-pressed={updates.active}
              onClick={updates.onToggle}
            >
              Updates
            </button>
          ) : null}
          {paused ? (
            <button
              type="button"
              className={`filter-toggle${paused.active ? " is-on" : ""}`}
              aria-pressed={paused.active}
              onClick={paused.onToggle}
            >
              Paused
            </button>
          ) : null}
          {showClear ? (
            <button type="button" className="filter-clear link" onClick={onClear}>
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
