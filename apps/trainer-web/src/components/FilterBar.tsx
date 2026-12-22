import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { FilterDropdown, type FilterDropdownProps } from "./FilterDropdown";

export type { FilterOption } from "./FilterDropdown";

type Props = {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  status: FilterDropdownProps;
  adherence: FilterDropdownProps;
  goal: FilterDropdownProps;
  renewal: FilterDropdownProps;
  /** Quick filter: clients with something waiting for the trainer. */
  updates?: { active: boolean; onToggle: () => void };
  /** Quick filter: clients the trainer has paused. */
  paused?: { active: boolean; onToggle: () => void };
  /** Order of the list. A choice, not a filter. */
  sort?: {
    value: string;
    options: Array<{ value: string; label: string }>;
    onChange: (value: string) => void;
  };
  showClear: boolean;
  onClear: () => void;
  /** Right end of the same row (the Current/Ended switch, D-W8-13). */
  trailing?: ReactNode;
};

/**
 * Clients toolbar (frames 136 and 140, D-W8-13): one row with search, the
 * Status / Adherence / Goal / Renewal dropdowns, then `trailing` at the right.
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
  sort,
  showClear,
  onClear,
  trailing,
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
          <FilterDropdown {...status} />
          <FilterDropdown {...adherence} />
          <FilterDropdown {...goal} />
          <FilterDropdown {...renewal} />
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
        {sort ? (
          <label className="filter-sort">
            <span>Sort</span>
            <select
              value={sort.value}
              onChange={(e) => sort.onChange(e.target.value)}
            >
              {sort.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {trailing ? <div className="filter-bar-trailing">{trailing}</div> : null}
      </div>
    </div>
  );
}
