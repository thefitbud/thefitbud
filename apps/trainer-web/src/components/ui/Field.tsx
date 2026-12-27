import { CalendarDays, ChevronDown, CircleAlert } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { formatCivilDate } from "@fitbud/core";

type Control = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};

/** What a control inside a `Field` takes from it. */
export const ControlContext = createContext<Control>({});

type FieldProps = {
  label: string;
  /** Says "(optional)" beside the label. */
  optional?: boolean;
  help?: ReactNode;
  /** What is wrong, in words. Takes the place of the help line. */
  error?: string | null;
  /** Right of the label, e.g. a character count. */
  aside?: ReactNode;
  /** For a set of chips, a `Seg` or radios: the label names the group. */
  group?: boolean;
  /** The control's id, when a caller needs to know it. */
  id?: string;
  children: ReactNode;
};

/**
 * One labelled control: label, control, then help or the error. `TextInput`, `TextArea`,
 * `SelectInput` and `DateInput` inside it pick up the id, the description and the error state.
 */
export function Field({
  label,
  optional = false,
  help,
  error,
  aside,
  group = false,
  id: givenId,
  children,
}: FieldProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const labelId = `${id}-label`;
  const noteId = `${id}-note`;
  const describedBy = error || help ? noteId : undefined;
  const name = (
    <>
      {label}
      {optional ? <span className="ui-optional"> (optional)</span> : null}
    </>
  );

  return (
    <div
      className={`ui-field${error ? " is-invalid" : ""}`}
      role={group ? "group" : undefined}
      aria-labelledby={group ? labelId : undefined}
      aria-describedby={group ? describedBy : undefined}
    >
      <div className="ui-field-h">
        {group ? (
          <span id={labelId} className="ui-lbl">
            {name}
          </span>
        ) : (
          <label htmlFor={id} className="ui-lbl">
            {name}
          </label>
        )}
        {aside ? <span className="ui-field-aside">{aside}</span> : null}
      </div>
      <ControlContext.Provider
        value={
          group
            ? {}
            : { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined }
        }
      >
        {children}
      </ControlContext.Provider>
      {error ? (
        <span id={noteId} className="ui-err" role="alert">
          <CircleAlert className="ui-i" strokeWidth={1.75} aria-hidden />
          {error}
        </span>
      ) : help ? (
        <span id={noteId} className="ui-help">
          {help}
        </span>
      ) : null}
    </div>
  );
}

type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "prefix"> & {
  value: string;
  onChange?: (value: string) => void;
  icon?: ReactNode;
  /** Before the text: "₹", "+91". */
  prefix?: ReactNode;
  /** After the text: the unit, "kcal", "g". */
  suffix?: ReactNode;
  /** The first field of a dialog that names a thing. */
  large?: boolean;
  inputRef?: Ref<HTMLInputElement>;
};

export function TextInput({
  value,
  onChange,
  icon,
  prefix,
  suffix,
  large = false,
  inputRef,
  className = "",
  ...rest
}: TextInputProps) {
  const control = useContext(ControlContext);
  return (
    <span className={`ui-input${large ? " is-lg" : ""} ${className}`.trim()}>
      {icon}
      {prefix ? <span className="ui-affix">{prefix}</span> : null}
      <input
        ref={inputRef}
        {...control}
        {...rest}
        value={value}
        readOnly={rest.readOnly ?? !onChange}
        onChange={(event) => onChange?.(event.target.value)}
      />
      {suffix ? <span className="ui-affix">{suffix}</span> : null}
    </span>
  );
}

type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLTextAreaElement>;
};

export function TextArea({ value, onChange, inputRef, className = "", ...rest }: TextAreaProps) {
  const control = useContext(ControlContext);
  return (
    <textarea
      ref={inputRef}
      rows={3}
      {...control}
      {...rest}
      className={`ui-textarea ${className}`.trim()}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

type SelectInputProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  /** As wide as its longest choice: beside a word, or in a toolbar. */
  fit?: boolean;
  /** Inside a table cell: the box shows on hover and focus only. */
  quiet?: boolean;
  inputRef?: Ref<HTMLSelectElement>;
};

/** A short list of plain choices. The system draws the open list, the kit draws the rest. */
export function SelectInput({
  value,
  onChange,
  options,
  fit = false,
  quiet = false,
  inputRef,
  ...rest
}: SelectInputProps) {
  const control = useContext(ControlContext);
  return (
    <span className={`ui-select${fit ? " is-fit" : ""}${quiet ? " is-quiet" : ""}`}>
      <select
        ref={inputRef}
        {...control}
        {...rest}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="ui-i" strokeWidth={1.75} aria-hidden />
    </span>
  );
}

type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> & {
  /** Civil date, `2026-10-21`, or empty. */
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
};

/** Reads "Wed 21 Oct", never a machine date. The system picker opens from anywhere on it. */
export function DateInput({ value, onChange, inputRef, ...rest }: DateInputProps) {
  const control = useContext(ControlContext);
  return (
    <span className="ui-input ui-date">
      <CalendarDays className="ui-i" strokeWidth={1.75} aria-hidden />
      <span className={value ? undefined : "ui-ph"} aria-hidden>
        {value ? formatCivilDate(value) : "Choose a date"}
      </span>
      <input
        ref={inputRef}
        {...control}
        {...rest}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onClick={(event) => {
          try {
            event.currentTarget.showPicker?.();
          } catch {
            // showPicker is refused outside a user gesture; typing still works.
          }
        }}
      />
    </span>
  );
}

type CheckProps = {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  children: ReactNode;
};

export function Checkbox({ checked = false, onChange, children }: CheckProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      className={`ui-cbx${checked ? " is-on" : ""}`}
      onClick={() => onChange?.(!checked)}
    >
      <i />
      {children}
    </button>
  );
}

export function Radio({ checked = false, onChange, children }: CheckProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      className={`ui-rdo${checked ? " is-on" : ""}`}
      onClick={() => onChange?.(true)}
    >
      <i />
      {children}
    </button>
  );
}
