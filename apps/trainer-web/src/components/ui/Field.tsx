import { CircleAlert } from "lucide-react";
import {
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from "react";
import { ControlContext } from "./controlContext";

export { DateInput } from "./DateInput";
export { SelectInput, type SelectOption } from "./Select";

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
