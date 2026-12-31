import { useRef } from "react";
import { useGlide } from "./useGlide";

export type TabItem = {
  id: string;
  label: string;
  count?: number;
};

type Props = {
  items: TabItem[];
  value: string;
  onChange?: (id: string) => void;
  "aria-label": string;
};

/** Page sections. An ink underline slides to the active one. Counts stay neutral. */
export function Tabs({ items, value, onChange, "aria-label": ariaLabel }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  useGlide(boxRef);
  return (
    <div ref={boxRef} className="ui-tabs" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={selected ? "is-on" : undefined}
            onClick={() => onChange?.(item.id)}
          >
            {item.label}
            {item.count !== undefined ? <span className="ui-tabs-n">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
