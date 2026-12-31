import { Check, ChevronDown, Search } from "lucide-react";
import {
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { ControlContext } from "./controlContext";
import { floatsIn, useFloating } from "./useFloating";

export type SelectOption = {
  value: string;
  label: string;
  /** A second, quieter line, when the name alone does not tell two choices apart. */
  hint?: string;
};

export type SelectInputProps = {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<SelectOption>;
  /** As wide as its longest choice: beside a word, or in a toolbar. */
  fit?: boolean;
  /** Inside a table cell: the box shows on hover and focus only. */
  quiet?: boolean;
  /** Shown while nothing is chosen. */
  placeholder?: string;
  /** Choices for what was typed; by default those whose name has it. Turns the search box on. */
  search?: (typed: string) => ReadonlyArray<SelectOption>;
  searchPlaceholder?: string;
  inputRef?: Ref<HTMLButtonElement>;
  id?: string;
  name?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  onBlur?: () => void;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "data-testid"?: string;
};

/** A list longer than this gets a search box. */
const SEARCH_ABOVE = 12;
const PAGE = 8;

const fold = (text: string) => text.toLocaleLowerCase("en-IN");
const hasFinePointer = () => window.matchMedia?.("(pointer: fine)").matches ?? true;

/**
 * One choice from a list. The button keeps the focus while the list is open: arrows,
 * Home and End move, typing jumps to a name, Enter picks, Tab picks and goes on,
 * Escape closes.
 */
export function SelectInput({
  value,
  onChange,
  options,
  fit = false,
  quiet = false,
  placeholder = "Choose",
  search,
  searchPlaceholder = "Search",
  inputRef,
  name,
  className = "",
  disabled = false,
  required,
  onBlur,
  ...rest
}: SelectInputProps) {
  const control = useContext(ControlContext);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const jump = useRef({ text: "", when: 0 });
  /** The keyboard moved or typed since the list opened, so Tab takes the row it is on. */
  const moved = useRef(false);
  const listId = `${useId()}-list`;
  useImperativeHandle(inputRef, () => buttonRef.current!, []);

  const chosen = options.find((option) => option.value === value);
  const searchable = Boolean(search) || options.length > SEARCH_ABOVE;
  const shown = useMemo(() => {
    const text = typed.trim();
    if (!text) return options;
    if (search) return search(text);
    return options.filter((option) => fold(`${option.label} ${option.hint ?? ""}`).includes(fold(text)));
  }, [options, search, typed]);
  const current = Math.min(at, shown.length - 1);
  const longest = useMemo(
    () => (fit ? options.reduce((max, o) => (o.label.length > max.length ? o.label : max), "") : undefined),
    [fit, options],
  );

  function show(text = "") {
    if (disabled) return;
    moved.current = Boolean(text);
    setTyped(text);
    setAt(text ? 0 : Math.max(options.findIndex((option) => option.value === value), 0));
    setOpen(true);
    // Safari does not focus a button that is pressed, and the keys go to what has the focus.
    buttonRef.current?.focus({ preventScroll: true });
  }

  function close({ refocus = true } = {}) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  }

  function pick(option: SelectOption | undefined) {
    if (!option) return;
    close();
    if (option.value !== value) onChange(option.value);
  }

  function leave() {
    close({ refocus: false });
    // From the search box the button has no focus left to lose.
    if (document.activeElement === searchRef.current) onBlur?.();
  }

  useFloating(open, leave, buttonRef, boxRef);

  // With a mouse the search box is ready to type in; a touch keyboard waits for a tap.
  useEffect(() => {
    const box = searchRef.current;
    if (!open || !searchable || !box || !(hasFinePointer() || moved.current)) return;
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }, [open, searchable]);

  // Only the list moves to show the row, never the page behind it.
  useEffect(() => {
    const list = listRef.current;
    const row = open ? list?.children[current] : undefined;
    if (!list || !(row instanceof HTMLElement)) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top + row.offsetHeight - list.clientHeight;
    }
  }, [open, current, shown]);

  /** Typing on the button jumps to the next name that starts with it. */
  function jumpTo(key: string, from: number) {
    const now = Date.now();
    const text = now - jump.current.when > 700 ? key : jump.current.text + key;
    jump.current = { text, when: now };
    const start = text.length === 1 ? from + 1 : from;
    for (let step = 0; step < options.length; step += 1) {
      const index = (start + step) % options.length;
      if (fold(options[index]!.label).startsWith(fold(text))) return setAt(index);
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    const letter = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
    const inSearch = event.target === searchRef.current;
    const done = () => {
      // A dialog or panel around the field must not hear these.
      event.preventDefault();
      event.stopPropagation();
    };
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        done();
        show();
      } else if (letter && searchable) {
        done();
        show(key);
      } else if (letter) {
        done();
        show();
        moved.current = true;
        jumpTo(key, Math.max(options.indexOf(chosen!), 0) - 1);
      }
      return;
    }
    const last = shown.length - 1;
    if (key === "ArrowDown") setAt(current >= last ? 0 : current + 1);
    else if (key === "ArrowUp") setAt(current <= 0 ? last : current - 1);
    else if (key === "PageDown") setAt(Math.min(current + PAGE, last));
    else if (key === "PageUp") setAt(Math.max(current - PAGE, 0));
    else if (key === "Home" && !inSearch) setAt(0);
    else if (key === "End" && !inSearch) setAt(last);
    else if (key === "Enter" || (key === " " && !inSearch)) pick(shown[current]);
    else if (key === "Escape") close();
    else if (key === "Tab") {
      // From the search box the focus goes back to the button first, then moves on.
      if (moved.current && shown[current]) pick(shown[current]);
      else close();
      return;
    } else if (letter && !inSearch) jumpTo(key, current);
    else return event.stopPropagation();
    moved.current = true;
    done();
  }

  const activeId = shown[current] ? `${listId}-${current}` : undefined;
  const list = {
    "aria-controls": open ? listId : undefined,
    "aria-activedescendant": open ? activeId : undefined,
    "aria-expanded": open,
  };

  return (
    <span
      className={`ui-select${fit ? " is-fit" : ""}${quiet ? " is-quiet" : ""}${open ? " is-open" : ""} ${className}`.trim()}
    >
      <button
        {...control}
        {...rest}
        {...list}
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-required={required || undefined}
        disabled={disabled}
        data-value={value}
        data-longest={longest}
        onClick={() => (open ? close() : show())}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          if (!boxRef.current?.contains(event.relatedTarget)) onBlur?.();
        }}
      >
        <span className={chosen ? "ui-select-v" : "ui-select-v ui-ph"}>
          {chosen?.label ?? placeholder}
        </span>
      </button>
      <ChevronDown className="ui-i" strokeWidth={1.75} aria-hidden />
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {open
        ? createPortal(
            <div ref={boxRef} className="ui-float ui-options">
              {searchable ? (
                <span className="ui-options-find">
                  <Search className="ui-i" strokeWidth={1.75} aria-hidden />
                  <input
                    ref={searchRef}
                    type="text"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-label={searchPlaceholder}
                    {...list}
                    autoComplete="off"
                    placeholder={searchPlaceholder}
                    value={typed}
                    onChange={(event) => {
                      moved.current = event.target.value.trim() !== "";
                      setTyped(event.target.value);
                      setAt(0);
                    }}
                    onKeyDown={onKeyDown}
                  />
                </span>
              ) : null}
              <ul
                ref={listRef}
                id={listId}
                role="listbox"
                aria-label={rest["aria-label"] ?? "Choices"}
                // The button (or the search box) keeps the focus while the list is used.
                onMouseDown={(event) => event.preventDefault()}
              >
                {shown.map((option, index) => (
                  <li
                    key={option.value}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={option.value === value}
                    data-value={option.value}
                    className={index === current ? "ui-option is-at" : "ui-option"}
                    onPointerMove={() => {
                      if (index !== current) setAt(index);
                    }}
                    onClick={() => pick(option)}
                  >
                    <span className="ui-option-text">
                      {option.label}
                      {option.hint ? <small>{option.hint}</small> : null}
                    </span>
                    {option.value === value ? <Check size={16} strokeWidth={2} aria-hidden /> : null}
                  </li>
                ))}
              </ul>
              {shown.length === 0 ? <p className="ui-options-none">No match for “{typed.trim()}”</p> : null}
            </div>,
            floatsIn(buttonRef.current),
          )
        : null}
    </span>
  );
}
