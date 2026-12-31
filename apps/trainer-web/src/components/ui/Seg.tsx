import { useRef, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { useGlide } from "./useGlide";

export type SegOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  /** How many there are, after the label. */
  count?: number | null;
};

type Props<T extends string> = {
  options: SegOption<T>[];
  /** Null while nothing is chosen yet. */
  value: T | null;
  onChange?: (value: T) => void;
  full?: boolean;
  /** The option Tab lands on, for moving the focus here. */
  focusRef?: Ref<HTMLButtonElement>;
  "aria-label": string;
};

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * One value among 2–5, in one closed pill; the dark part slides to the choice
 * (D-WEB-45). Labels never wrap. One Tab stop; the arrow keys choose.
 */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  full = false,
  focusRef,
  "aria-label": ariaLabel,
}: Props<T>) {
  const boxRef = useRef<HTMLDivElement>(null);
  useGlide(boxRef);
  const chosen = options.findIndex((option) => option.value === value);
  const stop = Math.max(chosen, 0);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = STEP[event.key];
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (!step || at < 0) return;
    event.preventDefault();
    const next = (at + step + options.length) % options.length;
    buttons[next]?.focus();
    onChange?.(options[next]!.value);
  }

  return (
    <div
      ref={boxRef}
      className={full ? "ui-seg is-full" : "ui-seg"}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={index === stop ? focusRef : undefined}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={index === stop ? 0 : -1}
          className={option.value === value ? "is-on" : undefined}
          onClick={() => {
            if (option.value !== value) onChange?.(option.value);
          }}
        >
          {option.icon}
          {option.label}
          {option.count != null ? (
            <>
              {" "}
              <span className="ui-seg-n">{option.count}</span>
            </>
          ) : null}
        </button>
      ))}
    </div>
  );
}
