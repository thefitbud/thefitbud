import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  useContext,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { formatCivilDate } from "@fitbud/core";
import {
  MONTHS,
  WEEKDAYS,
  clamp,
  isCivil,
  localToday,
  monthName,
  monthOf,
  shiftDays,
  shiftMonth,
  shiftMonths,
  weekdayIndex,
  weeksOf,
} from "./calendar";
import { ControlContext } from "./controlContext";
import { floatsIn, useFloating } from "./useFloating";

export type DateInputProps = {
  /** Civil date, `2026-10-21`, or empty. */
  value: string;
  onChange: (value: string) => void;
  /** The first and last day that can be chosen. */
  min?: string;
  max?: string;
  /** The date can be taken away again, e.g. in a filter. */
  clearable?: boolean;
  inputRef?: Ref<HTMLButtonElement>;
  id?: string;
  disabled?: boolean;
  onBlur?: () => void;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Reads "Wed 21 Oct", never a machine date. Opens our own calendar, the same in every browser. */
export function DateInput({
  value,
  onChange,
  min,
  max,
  clearable = false,
  inputRef,
  disabled = false,
  onBlur,
  "aria-describedby": describedBy,
  ...rest
}: DateInputProps) {
  const control = useContext(ControlContext);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const valueId = `${useId()}-value`;
  useImperativeHandle(inputRef, () => buttonRef.current!, []);

  function close({ refocus = true } = {}) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
    else onBlur?.();
  }

  useFloating(open, () => close({ refocus: false }), buttonRef, boxRef, { maxHeight: 420 });

  return (
    <span className={open ? "ui-input ui-date is-open" : "ui-input ui-date"}>
      <button
        {...control}
        {...rest}
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={
          [valueId, describedBy ?? control["aria-describedby"]].filter(Boolean).join(" ")
        }
        disabled={disabled}
        data-value={value}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open) return;
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        onBlur={(event) => {
          if (!open && !boxRef.current?.contains(event.relatedTarget)) onBlur?.();
        }}
      >
        <CalendarDays className="ui-i" strokeWidth={1.75} aria-hidden />
        <span id={valueId} className={value ? undefined : "ui-ph"}>
          {value ? formatCivilDate(value) : "Choose a date"}
        </span>
      </button>
      {open
        ? createPortal(
            <div ref={boxRef} className="ui-float ui-cal-box">
              <Calendar
                value={value}
                min={min}
                max={max}
                onPick={(next) => {
                  close();
                  if (next !== value) onChange(next);
                }}
                onClear={clearable && value ? () => (close(), onChange("")) : undefined}
                onClose={close}
              />
            </div>,
            floatsIn(buttonRef.current),
          )
        : null}
    </span>
  );
}

