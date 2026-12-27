import { useId } from "react";

type Props<T extends string> = {
  options: ReadonlyArray<{ value: T; title: string; detail?: string }>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  "aria-label": string;
};

/** One choice among a few that need a line of explanation. Short ones are a `Seg`. */
export function RadioCards<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  "aria-label": label,
}: Props<T>) {
  const name = useId();
  return (
    <div className="ui-choices" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} className={`ui-choice${option.value === value ? " is-on" : ""}`}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
          />
          <i aria-hidden />
          <span>
            <b>{option.title}</b>
            {option.detail ? <span>{option.detail}</span> : null}
          </span>
        </label>
      ))}
    </div>
  );
}
