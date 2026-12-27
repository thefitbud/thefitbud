import { useState } from "react";
import type { PlanContent, WorkoutDay } from "@fitbud/contracts";
import { addDaysToLocalDate, formatCivilDate } from "@fitbud/core";
import { workoutsOn } from "../plan-view/planView";
import {
  AppButton,
  Base,
  CoachNote,
  cx,
  DateStrip,
  Glyph,
  IconButton,
  IconTile,
  LinkText,
  Mast,
  Push,
  Screen,
  SectionTitle,
  StatRow,
  TabBar,
  Tap,
  Ticks,
  type PlanTab,
} from "./appKit";
import { useNow } from "./motion";
import { longDate, weekdayOf, weekOf } from "./weekDates";
import { elapsedSeconds, WorkoutLog, type WorkoutRun } from "./WorkoutLog";
import { PHONE_TIME, runStats, WorkoutShared, WorkoutSummary } from "./WorkoutSummary";
import {
  clock,
  currentSet,
  estimateMinutes,
  exercisesOf,
  overviewLine,
  plainKg,
  prescriptionLine,
  setCounts,
  type PhoneExercise,
} from "./workoutRules";

type Open = "overview" | "log" | "summary" | "shared";

export type PlanPhoneProps = {
  content: PlanContent;
  coachFirst: string;
  /** The day on the phone, which is its today. */
  date: string;
  onDate: (localDate: string) => void;
  onTab?: (tab: PlanTab) => void;
};

/** The client's Workout tab, from the week strip to "Shared with <coach>". Nothing leaves the page. */
export function ClientWorkoutPhone({ content, coachFirst, date, onDate, onTab }: PlanPhoneProps) {
  const [runs, setRuns] = useState<Record<string, WorkoutRun | undefined>>({});
  const [open, setOpen] = useState<Open[]>([]);
  const [finishAsked, setFinishAsked] = useState(false);
  const [openDate, setOpenDate] = useState(date);
  if (openDate !== date) {
    // The page beside the phone picked another day: back to the tab, on that day.
    setOpenDate(date);
    setOpen([]);
    setFinishAsked(false);
  }

  const week = weekOf(date);
  const dayOn = (localDate: string): WorkoutDay | null => workoutsOn(content, weekdayOf(localDate))[0] ?? null;
  const day = dayOn(date);
  const run = runs[date];
  const planned = week.filter(dayOn);
  const done = new Set(week.filter((localDate) => runs[localDate]?.finishedAt));

  const mark = (localDate: string) =>
    done.has(localDate) ? ("check" as const) : dayOn(localDate) ? ("lift" as const) : ("rest" as const);
  const words = { check: "Done", lift: "Workout", rest: "Rest day" };

  function start() {
    if (!day) return;
    if (!run) {
      const session = { startedAt: Date.now(), exercises: exercisesOf(day) };
      setRuns((current) => ({
        ...current,
        [date]: { session, drafts: {}, pickedId: null, folded: {}, pausedAt: null, finishedAt: null },
      }));
    }
    setOpen((current) => [...current, "log"]);
  }

  function finish() {
    setFinishAsked(false);
    setRuns((current) => ({ ...current, [date]: { ...current[date]!, finishedAt: Date.now() } }));
    setOpen(["summary"]);
  }

  const top = open.at(-1);
  return (
    <>
      <Base covered={open.length > 0}>
        <Screen
          mast={
            <Mast
              title="Workout"
              subtitle={day || planned.length === 0 ? `${coachFirst}’s plan` : `${longDate(date)} · rest day`}
              right={
                <>
                  {planned.length > 0 ? (
                    <span className="phn-weekdone">
                      {done.size} of {planned.length} done
                    </span>
                  ) : null}
                  {day ? <IconButton icon="more" label="More" /> : null}
                </>
              }
            >
              <DateStrip
                week={week}
                selected={date}
                onSelect={onDate}
                onWeek={(step) => onDate(addDaysToLocalDate(date, 7 * step))}
                mark={(localDate) => (
                  <span className={`phn-mark is-${mark(localDate)}`}>
                    <Glyph name={mark(localDate)} size={15} />
                  </span>
                )}
                describe={(localDate) => words[mark(localDate)]}
              />
              <div className="phn-marks" aria-hidden="true">
                {([["check", "Done"], ["lift", "Workout"], ["rest", "Rest"]] as const).map(([icon, label]) => (
                  <span key={icon} className="phn-cap">
                    <span className={`phn-mark is-${icon}`}>
                      <Glyph name={icon} size={14} />
                    </span>
                    {label}
                  </span>
                ))}
              </div>
            </Mast>
          }
          tabs={<TabBar active="workout" onPick={onTab} />}
        >
          {day ? (
            <DaySession
              day={day}
              run={run}
              coachFirst={coachFirst}
              onOverview={() => setOpen(["overview"])}
              onStart={start}
              onFinish={() => {
                setFinishAsked(true);
                start();
              }}
              onSummary={() => setOpen(["summary"])}
            />
          ) : planned.length === 0 ? (
            <div className="phn-card phn-empty">
              <IconTile icon="lift" />
              <p className="phn-h3">No workouts planned yet</p>
              <p>{coachFirst} hasn’t added workouts to your plan. You’ll get a notification when they’re added.</p>
            </div>
          ) : (
            <RestDay date={date} coachFirst={coachFirst} dayOn={dayOn} onOpen={onDate} />
          )}
        </Screen>
      </Base>

      <Push open={open.includes("overview")} covered={top !== "overview"}>
        {day ? (
          <Overview
            day={day}
            coachFirst={coachFirst}
            action={!run ? "Start workout" : run.finishedAt ? null : "Continue workout"}
            onStart={start}
            onBack={() => setOpen([])}
          />
        ) : null}
      </Push>
      <Push open={open.includes("log")} covered={top !== "log"}>
        {day && run ? (
          <WorkoutLog
            title={day.name}
            coachFirst={coachFirst}
            run={run}
            onRun={(change) => setRuns((current) => ({ ...current, [date]: change(current[date]!) }))}
            onMinimise={() => setOpen([])}
            onFinish={finish}
            onDiscard={() => {
              setOpen([]);
              setRuns((current) => ({ ...current, [date]: undefined }));
            }}
            finishAsked={finishAsked}
            onFinishAsked={setFinishAsked}
          />
        ) : null}
      </Push>
      <Push open={open.includes("summary")} covered={top !== "summary"}>
        {day && run ? (
          <WorkoutSummary
            run={run}
            title={day.name}
            date={date}
            coachFirst={coachFirst}
            viewing={run.shared === true}
            onSave={() => {
              setRuns((current) => ({ ...current, [date]: { ...current[date]!, shared: true } }));
              setOpen(["shared"]);
            }}
            onClose={() => setOpen([])}
          />
        ) : null}
      </Push>
      <Push open={top === "shared"}>
        <WorkoutShared
          coachFirst={coachFirst}
          date={date}
          week={week}
          doneDates={done}
          planned={planned.length}
          onDone={() => setOpen([])}
        />
      </Push>
    </>
  );
}

