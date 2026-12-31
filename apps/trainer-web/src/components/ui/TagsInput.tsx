import { X } from "lucide-react";
import { useContext, useRef, useState } from "react";
import { ControlContext } from "./controlContext";

type Props = {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  max?: number;
  maxLength?: number;
};

/** Several short words. Enter, a comma or leaving the field adds what was typed. */
export function TagsInput({ value, onChange, placeholder, max = 20, maxLength = 60 }: Props) {
  const control = useContext(ControlContext);
  const [typed, setTyped] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function add(text: string) {
    const fresh = text
      .split(",")
      .map((part) => part.trim().slice(0, maxLength))
      .filter(Boolean);
    const next = [...value];
    for (const tag of fresh) {
      if (next.length < max && !next.some((entry) => entry.toLowerCase() === tag.toLowerCase())) next.push(tag);
    }
    if (next.length !== value.length) onChange(next);
    setTyped("");
  }

  return (
    <div className="ui-input ui-tags" onClick={() => inputRef.current?.focus()}>
      {value.map((tag) => (
        <span key={tag} className="ui-tag">
          {tag}
          <button
            type="button"
            aria-label={`Remove ${tag}`}
            onClick={(event) => {
              event.stopPropagation();
              onChange(value.filter((entry) => entry !== tag));
              inputRef.current?.focus();
            }}
          >
            <X strokeWidth={2} aria-hidden />
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        {...control}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={value.length === 0 ? placeholder : undefined}
        value={typed}
        onChange={(event) => {
          const next = event.target.value;
          if (next.includes(",")) add(next);
          else setTyped(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(typed);
          } else if (event.key === "Backspace" && typed === "" && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (typed.trim()) add(typed);
        }}
      />
    </div>
  );
}
