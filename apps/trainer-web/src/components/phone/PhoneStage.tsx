import { useRef, useState } from "react";
import type { CheckinFieldDefinition, OnboardingFieldDefinition, PlanContent } from "@fitbud/contracts";
import { mealsOn, unplacedMeals, unplacedWorkouts, WEEK_ORDER, workoutsOn } from "../plan-view/planView";
import { Button, Seg } from "../ui";
import type { PlanTab } from "./appKit";
import { ClientFormPhone } from "./ClientFormPhone";
import { ClientMealsPhone } from "./ClientMealsPhone";
import { ClientWorkoutPhone } from "./ClientWorkoutPhone";
import { PhoneFrame } from "./PhoneFrame";
import { dateOnWeekday, weekdayOf } from "./weekDates";
import "@fontsource-variable/inter/index.css";
import "./phone.css";

type FormProps<Kind extends string, Field> = {
  kind: Kind;
  /** Null while a question is half written: the phone keeps the last complete form. */
  fields: readonly Field[] | null;
  /** The question being edited beside the phone. */
  pickedIds?: readonly string[];
};

export type PhoneContent =
  | FormProps<"checkin", CheckinFieldDefinition>
  | FormProps<"onboarding", OnboardingFieldDefinition>
  | {
      kind: "plan";
      content: PlanContent;
      planName?: string;
      /** Where to open. Left out: today if the plan has something on it, else its first day. */
      weekday?: number;
      tab?: PlanTab;
    };

export type PhoneStageProps = PhoneContent & { coachFirst: string; today: string };

/** The phone with its one line underneath. Trying it changes nothing outside it. */
export function PhoneStage(props: PhoneStageProps) {
  const [run, setRun] = useState(0);
  const [touched, setTouched] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const note = noteFor(props);
  return (
    <div
      className="phone-try-in"
      ref={root}
      tabIndex={-1}
      onInput={() => setTouched(true)}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(".phn-tap")) setTouched(true);
      }}
    >
      {props.kind === "plan" ? <PlanPhone key={run} {...props} /> : <FormPhone key={run} {...props} />}
      <div className="phone-try-f">
        <p>{note ?? "Try it. Nothing here is saved."}</p>
        {touched ? (
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              setRun(run + 1);
              setTouched(false);
              root.current?.focus({ preventScroll: true });
            }}
          >
            Start again
          </Button>
        ) : null}
      </div>
    </div>
  );
}

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? " has" : "s have"}`;

/** What the phone cannot show yet, when that is something the trainer can fix. */
function noteFor(props: PhoneStageProps): string | null {
  if (props.kind !== "plan") {
    if (props.fields === null) return "The phone updates once every question is complete.";
    return props.fields.length === 0 ? "Add a question to see it here." : null;
  }
  const workouts = unplacedWorkouts(props.content).length;
  const meals = unplacedMeals(props.content).length;
  const loose = [workouts && count(workouts, "workout"), meals && count(meals, "meal")].filter(Boolean);
  return loose.length > 0 ? `${loose.join(" and ")} no day yet, so clients don’t see ${workouts + meals === 1 ? "it" : "them"}.` : null;
}

function FormPhone(props: Exclude<PhoneStageProps, { kind: "plan" }>) {
  const last = useRef(props.fields);
  if (props.fields !== null) last.current = props.fields;
  // The kind never changes for one preview, so the kept fields always match it.
  const form = { ...props, fields: last.current ?? [] } as Parameters<typeof ClientFormPhone>[0];
  return (
    <div className="phone-try-box">
      <PhoneFrame>
        <ClientFormPhone {...form} />
      </PhoneFrame>
    </div>
  );
}

function firstDate({ content, weekday, today }: Extract<PhoneStageProps, { kind: "plan" }>): string {
  const hasWork = (day: number) => workoutsOn(content, day).length > 0;
  const hasAny = (day: number) => hasWork(day) || mealsOn(content, day).length > 0;
  const day =
    weekday ??
    [weekdayOf(today)].find(content.workoutDays.length > 0 ? hasWork : hasAny) ??
    WEEK_ORDER.find(hasWork) ??
    WEEK_ORDER.find(hasAny);
  return day === undefined ? today : dateOnWeekday(today, day);
}

function PlanPhone(props: Extract<PhoneStageProps, { kind: "plan" }>) {
  const { content, coachFirst, planName } = props;
  const hasWorkouts = content.workoutDays.length > 0;
  const hasMeals = content.mealPrescriptions.length > 0;
  const both = hasWorkouts && hasMeals;
  const [date, setDate] = useState(() => firstDate(props));
  const [picked, setTab] = useState<PlanTab>(props.tab ?? "workout");
  const tab = both ? picked : hasMeals ? "diet" : "workout";
  const shared = { content, coachFirst, date, onDate: setDate, onTab: both ? setTab : undefined };
  return (
    <>
      {both ? (
        <Seg
          aria-label="Part of the plan"
          options={[
            { value: "workout", label: "Training" },
            { value: "diet", label: "Nutrition" },
          ]}
          value={tab}
          onChange={setTab}
        />
      ) : null}
      <div className="phone-try-box">
        <PhoneFrame>
          {hasWorkouts || !hasMeals ? (
            <div className="phn-tabview" hidden={tab !== "workout"}>
              <ClientWorkoutPhone {...shared} />
            </div>
          ) : null}
          {hasMeals ? (
            <div className="phn-tabview" hidden={tab !== "diet"}>
              <ClientMealsPhone {...shared} planName={planName} />
            </div>
          ) : null}
        </PhoneFrame>
      </div>
    </>
  );
}
