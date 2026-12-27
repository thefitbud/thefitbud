import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Field } from "../ui";
import { parseText, type Parsed } from "./cells";

/** A pause in typing saves too, so the header never says "Saved" over a half-kept cell. */
export const CELL_PAUSE_MS = 700;

/**
 * Text being typed into a plan field. It reaches the plan on Enter, on leaving the
 * field or after a pause, as one undo step. Something the field cannot take stays in
 * it with a short line, and the plan keeps the last good value.
 */
function useTypedField<T>({
  text,
  parse,
  onCommit,
  keepOnPause,
  lines = false,
}: {
  text: string;
  parse: (raw: string) => Parsed<T>;
  onCommit: (value: T) => void;
  /** False for a value that may be half typed and would take something away. */
  keepOnPause?: (value: T) => boolean;
  /** Enter starts a new line instead of finishing. */
  lines?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kept = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ text, parse, onCommit, keepOnPause });
  latest.current = { text, parse, onCommit, keepOnPause };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function commit(raw: string, final: boolean): boolean {
    window.clearTimeout(timer.current);
    const now = latest.current;
    const parsed = now.parse(raw);
    if ("error" in parsed) {
      if (final) setError(parsed.error);
      return false;
    }
    if (!final && now.keepOnPause?.(parsed.value) === false) return false;
    setError(null);
    if (raw.trim() !== now.text && raw !== kept.current) {
      kept.current = raw;
      now.onCommit(parsed.value);
    }
    return true;
  }

  function finish(): boolean {
    if (draft === null) return true;
    if (!commit(draft, true)) return false;
    kept.current = null;
    setDraft(null);
    return true;
  }

  return {
    error,
    inputProps: {
      value: draft ?? text,
      "aria-invalid": error ? (true as const) : undefined,
      onChange: (event: { target: { value: string } }) => {
        const raw = event.target.value;
        setDraft(raw);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => commit(raw, false), CELL_PAUSE_MS);
      },
      onBlur: () => void finish(),
      onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !lines) {
          event.preventDefault();
          if (finish()) event.currentTarget.select();
        } else if (event.key === "Escape" && (draft !== null || error)) {
          // Back to what the plan holds; a second Escape closes whatever is around it.
          event.stopPropagation();
          window.clearTimeout(timer.current);
          kept.current = null;
          setDraft(null);
          setError(null);
        }
      },
    },
  };
}

/** One value in a builder table, edited where it is read. */
export function CellInput<T>({
  text,
  label,
  col,
  parse,
  onCommit,
  keepOnPause,
  hint,
  inputMode = "text",
  maxLength,
  wide = false,
}: {
  text: string;
  /** "Reps for Goblet squat" */
  label: string;
  /** Up and Down arrows move between cells with the same name. */
  col: string;
  parse: (raw: string) => Parsed<T>;
  onCommit: (value: T) => void;
  keepOnPause?: (value: T) => boolean;
  /** An example, shown while the empty cell has the cursor. */
  hint?: string;
  inputMode?: "text" | "numeric" | "decimal";
  maxLength?: number;
  /** Left-aligned, for words. */
  wide?: boolean;
}) {
  const errorId = useId();
  const [focused, setFocused] = useState(false);
  const { error, inputProps } = useTypedField({ text, parse, onCommit, keepOnPause });
  return (
    <span className="pb-cell">
      <input
        type="text"
        className={wide ? "pb-in is-text" : "pb-in"}
        data-col={col}
        data-plan-field
        aria-label={label}
        aria-describedby={error ? errorId : undefined}
        inputMode={inputMode}
        maxLength={maxLength}
        autoComplete="off"
        placeholder={focused && hint ? hint : "–"}
        {...inputProps}
        onFocus={(event) => {
          setFocused(true);
          event.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          inputProps.onBlur();
        }}
      />
      {error ? (
        <span id={errorId} className="pb-cell-err" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** A longer note: a coach cue, or the swaps a meal allows. */
export function NoteInput({
  value,
  label,
  help,
  placeholder,
  onCommit,
}: {
  value: string;
  label: string;
  help: string;
  placeholder: string;
  onCommit: (value: string | null) => void;
}) {
  const { inputProps } = useTypedField<string | null>({
    text: value,
    parse: parseText,
    onCommit,
    lines: true,
  });
  return (
    <Field label={label} help={help}>
      <textarea
        className="ui-textarea"
        rows={3}
        maxLength={2000}
        aria-label={label}
        placeholder={placeholder}
        {...inputProps}
      />
    </Field>
  );
}

/** A workout's or meal's name, edited in place and never left blank. */
export function NameInput({
  value,
  label,
  maxLength,
  onCommit,
  inputRef,
}: {
  value: string;
  label: string;
  maxLength: number;
  onCommit: (name: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const errorId = useId();
  const { error, inputProps } = useTypedField<string>({
    text: value,
    parse: (raw) => (raw.trim() ? { value: raw.trim() } : { error: "Add a name to save it." }),
    onCommit,
  });
  return (
    <span className="pb-name">
      <span className="pb-grow" data-text={inputProps.value || " "}>
        <input
          ref={inputRef as RefObject<HTMLInputElement>}
          type="text"
          size={1}
          data-plan-field
          aria-label={label}
          aria-describedby={error ? errorId : undefined}
          maxLength={maxLength}
          autoComplete="off"
          {...inputProps}
        />
      </span>
      {error ? (
        <span id={errorId} className="pb-cell-err" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** Up and Down go to the same column in the next row, as in a sheet. */
export function moveBetweenRows(event: KeyboardEvent<HTMLElement>): void {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  const from = event.target;
  if (!step || !(from instanceof HTMLElement) || !from.dataset.col) return;
  const cells = [
    ...(from.closest("table")?.querySelectorAll<HTMLElement>(`[data-col="${from.dataset.col}"]`) ??
      []),
  ];
  const next = cells[cells.indexOf(from) + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

/** A field in the plan that holds something it cannot save. Focuses it, if there is one. */
export function focusUnsavedField(root: HTMLElement | null): boolean {
  const field = root?.querySelector<HTMLElement>('[data-plan-field][aria-invalid="true"]');
  field?.focus();
  return Boolean(field);
}