function DaySession({
  day,
  run,
  coachFirst,
  onOverview,
  onStart,
  onFinish,
  onSummary,
}: {
  day: WorkoutDay;
  run: WorkoutRun | undefined;
  coachFirst: string;
  onOverview: () => void;
  onStart: () => void;
  onFinish: () => void;
  onSummary: () => void;
}) {
  const going = run != null && run.finishedAt == null;
  const now = useNow(going && run.pausedAt == null);
  const exercises = run?.session.exercises ?? exercisesOf(day);
  const counts = setCounts(exercises);
  const next = going ? currentSet(exercises, null) : null;
  const minutes = estimateMinutes(exercises);
  const note = day.instructions?.trim();
  const title = (
    <Tap className="phn-hero" aria-label={`${day.name}, workout details`} onClick={onOverview}>
      {day.name}
    </Tap>
  );
  return (
    <>
      <div className="phn-card">
        {going ? (
          <>
            <p className="phn-label">
              {run.pausedAt == null ? "In progress" : "Paused"} · {clock(elapsedSeconds(run, now))}
            </p>
            {title}
            <div className="phn-progress">
              <Ticks done={counts.done} total={counts.total} good />
              <span className="phn-cap">
                {counts.done} of {counts.total} sets
              </span>
            </div>
            {next ? (
              <div className="phn-upnext">
                <span className="phn-cap">Up next</span>
                <b>
                  {next.exercise.name} · set {next.index + 1}
                </b>
                <span>{targetText(next.set.load, next.set.reps)}</span>
              </div>
            ) : null}
            <AppButton label="Continue workout" arrow onPress={onStart} />
            <div className="phn-under">
              <LinkText label="Finish now" onPress={onFinish} />
            </div>
          </>
        ) : run ? (
          <>
            <p className="phn-done">
              <Glyph name="check" size={16} />
              Done · {PHONE_TIME}
            </p>
            {title}
            <StatRow items={runStats(run)} />
            <p className="phn-cap phn-shared">
              Shared with {coachFirst} at {PHONE_TIME}
            </p>
            <AppButton label="View summary" variant="tint" arrow onPress={onSummary} />
          </>
        ) : (
          <>
            <p className="phn-label">Today</p>
            {title}
            <StatRow items={planStats(exercises, minutes == null ? "—" : `${minutes} min`)} />
            <AppButton label="Start workout" arrow onPress={onStart} />
          </>
        )}
      </div>
      {exercises.length > 0 ? (
        <div>
          <SectionTitle
            title="Exercises"
            right={
              run
                ? `${exercises.filter((exercise) => isDone(exercise)).length} of ${exercises.length} complete`
                : `${exercises.length} planned`
            }
          />
          <div className="phn-exlist">
            {exercises.map((exercise, index) => {
              const logged = setCounts([exercise]).done;
              const finished = isDone(exercise);
              const current = next?.exercise.id === exercise.id;
              return (
                <Tap key={exercise.id} className={cx("phn-exrow", current && "is-current")} onClick={onOverview}>
                  <span className={cx("phn-tile", current && "is-solid", finished && "is-done")}>
                    {finished ? <Glyph name="check" size={16} /> : String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="phn-row-t">
                    <span className="phn-strong">{exercise.name}</span>
                    <span className="phn-cap">{prescriptionLine(exercise)}</span>
                    {run ? <Ticks thin done={logged} total={exercise.sets.length} good={finished} /> : null}
                  </span>
                  {run ? (
                    <b>
                      {logged} / {exercise.sets.length}
                    </b>
                  ) : null}
                  <Glyph name="next" size={18} />
                </Tap>
              );
            })}
          </div>
        </div>
      ) : null}
      {note && !run?.finishedAt ? <CoachNote coachFirst={coachFirst} note={note} /> : null}
    </>
  );
}

const isDone = (exercise: PhoneExercise) =>
  exercise.sets.length > 0 && exercise.sets.every((set) => set.status === "done");

function planStats(exercises: PhoneExercise[], time: string) {
  const sets = setCounts(exercises).total;
  return [
    { label: "Time", value: time },
    { label: exercises.length === 1 ? "Exercise" : "Exercises", value: String(exercises.length) },
    { label: sets === 1 ? "Set" : "Sets", value: String(sets) },
  ];
}

/** "40 × 10", "12 reps" */
function targetText(load: string | null, reps: number | null): string {
  if (reps == null) return load?.trim() ?? "";
  return plainKg(load) ? `${plainKg(load)} × ${reps}` : `${reps} reps`;
}

function Overview({
  day,
  coachFirst,
  action,
  onStart,
  onBack,
}: {
  day: WorkoutDay;
  coachFirst: string;
  action: string | null;
  onStart: () => void;
  onBack: () => void;
}) {
  const exercises = exercisesOf(day);
  const minutes = estimateMinutes(exercises);
  const note = day.instructions?.trim();
  return (
    <Screen
      mast={
        <Mast
          title={day.name}
          subtitle="Today"
          back="Workout"
          onBack={onBack}
          right={<IconButton icon="more" label="Workout day options" />}
        />
      }
      footer={
        action ? (
          <AppButton label={action} arrow onPress={onStart} />
        ) : (
          <AppButton label="Back to week" variant="tint" onPress={onBack} />
        )
      }
    >
      <div className="phn-card">
        <StatRow items={planStats(exercises, minutes == null ? "—" : `~${minutes} min`)} />
      </div>
      {note ? <CoachNote coachFirst={coachFirst} note={note} /> : null}
      <SectionTitle title="Exercises" right={`${exercises.length} planned`} />
      <div className="phn-exlist is-overview">
        {exercises.map((exercise, index) => (
          <div key={exercise.id} className="phn-exrow is-top">
            <span className="phn-tile">{String(index + 1).padStart(2, "0")}</span>
            <span className="phn-row-t">
              <span className="phn-strong">{exercise.name}</span>
              <span className="phn-cap">{overviewLine(exercise)}</span>
              {exercise.note ? (
                <span className="phn-exnote">
                  <Glyph name="note" size={15} />
                  <span>{exercise.note}</span>
                </span>
              ) : null}
            </span>
          </div>
        ))}
      </div>
    </Screen>
  );
}

function RestDay({
  date,
  coachFirst,
  dayOn,
  onOpen,
}: {
  date: string;
  coachFirst: string;
  dayOn: (localDate: string) => WorkoutDay | null;
  onOpen: (localDate: string) => void;
}) {
  const nextDate = Array.from({ length: 7 }, (_, i) => addDaysToLocalDate(date, i + 1)).find(dayOn);
  const next = nextDate ? dayOn(nextDate) : null;
  return (
    <>
      <div className="phn-card phn-empty">
        <IconTile icon="rest" />
        <p className="phn-h3">Rest day</p>
        <p>{coachFirst} planned recovery today. A walk counts, so your steps still show on Today.</p>
      </div>
      {next && nextDate ? (
        <div>
          <SectionTitle title="Next" />
          <Tap className="phn-exrow" onClick={() => onOpen(nextDate)}>
            <IconTile icon="lift" />
            <span className="phn-row-t">
              <span className="phn-strong">{next.name}</span>
              <span className="phn-cap">
                {nextDate === addDaysToLocalDate(date, 1) ? "Tomorrow" : formatCivilDate(nextDate)} ·{" "}
                {next.exercises.length} {next.exercises.length === 1 ? "exercise" : "exercises"}
              </span>
            </span>
            <Glyph name="next" size={18} />
          </Tap>
        </div>
      ) : null}
    </>
  );
}