function Calendar({
  value,
  min,
  max,
  onPick,
  onClear,
  onClose,
}: {
  value: string;
  min?: string;
  max?: string;
  onPick: (value: string) => void;
  onClear?: () => void;
  onClose: () => void;
}) {
  const today = localToday();
  const start = clamp(isCivil(value) ? value : today, min, max);
  /** The day the arrow keys stand on. */
  const [day, setDay] = useState(start);
  const [month, setMonth] = useState(monthOf(start));
  const [byYear, setByYear] = useState(false);
  const [turn, setTurn] = useState<"next" | "back" | "none">("none");
  const rootRef = useRef<HTMLDivElement>(null);
  /** Move the focus to the day after this render: on opening and after an arrow key. */
  const focusDay = useRef(true);

  const year = month.slice(0, 4);
  const outside = (civil: string) => Boolean((min && civil < min) || (max && civil > max));
  const monthOutside = (at: string) =>
    Boolean((min && at < monthOf(min)) || (max && at > monthOf(max)));
  const step = (by: number) => shiftMonth(month, byYear ? by * 12 : by);
  const canStep = (by: number) => {
    const to = step(by);
    if (!byYear) return !monthOutside(to);
    const target = to.slice(0, 4);
    return !((min && target < min.slice(0, 4)) || (max && target > max.slice(0, 4)));
  };

  useLayoutEffect(() => {
    if (!focusDay.current) return;
    focusDay.current = false;
    rootRef.current?.querySelector<HTMLElement>('[data-date][tabindex="0"]')?.focus({ preventScroll: true });
  });

  function show(next: string) {
    if (next !== month) setTurn(next > month ? "next" : "back");
    setMonth(next);
  }

  function moveTo(next: string) {
    const to = clamp(next, min, max);
    focusDay.current = true;
    setDay(to);
    show(monthOf(to));
  }

  function turnPage(by: number) {
    const next = step(by);
    show(next);
    // The keyboard stands on the same day of the new month.
    setDay((prev) => clamp(shiftMonths(prev, byYear ? by * 12 : by), min, max));
  }

  function onKeyDown(event: KeyboardEvent) {
    const onDay =
      event.target === rootRef.current || (event.target as HTMLElement).dataset.date;
    const moves: Record<string, () => string> = {
      ArrowLeft: () => shiftDays(day, -1),
      ArrowRight: () => shiftDays(day, 1),
      ArrowUp: () => shiftDays(day, -7),
      ArrowDown: () => shiftDays(day, 7),
      Home: () => shiftDays(day, -weekdayIndex(day)),
      End: () => shiftDays(day, 6 - weekdayIndex(day)),
      PageUp: () => shiftMonths(day, event.shiftKey ? -12 : -1),
      PageDown: () => shiftMonths(day, event.shiftKey ? 12 : 1),
    };
    if (event.key === "Escape") onClose();
    else if (event.key === "Tab") cycle(event.shiftKey);
    else if (onDay && moves[event.key]) moveTo(moves[event.key]!());
    // Enter and Space press the button they are on; the page around must not hear them.
    else return event.stopPropagation();
    event.preventDefault();
    event.stopPropagation();
  }

  /** Tab stays inside until a day is chosen or Escape closes the calendar. */
  function cycle(back: boolean) {
    const stops = [
      ...(rootRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []),
    ].filter((el) => el.tabIndex >= 0);
    const at = stops.indexOf(document.activeElement as HTMLButtonElement);
    stops[(at + (back ? -1 : 1) + stops.length) % stops.length]?.focus();
  }

  const heading = byYear ? year : monthName(month);
  return (
    <div
      ref={rootRef}
      className="ui-cal"
      role="dialog"
      aria-label="Choose a date"
      // Keeps the focus, and so the keys, when the pressed part cannot take it.
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className="ui-cal-h">
        <button
          type="button"
          className="ui-cal-title"
          aria-label={`${heading}. ${byYear ? "Show the days" : "Choose another month"}`}
          onClick={() => {
            setTurn("none");
            setByYear((on) => !on);
          }}
        >
          <span aria-live="polite">{heading}</span>
        </button>
        <button
          type="button"
          className="ui-cal-step"
          aria-label={byYear ? "Previous year" : "Previous month"}
          aria-disabled={!canStep(-1)}
          onClick={() => canStep(-1) && turnPage(-1)}
        >
          <ChevronLeft size={18} strokeWidth={1.75} aria-hidden />
        </button>
        <button
          type="button"
          className="ui-cal-step"
          aria-label={byYear ? "Next year" : "Next month"}
          aria-disabled={!canStep(1)}
          onClick={() => canStep(1) && turnPage(1)}
        >
          <ChevronRight size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      {byYear ? (
        <div key={year} className="ui-cal-months" data-turn={turn}>
          {MONTHS.map((label, index) => {
            const at = `${year}-${pad(index + 1)}`;
            return (
              <button
                key={at}
                type="button"
                aria-label={`${label} ${year}`}
                aria-pressed={at === monthOf(day)}
                disabled={monthOutside(at)}
                onClick={() => {
                  setByYear(false);
                  setTurn("none");
                  moveTo(`${at}-${day.slice(8)}` > `${at}-28` ? `${at}-28` : `${at}-${day.slice(8)}`);
                }}
              >
                {label.slice(0, 3)}
              </button>
            );
          })}
        </div>
      ) : (
        <table key={month} className="ui-cal-days" data-turn={turn} aria-label={heading}>
          <thead>
            <tr>
              {WEEKDAYS.map((name) => (
                <th key={name} scope="col" abbr={name}>
                  {name.slice(0, 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week, row) => (
              <tr key={row}>
                {week.map((civil, column) => (
                  <td key={column}>
                    {civil ? (
                      <button
                        type="button"
                        data-date={civil}
                        tabIndex={civil === day ? 0 : -1}
                        aria-label={formatCivilDate(civil)}
                        aria-pressed={civil === value}
                        aria-current={civil === today ? "date" : undefined}
                        disabled={outside(civil)}
                        onClick={() => onPick(civil)}
                      >
                        {Number(civil.slice(8))}
                      </button>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="ui-cal-f">
        <button type="button" disabled={outside(today)} onClick={() => onPick(today)}>
          Today
        </button>
        {onClear ? (
          <button type="button" onClick={onClear}>
            Clear date
          </button>
        ) : null}
      </div>
    </div>
  );
}
