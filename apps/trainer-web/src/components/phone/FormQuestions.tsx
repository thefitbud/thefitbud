import type { CheckinFieldDefinition, OnboardingFieldDefinition } from "@fitbud/contracts";
import { cx, Glyph, Tap } from "./appKit";
import {
  APP_DAYS,
  choiceOptions,
  cleanDecimal,
  isBlank,
  isDaysQuestion,
  isSleepQuestion,
  measureProblem,
  photoSlot,
  type Answer,
  type MeasurementField,
} from "./formRules";

type OnAnswer = (answer: Answer | undefined) => void;

/* ------------------------------------------------------------- check-in */

export function WeightQuestion({ answer, onAnswer }: { answer: Answer | undefined; onAnswer: OnAnswer }) {
  const move = (by: number) => {
    const from = isBlank(answer) ? 70 : Number(answer);
    onAnswer(String(Math.round((from + by) * 10) / 10));
  };
  return (
    <div className="phn-weight">
      <div>
        <p className="phn-strong">Weight</p>
        <p>
          {isBlank(answer) ? "—" : String(answer)}
          <small> kg</small>
        </p>
      </div>
      <Tap aria-label="Decrease weight" onClick={() => move(-0.1)}>
        <Glyph name="minus" size={20} />
      </Tap>
      <Tap aria-label="Increase weight" onClick={() => move(0.1)}>
        <Glyph name="plus" size={20} />
      </Tap>
    </div>
  );
}

export function MeasureQuestion({
  field,
  answer,
  onAnswer,
}: {
  field: MeasurementField;
  answer: Answer | undefined;
  onAnswer: OnAnswer;
}) {
  const problem = measureProblem(field, answer);
  return (
    <label className="phn-measure">
      <span className="phn-row-t">
        <span className="phn-strong">{field.label}</span>
        {field.helpText ? <span className="phn-cap">{field.helpText}</span> : null}
        {problem ? (
          <span className="phn-bad" role="alert">
            {problem}
          </span>
        ) : null}
      </span>
      <span className={cx("phn-measure-box", problem && "is-bad")}>
        <input
          inputMode="decimal"
          maxLength={6}
          aria-invalid={problem ? true : undefined}
          value={String(answer ?? "")}
          onChange={(event) => onAnswer(cleanDecimal(event.target.value))}
        />
        <span className="phn-cap">{field.unit ?? "cm"}</span>
      </span>
    </label>
  );
}

