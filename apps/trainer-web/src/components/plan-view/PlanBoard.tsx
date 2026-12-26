import type { ReactNode } from "react";
import "./plan-view.css";

export type BoardItem = { id: string; title: string; meta: string };
export type BoardColumn = {
  id: string;
  title: string;
  name: string;
  /** "12 sets" or "461 kcal" */
  meta?: string;
  items: readonly BoardItem[];
  /** Shown when there is nothing in the column. */
  empty?: string;
};

/**
 * A whole week of workouts, or a whole day of meals, side by side. Read-only
 * unless the builder passes `onOpenItem` / `onOpenColumn` / `foot`.
 */
export function PlanBoard({
  columns,
  label,
  tone = "workout",
  selected,
  onOpenColumn,
  onOpenItem,
  foot,
}: {
  columns: readonly BoardColumn[];
  label: string;
  tone?: "workout" | "meal";
  selected?: string;
  onOpenColumn?: (id: string) => void;
  onOpenItem?: (columnId: string, itemId: string) => void;
  foot?: (column: BoardColumn) => ReactNode;
}) {
  return (
    // Focusable, because it scrolls sideways when the columns do not fit.
    <div className={`pv-board is-${tone}`} role="group" aria-label={label} tabIndex={0}>
      {columns.map((column) => {
        const head = (
          <>
            <b>{column.title}</b>
            <span>{column.name}</span>
            {column.meta ? <em>{column.meta}</em> : null}
          </>
        );
        return (
          <section
            key={column.id}
            className={`pv-col${column.id === selected ? " is-on" : ""}`}
            aria-label={`${column.title}, ${column.name}`}
          >
            {onOpenColumn ? (
              <button type="button" className="pv-col-h" onClick={() => onOpenColumn(column.id)}>
                {head}
              </button>
            ) : (
              <div className="pv-col-h">{head}</div>
            )}
            {column.items.length > 0 ? (
              <ul>
                {column.items.map((item) => {
                  const body = (
                    <>
                      <b>{item.title}</b>
                      <span>{item.meta}</span>
                    </>
                  );
                  return (
                    <li key={item.id}>
                      {onOpenItem ? (
                        <button
                          type="button"
                          className="pv-cell"
                          onClick={() => onOpenItem(column.id, item.id)}
                        >
                          {body}
                        </button>
                      ) : (
                        <div className="pv-cell">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : column.empty ? (
              <p className="pv-col-none">{column.empty}</p>
            ) : null}
            {foot ? <div className="pv-col-f">{foot(column)}</div> : null}
          </section>
        );
      })}
    </div>
  );
}
