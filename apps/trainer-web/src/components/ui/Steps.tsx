import { Check } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

export type StepItem = {
  key: string;
  title: string;
  detail?: ReactNode;
  done: boolean;
  /** A button or link beside the step, shown while it is the current one. */
  action?: ReactNode;
};

/**
 * Where something stands: dots joined by a line (D-WEB-49). What is done is filled, the
 * step being waited on has a ring, the rest are empty. `across` runs along the page and
 * turns into the upright list where there is no room.
 */
export function Steps({
  steps,
  label,
  across = false,
  started = true,
}: {
  steps: ReadonlyArray<StepItem>;
  label: string;
  across?: boolean;
  /** False while nothing has begun: no step is being waited on yet. */
  started?: boolean;
}) {
  const current = started ? steps.findIndex((step) => !step.done) : -1;
  return (
    <div className={across ? "ui-steps is-across" : "ui-steps"}>
      <ol aria-label={label}>
        {steps.map((step, index) => {
          const state = step.done ? "done" : index === current ? "now" : "later";
          return (
            <li
              key={step.key}
              className={`is-${state}`}
              aria-current={state === "now" ? "step" : undefined}
              style={{ "--n": index } as CSSProperties}
            >
              <span className="ui-steps-mark" aria-hidden="true">
                {step.done ? <Check size={14} strokeWidth={2.5} /> : index + 1}
              </span>
              <div className="ui-steps-text">
                <p>
                  {step.title}
                  {step.done ? <span className="sr-only"> (done)</span> : null}
                </p>
                {step.detail ? <div className="ui-steps-detail">{step.detail}</div> : null}
              </div>
              {state === "now" && step.action ? step.action : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