export function PhotoQuestion({
  field,
  answer,
  onOpen,
  onRemove,
}: {
  field: Extract<CheckinFieldDefinition, { type: "photo_intent" }>;
  answer: Answer | undefined;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const slot = photoSlot(field);
  const added = !isBlank(answer);
  return (
    <>
      <Tap
        className={cx("phn-photo", added && "is-added")}
        aria-label={`${slot} photo, ${added ? "added" : "add photo"}`}
        onClick={onOpen}
      >
        <b>{slot}</b>
        <span>{added ? "Photo added" : "Add photo"}</span>
      </Tap>
      {added ? (
        <Tap className="phn-photo-x" aria-label={`Remove ${slot} photo`} onClick={onRemove}>
          <Glyph name="close" size={16} stroke={2.5} />
        </Tap>
      ) : null}
    </>
  );
}

/** Scales, choices, yes or no, and plain text and numbers. */
export function CheckinQuestion({
  field,
  answer,
  onAnswer,
}: {
  field: CheckinFieldDefinition;
  answer: Answer | undefined;
  onAnswer: OnAnswer;
}) {
  const label = field.required ? `${field.label} *` : field.label;
  if (field.type === "scale_1_5") {
    return (
      <div className="phn-q" role="group" aria-label={field.label}>
        <p className="phn-strong">{field.label}</p>
        <div className="phn-chips is-scale">
          {[1, 2, 3, 4, 5].map((value) => (
            <Tap
              key={value}
              className={cx("phn-chip", Number(answer) === value && "is-on")}
              aria-pressed={Number(answer) === value}
              onClick={() => onAnswer(String(value))}
            >
              {value}
            </Tap>
          ))}
        </div>
        <p className="phn-anchors phn-cap">
          <span>{field.lowLabel ?? "Very low"}</span>
          <span>{field.highLabel ?? "Very high"}</span>
        </p>
      </div>
    );
  }
  if (field.type === "yes_no" || field.type === "single_choice" || field.type === "multiple_choice") {
    const options =
      field.type === "yes_no"
        ? [
            { id: "yes", label: "Yes" },
            { id: "no", label: "No" },
          ]
        : field.options;
    const many = field.type === "multiple_choice";
    const picked = Array.isArray(answer) ? answer : answer === undefined ? [] : [String(answer)];
    return (
      <div className="phn-q" role="group" aria-label={field.label}>
        <p className="phn-strong">{label}</p>
        <div className="phn-chips">
          {options.map((option) => {
            const on = picked.includes(option.id);
            const rest = picked.filter((id) => id !== option.id);
            return (
              <Tap
                key={option.id}
                className={cx("phn-chip", on && "is-on")}
                aria-pressed={on}
                onClick={() =>
                  onAnswer(many ? (on ? rest : [...picked, option.id]) : on && field.type !== "yes_no" ? undefined : option.id)
                }
              >
                {option.label}
              </Tap>
            );
          })}
        </div>
      </div>
    );
  }
  const shared = { value: String(answer ?? ""), placeholder: field.helpText ?? "" };
  return (
    <label className="phn-q">
      <span className="phn-strong">{label}</span>
      {field.type === "long_text" ? (
        <textarea {...shared} onChange={(event) => onAnswer(event.target.value)} />
      ) : (
        <input
          {...shared}
          inputMode={field.type === "number" ? "decimal" : undefined}
          onChange={(event) => onAnswer(field.type === "number" ? cleanDecimal(event.target.value) : event.target.value)}
        />
      )}
    </label>
  );
}

/* --------------------------------------------------------------- intake */

/** Where the app's stepper starts, before the first tap adds or takes half an hour. */
const SLEEP_START = 6.5;

export function IntakeQuestion({
  field,
  answer,
  onAnswer,
}: {
  field: OnboardingFieldDefinition;
  answer: Answer | undefined;
  onAnswer: OnAnswer;
}) {
  const heading = (hint?: string) => (
    <p className="phn-h3 phn-q-h">
      {field.label}
      {hint ? <span className="phn-cap"> {hint}</span> : null}
    </p>
  );
  const help = field.helpText ? <p className="phn-cap phn-q-help">{field.helpText}</p> : null;

  if (isSleepQuestion(field)) {
    const value = typeof answer === "number" ? answer : null;
    const move = (by: number) => onAnswer(Math.min(12, Math.max(4, (value ?? SLEEP_START) + by)));
    return (
      <div role="group" aria-label={field.label}>
        {heading()}
        <div className="phn-card phn-sleep">
          <p>
            <b className={value == null ? "is-empty" : undefined}>{value ?? "—"}</b>
            {value == null ? null : <span> hours</span>}
          </p>
          <span>
            <Tap aria-label={`Decrease ${field.label}`} disabled={value === 4} onClick={() => move(-0.5)}>
              <Glyph name="minus" size={18} />
            </Tap>
            <Tap aria-label={`Increase ${field.label}`} disabled={value === 12} onClick={() => move(0.5)}>
              <Glyph name="plus" size={18} />
            </Tap>
          </span>
        </div>
      </div>
    );
  }
  if (field.type === "yes_no") {
    return (
      <div role="group" aria-label={field.label}>
        {heading()}
        {help}
        <div className="phn-yesno">
          {[true, false].map((value) => (
            <Tap
              key={String(value)}
              className={cx("phn-chip", answer === value && "is-on")}
              aria-pressed={answer === value}
              onClick={() => onAnswer(value)}
            >
              {value ? "Yes" : "No"}
            </Tap>
          ))}
        </div>
      </div>
    );
  }
  if (field.type === "multiple_choice" || field.type === "single_choice" || field.type === "select") {
    const many = field.type === "multiple_choice";
    const picked = Array.isArray(answer) ? answer : answer === undefined ? [] : [String(answer)];
    const toggle = (id: string) => {
      if (!many) return onAnswer(id);
      const next = picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id];
      onAnswer(next.length > 0 ? next : undefined);
    };
    if (isDaysQuestion(field)) {
      return (
        <div role="group" aria-label={field.label}>
          {heading("pick all that work")}
          <div className="phn-daypills">
            {/* The app always draws these seven, and answers with the option of the same name. */}
            {APP_DAYS.map((day) => {
              const option = choiceOptions(field).find((one) => one.label === day);
              const on = option !== undefined && picked.includes(option.id);
              return (
                <Tap
                  key={day}
                  className={cx("phn-chip", on && "is-on")}
                  aria-pressed={on}
                  onClick={() => option && toggle(option.id)}
                >
                  {day}
                </Tap>
              );
            })}
          </div>
        </div>
      );
    }
    return (
      <div role={many ? "group" : "radiogroup"} aria-label={field.label}>
        {heading()}
        {many ? null : help}
        {choiceOptions(field).map((option) => {
          const on = picked.includes(option.id);
          const [title, sub] = many ? [option.label] : option.label.split("·").map((part) => part.trim());
          return (
            <Tap
              key={option.id}
              role={many ? "checkbox" : "radio"}
              aria-checked={on}
              className={cx("phn-radio", on && "is-on")}
              onClick={() => toggle(option.id)}
            >
              <i />
              <span>
                <b>{title}</b>
                {sub ? <span className="phn-cap">{sub}</span> : null}
              </span>
            </Tap>
          );
        })}
      </div>
    );
  }
  if (field.type === "long_text" || field.type === "textarea") {
    return (
      <div>
        {heading()}
        <textarea
          aria-label={field.label}
          value={String(answer ?? "")}
          maxLength={field.maxLength}
          onChange={(event) => onAnswer(event.target.value)}
        />
        {help}
      </div>
    );
  }
  const number = field.type === "number";
  return (
    <div>
      {heading()}
      <input
        className="phn-in"
        aria-label={field.label}
        inputMode={number ? "decimal" : undefined}
        maxLength={number ? undefined : field.maxLength}
        value={String(answer ?? "")}
        onChange={(event) => onAnswer(number ? cleanDecimal(event.target.value) : event.target.value)}
      />
      {help}
    </div>
  );
}
