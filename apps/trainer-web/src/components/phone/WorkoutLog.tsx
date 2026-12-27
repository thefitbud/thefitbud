import { useEffect, useRef, useState } from "react";
import { formatNumber } from "@fitbud/core";
import { AppButton, cx, Glyph, IconTile, ListRow, Screen, Sheet, Tap } from "./appKit";
import { useNow } from "./motion";
import {
  clock,
  currentSet,
  doneLine,
  draftOf,
  isBodyweight,
  isChanged,
  loadText,
  loggedValues,
  plainKg,
  planChip,
  pressKey,
  previousText,
  setCounts,
  skipSets,
  stepValue,
  unlogged,
  updateSet,
  volumeKg,
  type PhoneExercise,
  type PhoneSession,
  type PhoneSet,
  type SetDraft,
  type SetField,
} from "./workoutRules";

/** One workout as the client is doing it. Kept by the tab, so leaving the log loses nothing. */
export type WorkoutRun = {
  session: PhoneSession;
  drafts: Record<string, SetDraft>;
  pickedId: string | null;
  folded: Record<string, boolean>;
  /** When the clock stopped, on a pause or at the finish. */
  pausedAt: number | null;
  finishedAt: number | null;
  /** Saved from the summary; opening it again only shows it. */
  shared?: boolean;
};

export function elapsedSeconds(run: WorkoutRun, now: number): number {
  return Math.max(0, ((run.finishedAt ?? run.pausedAt ?? now) - run.session.startedAt) / 1000);
}

type Rest = { endsAt: number; seconds: number };
type Keypad = { field: SetField; replace: boolean };

const DEFAULT_REST_SECONDS = 90;

function nextText(set: PhoneSet, index: number, draft: SetDraft): string {
  const reps = draft.reps || "—";
  const load = draft.bodyweight ? "" : draft.load ? `${draft.load} kg` : loadText(set.load);
  return `set ${index + 1} · ${load ? `${load} × ${reps}` : `${reps} reps`}`;
}

export function WorkoutLog({
  title,
  coachFirst,
  run,
  onRun,
  onMinimise,
  onFinish,
  onDiscard,
  finishAsked,
  onFinishAsked,
}: {
  title: string;
  coachFirst: string;
  run: WorkoutRun;
  onRun: (change: (run: WorkoutRun) => WorkoutRun) => void;
  onMinimise: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  /** "Finish now" on the tab opens the log with its finish question. */
  finishAsked: boolean;
  onFinishAsked: (asked: boolean) => void;
}) {
  const now = useNow(run.pausedAt == null);
  const [rest, setRest] = useState<Rest | null>(null);
  const [restDone, setRestDone] = useState<string | null>(null);
  const [keypad, setKeypad] = useState<Keypad | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [skipped, setSkipped] = useState<{ message: string; before: PhoneSession } | null>(null);
  const cards = useRef<Record<string, HTMLDivElement | null>>({});
  const scroll = useRef<HTMLDivElement>(null);

  const { exercises } = run.session;
  const active = currentSet(exercises, run.pickedId);
  const activeDraft = active ? draftOf(active.set, run.drafts) : null;
  const counts = setCounts(exercises);
  const paused = run.pausedAt != null;
  const left = unlogged(exercises);
  const resting = rest != null && rest.endsAt > now;

  const activeRef = useRef({ active, activeDraft });
  activeRef.current = { active, activeDraft };
  useEffect(() => {
    if (!rest) return;
    const timer = setTimeout(() => {
      const { active: next, activeDraft: draft } = activeRef.current;
      setRest(null);
      setRestDone(next && draft ? `Next: ${nextText(next.set, next.index, draft)}` : "Next: finish workout");
    }, rest.endsAt - Date.now());
    return () => clearTimeout(timer);
  }, [rest]);
  useEffect(() => {
    if (!skipped) return;
    const timer = setTimeout(() => setSkipped(null), 5000);
    return () => clearTimeout(timer);
  }, [skipped]);

  function log(set: PhoneSet, draft: SetDraft) {
    if (paused) return;
    const first = set.status === "pending";
    const session = updateSet(run.session, set.id, loggedValues(set, draft));
    setKeypad(null);
    setSheetId(null);
    setSkipped(null);
    onRun((current) => ({ ...current, session, pickedId: first ? set.id : current.pickedId }));
    if (!first) return;
    setRestDone(null);
    const seconds = set.restSeconds || DEFAULT_REST_SECONDS;
    setRest(currentSet(session.exercises, set.id) ? { endsAt: Date.now() + seconds * 1000, seconds } : null);
  }

  function skip(ids: string[], message: string) {
    setKeypad(null);
    setSheetId(null);
    setMenuId(null);
    setSkipped({ message, before: run.session });
    onRun((current) => ({ ...current, session: skipSets(current.session, new Set(ids)) }));
  }

  function setDraft(set: PhoneSet, patch: Partial<SetDraft>) {
    onRun((current) => ({
      ...current,
      drafts: { ...current.drafts, [set.id]: { ...draftOf(set, current.drafts), ...patch } },
    }));
  }

  function togglePause() {
    if (paused) {
      const away = Date.now() - run.pausedAt!;
      onRun((current) => ({
        ...current,
        pausedAt: null,
        session: { ...current.session, startedAt: current.session.startedAt + away },
      }));
      return;
    }
    setKeypad(null);
    setRest(null);
    setRestDone(null);
    onRun((current) => ({ ...current, pausedAt: Date.now() }));
  }

  function goTo(id: string) {
    onFinishAsked(false);
    onRun((current) => ({
      ...current,
      folded: { ...current.folded, [id]: false },
      pickedId: exercises.find((exercise) => exercise.id === id)?.sets.find((set) => set.status === "pending")?.id ?? null,
    }));
    const pane = scroll.current;
    const card = cards.current[id];
    if (pane && card) pane.scrollTop = card.offsetTop - 12;
  }

  function askFinish() {
    setKeypad(null);
    if (left.length > 0) onFinishAsked(true);
    else onFinish();
  }

  const menu = exercises.find((exercise) => exercise.id === menuId) ?? null;
  const menuLeft = menu?.sets.filter((set) => set.status === "pending").map((set) => set.id) ?? [];
  const sheetExercise = exercises.find((exercise) => exercise.sets.some((set) => set.id === sheetId)) ?? null;
  const sheetIndex = sheetExercise?.sets.findIndex((set) => set.id === sheetId) ?? -1;
  const sheetSet = sheetExercise?.sets[sheetIndex] ?? null;
  const time = clock(elapsedSeconds(run, now));

  return (
    <>
      <Screen
        className="is-log"
        scrollRef={scroll}
        fixed={
          <>
            <div className="phn-lognav">
              <Tap aria-label="Back, keep the workout going" onClick={onMinimise}>
                <span className="phn-icontile">
                  <Glyph name="down" />
                </span>
              </Tap>
              <div>
                <p className="phn-h3">{title}</p>
                <p className="phn-cap">From {coachFirst}’s plan</p>
              </div>
              <Tap className="phn-pill" aria-label={paused ? "Resume workout" : "Pause workout"} onClick={togglePause}>
                {paused ? "Resume" : "Pause"}
              </Tap>
              <Tap className="phn-pill is-solid" aria-label="Finish workout" onClick={askFinish}>
                Finish
              </Tap>
            </div>
            <div className="phn-logstats">
              <div>
                <span className="phn-cap">Duration</span>
                <b className={paused ? "is-warn" : "is-brand"}>{time}</b>
              </div>
              <div>
                <span className="phn-cap">Volume</span>
                <b>
                  {formatNumber(volumeKg(exercises))}
                  <small> kg</small>
                </b>
              </div>
              <div>
                <span className="phn-cap">Sets</span>
                <b aria-label={`${counts.done} of ${counts.total} sets`}>
                  {counts.done}
                  <small> / {counts.total}</small>
                </b>
              </div>
            </div>
            <div className="phn-logbar">
              <i style={{ transform: `scaleX(${counts.total ? counts.done / counts.total : 0})` }} />
            </div>
          </>
        }
        dock={
          skipped || resting || restDone || (keypad && active && activeDraft) ? (
            <div className="phn-dock">
              {skipped ? (
                <div className="phn-snack" role="status">
                  <Glyph name="check" size={18} />
                  <span>{skipped.message}</span>
                  <Tap
                    onClick={() => {
                      const { before } = skipped;
                      setSkipped(null);
                      onRun((current) => ({ ...current, session: before }));
                    }}
                  >
                    Undo
                  </Tap>
                </div>
              ) : null}
              {resting && rest ? (
                <RestBar
                  rest={rest}
                  now={now}
                  label={active ? `Rest · next set ${active.index + 1}` : "Rest"}
                  onMove={(delta) => {
                    const endsAt = rest.endsAt + delta * 1000;
                    setRest(
                      endsAt <= Date.now() ? null : { endsAt, seconds: Math.max(1, rest.seconds + delta) },
                    );
                  }}
                  onSkip={() => setRest(null)}
                />
              ) : restDone ? (
                <div className="phn-restbar is-done" role="status">
                  <div>
                    <span>Rest done</span>
                    <b>{restDone}</b>
                  </div>
                  <Tap className="is-solid" onClick={() => setRestDone(null)}>
                    OK
                  </Tap>
                </div>
              ) : null}
              {keypad && active && activeDraft ? (
                <SetKeypad
                  keypad={keypad}
                  set={active.set}
                  number={active.index + 1}
                  draft={activeDraft}
                  coachFirst={coachFirst}
                  onKeypad={setKeypad}
                  onDraft={(patch) => setDraft(active.set, patch)}
                  onLog={() => log(active.set, activeDraft)}
                />
              ) : null}
            </div>
          ) : null
        }
      >
        {paused ? (
          <div className="phn-paused" role="status">
            <Glyph name="pause" size={18} />
            <span>Paused. The timer stopped at {time}.</span>
            <Tap onClick={togglePause}>Resume</Tap>
          </div>
        ) : null}
        {exercises.map((exercise) => {
          const recorded = exercise.sets.every((set) => set.status !== "pending");
          const logged = exercise.sets.filter((set) => set.status === "done").length;
          const fold = (value: boolean) =>
            onRun((current) => ({ ...current, folded: { ...current.folded, [exercise.id]: value } }));
          return (
            <div
              key={exercise.id}
              ref={(node) => {
                cards.current[exercise.id] = node;
              }}
            >
              {(run.folded[exercise.id] ?? recorded) ? (
                <Tap className="phn-card phn-folded" onClick={() => fold(false)}>
                  <IconTile
                    icon={recorded ? (logged === 0 ? "skip" : "check") : "lift"}
                    tone={recorded && logged > 0 ? "done" : undefined}
                  />
                  <span className="phn-row-t">
                    <span className="phn-strong">{exercise.name}</span>
                    <span className="phn-cap">
                      {recorded ? doneLine(exercise) : `${logged} of ${exercise.sets.length} sets logged`}
                    </span>
                  </span>
                  <Glyph name="down" size={20} />
                </Tap>
              ) : (
                <ExerciseCard
                  exercise={exercise}
                  coachFirst={coachFirst}
                  drafts={run.drafts}
                  activeId={active?.set.id ?? null}
                  field={keypad?.field ?? null}
                  disabled={paused}
                  onFold={recorded ? () => fold(true) : undefined}
                  onMenu={() => {
                    setKeypad(null);
                    setMenuId(exercise.id);
                  }}
                  onField={(set, field) => {
                    onRun((current) => ({ ...current, pickedId: set.id }));
                    setKeypad({ field, replace: true });
                  }}
                  onLog={(set) => log(set, draftOf(set, run.drafts))}
                  onSet={(set) => {
                    setKeypad(null);
                    setSheetId(set.id);
                  }}
                />
              )}
            </div>
          );
        })}
        <div className="phn-logend">
          <AppButton label="Discard workout" variant="dangerQuiet" onPress={() => setDiscardOpen(true)} />
        </div>
      </Screen>

      <Sheet
        open={menu != null}
        title={menu?.name ?? ""}
        subtitle={menu ? planChip(menu) : undefined}
        onClose={() => setMenuId(null)}
      >
        <div>
          {menu?.note ? <ListRow icon="play" title="How to do it" /> : null}
          <ListRow icon="clock" title="History and records" />
          <ListRow
            icon="message"
            title={`Ask ${coachFirst} about this`}
            subtitle="Opens a WhatsApp message you send"
          />
          {menuLeft.length > 0 && !paused ? (
            <ListRow
              icon="skip"
              title="Skip exercise"
              subtitle={`${coachFirst} sees it as skipped`}
              chevron={false}
              onPress={() => skip(menuLeft, `${menu!.name} skipped`)}
            />
          ) : null}
        </div>
      </Sheet>

      <Sheet
        open={sheetSet != null}
        title={sheetSet ? `Set ${sheetIndex + 1} · ${sheetExercise!.name}` : ""}
        subtitle={
          sheetSet?.status === "pending"
            ? "Not logged yet"
            : sheetSet?.status === "skipped"
              ? "Skipped"
              : sheetSet
                ? `Logged ${loggedText(sheetSet)}`
                : undefined
        }
        onClose={() => setSheetId(null)}
      >
        {sheetSet ? (
          <SetOptions
            key={sheetSet.id}
            set={sheetSet}
            coachFirst={coachFirst}
            onSave={(draft) => log(sheetSet, draft)}
            onUndo={() => {
              setSheetId(null);
              onRun((current) => ({
                ...current,
                session: updateSet(current.session, sheetSet.id, {
                  status: "pending",
                  actualReps: null,
                  actualLoad: null,
                }),
              }));
            }}
            onSkip={() => skip([sheetSet.id], `Set ${sheetIndex + 1} skipped`)}
            onClose={() => setSheetId(null)}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={finishAsked}
        title="Finish early?"
        subtitle={`${counts.total - counts.done} of ${counts.total} sets aren’t logged. ${coachFirst} will see which sets you did.`}
        onClose={() => onFinishAsked(false)}
      >
        <div className="phn-group">
          {left.map((row) => (
            <div key={row.id}>
              <span className="phn-row-t">
                <span className="phn-strong">{row.name}</span>
                <span className="phn-cap">{row.detail}</span>
              </span>
              <Tap className="phn-link" aria-label={`Go to ${row.name}`} onClick={() => goTo(row.id)}>
                Go to
              </Tap>
            </div>
          ))}
        </div>
        <div className="phn-stackbtns">
          <AppButton label="Finish anyway" onPress={onFinish} />
          <AppButton label="Keep going" variant="tint" onPress={() => onFinishAsked(false)} />
        </div>
      </Sheet>

      <Sheet open={discardOpen} title="Discard this workout?" onClose={() => setDiscardOpen(false)}>
        <p className="phn-ink2">
          {counts.done === 0
            ? "Nothing is logged yet."
            : `${counts.done} logged ${counts.done === 1 ? "set" : "sets"} won’t count.`}{" "}
          {coachFirst} will see this workout as skipped.
        </p>
        <div className="phn-stackbtns">
          <AppButton label="Discard workout" variant="danger" onPress={onDiscard} />
          <AppButton label="Keep logging" variant="tint" onPress={() => setDiscardOpen(false)} />
        </div>
      </Sheet>
    </>
  );
}

function loggedText(set: PhoneSet): string {
  const load = set.actualLoad ?? set.load;
  const reps = set.actualReps ?? set.reps;
  if (isBodyweight(load)) return reps == null ? "bodyweight" : `${reps} reps`;
  const text = plainKg(load) ? `${plainKg(load)} kg` : load!.trim();
  return reps == null ? text : `${text} × ${reps}`;
}

function ExerciseCard({
  exercise,
  coachFirst,
  drafts,
  activeId,
  field,
  disabled,
  onFold,
  onMenu,
  onField,
  onLog,
  onSet,
}: {
  exercise: PhoneExercise;
  coachFirst: string;
  drafts: Record<string, SetDraft>;
  activeId: string | null;
  field: SetField | null;
  disabled: boolean;
  onFold?: () => void;
  onMenu: () => void;
  onField: (set: PhoneSet, field: SetField) => void;
  onLog: (set: PhoneSet) => void;
  onSet: (set: PhoneSet) => void;
}) {
  const plan = planChip(exercise);
  const rest = exercise.sets.find((set) => set.restSeconds)?.restSeconds;
  const noLoad = (set: PhoneSet) =>
    set.status === "pending" ? draftOf(set, drafts).bodyweight : isBodyweight(set.actualLoad ?? set.load);
  const bodyweight = exercise.sets.every(noLoad);
  const active = exercise.sets.find((set) => set.id === activeId);
  const activeDraft = active && draftOf(active, drafts);
  const onTarget =
    active && activeDraft && !isChanged(active, activeDraft) && (activeDraft.bodyweight || activeDraft.load !== "");

  return (
    <div className="phn-card phn-ex">
      <div className="phn-ex-h">
        <IconTile icon="lift" />
        <p className="phn-h3">{exercise.name}</p>
        {onFold ? (
          <Tap aria-label={`Hide sets of ${exercise.name}`} onClick={onFold}>
            <Glyph name="up" size={20} />
          </Tap>
        ) : null}
        <Tap aria-label={`More for ${exercise.name}`} onClick={onMenu}>
          <Glyph name="more" size={20} />
        </Tap>
      </div>
      <div className="phn-ex-chips">
        {plan ? (
          <span className="is-plan">
            <Glyph name="target" size={15} />
            {plan}
          </span>
        ) : null}
        {rest ? (
          <span aria-label={`Rest ${clock(rest)}`}>
            <Glyph name="timer" size={15} />
            {clock(rest)}
          </span>
        ) : null}
      </div>
      {exercise.note ? (
        <div className="phn-cue">
          <i aria-hidden="true">{coachFirst.slice(0, 1).toUpperCase()}</i>
          <p>{exercise.note}</p>
        </div>
      ) : null}
      <div className={cx("phn-set is-head", bodyweight && "no-load")} aria-hidden="true">
        <span>Set</span>
        <span>Previous</span>
        {bodyweight ? null : <span>kg</span>}
        <span>Reps</span>
        <span>
          <Glyph name="check" size={15} stroke={2.6} />
        </span>
      </div>
      {exercise.sets.map((set, index) => (
        <SetRow
          key={set.id}
          set={set}
          number={index + 1}
          previous={previousText(exercise, index)}
          current={set.id === activeId}
          draft={draftOf(set, drafts)}
          bodyweight={noLoad(set)}
          field={set.id === activeId ? field : null}
          disabled={disabled}
          onField={(next) => onField(set, next)}
          onLog={() => onLog(set)}
          onOpen={() => onSet(set)}
        />
      ))}
      {onTarget ? (
        <p className="phn-legend">
          <i />
          <span className="phn-cap">Unfilled values are {coachFirst}’s targets. Tap ✓ to log them as is.</span>
        </p>
      ) : null}
    </div>
  );
}

function SetRow({
  set,
  number,
  previous,
  current,
  draft,
  bodyweight,
  field,
  disabled,
  onField,
  onLog,
  onOpen,
}: {
  set: PhoneSet;
  number: number;
  previous: string;
  current: boolean;
  draft: SetDraft;
  bodyweight: boolean;
  field: SetField | null;
  disabled: boolean;
  onField: (field: SetField) => void;
  onLog: () => void;
  onOpen: () => void;
}) {
  if (set.status !== "pending") {
    const done = set.status === "done";
    const load = loadText(set.actualLoad ?? set.load);
    const reps = set.actualReps ?? set.reps ?? "—";
    return (
      <Tap
        className={cx("phn-set", done ? "is-done" : "is-skipped", bodyweight && "no-load")}
        aria-label={`Set ${number}, ${done ? `${loggedText(set)}, logged` : "skipped"}. Change`}
        disabled={disabled}
        onClick={onOpen}
      >
        <span className="phn-set-n">{number}</span>
        <span className="phn-set-prev">{previous}</span>
        {done ? (
          <>
            {bodyweight ? null : <span className="phn-set-v">{load}</span>}
            <span className="phn-set-v">{reps}</span>
          </>
        ) : (
          <span className="phn-set-skip">Skipped</span>
        )}
        <span className="phn-set-ck">
          <Glyph name={done ? "check" : "skip"} size={done ? 18 : 16} stroke={done ? 2.8 : 2.4} />
        </span>
      </Tap>
    );
  }

  const cell = (name: SetField) => {
    const typed = draft[name];
    const value = typed || (name === "load" && !isBodyweight(set.load) ? loadText(set.load) : "");
    const unit = name === "load" ? "kg" : "reps";
    return (
      <Tap
        className={cx("phn-set-cell", field === name && "is-focus", !value ? "is-empty" : !isChanged(set, draft) && "is-target")}
        aria-label={`Set ${number} ${name}: ${value ? `${value}${name === "load" && typed ? " kg" : ""}` : "none"}`}
        disabled={disabled}
        onClick={() => onField(name)}
      >
        {value || unit}
      </Tap>
    );
  };
  const load = draft.load ? `${draft.load} kg` : isBodyweight(set.load) ? "" : loadText(set.load);
  const values = bodyweight || !load ? `${draft.reps || "—"} reps` : `${load} × ${draft.reps || "—"}`;
  return (
    <div className={cx("phn-set", current && "is-current", bodyweight && "no-load")}>
      <Tap className="phn-set-n" aria-label={`Set ${number} options`} disabled={disabled} onClick={onOpen}>
        {number}
      </Tap>
      <span className="phn-set-prev">{previous}</span>
      {bodyweight ? null : cell("load")}
      {cell("reps")}
      <Tap className="phn-set-ck" aria-label={`Log set ${number} · ${values}`} disabled={disabled} onClick={onLog}>
        <Glyph name="check" size={18} stroke={2.8} />
      </Tap>
    </div>
  );
}

function RestBar({
  rest,
  now,
  label,
  onMove,
  onSkip,
}: {
  rest: Rest;
  now: number;
  label: string;
  onMove: (delta: number) => void;
  onSkip: () => void;
}) {
  // The clock ticks every half second, so it can lag behind the start of the rest.
  const left = Math.min(rest.seconds, Math.max(1, Math.ceil((rest.endsAt - now) / 1000)));
  const spent = Math.min(1, Math.max(0, 1 - (rest.endsAt - now) / (rest.seconds * 1000)));
  return (
    <div className="phn-restbar">
      <i style={{ transform: `scaleX(${spent})` }} />
      <div>
        <span>{label}</span>
        <b role="timer" aria-label={`Rest, ${clock(left)} left`}>
          {clock(left)}
        </b>
      </div>
      <Tap aria-label="15 seconds less" onClick={() => onMove(-15)}>
        −15
      </Tap>
      <Tap aria-label="15 seconds more" onClick={() => onMove(15)}>
        +15
      </Tap>
      <Tap className="is-solid" aria-label="Skip rest" onClick={onSkip}>
        Skip
      </Tap>
    </div>
  );
}

function SetKeypad({
  keypad,
  set,
  number,
  draft,
  coachFirst,
  onKeypad,
  onDraft,
  onLog,
}: {
  keypad: Keypad;
  set: PhoneSet;
  number: number;
  draft: SetDraft;
  coachFirst: string;
  onKeypad: (keypad: Keypad | null) => void;
  onDraft: (patch: Partial<SetDraft>) => void;
  onLog: () => void;
}) {
  const { field, replace } = keypad;
  const isLoad = field === "load";
  const step = isLoad ? "2.5" : "1";
  const target = isLoad ? plainKg(set.load) && `${plainKg(set.load)} kg` : set.reps && String(set.reps);
  const type = (value: string, next = false) => {
    onDraft({ [field]: value });
    onKeypad({ field, replace: next });
  };
  const digit = (key: string) => (
    <Tap key={key} onClick={() => type(pressKey(draft[field], key, field, replace))}>
      {key}
    </Tap>
  );
  const move = (direction: 1 | -1) => (
    <Tap
      className="is-fn"
      aria-label={`${direction > 0 ? "Plus" : "Minus"} ${step}`}
      onClick={() => type(stepValue(draft[field], direction, field), true)}
    >
      {direction > 0 ? "+" : "−"}
      {step}
    </Tap>
  );
  return (
    <div className="phn-keys">
      <div className="phn-keys-h">
        <span className="phn-cap">
          Set {number} · {isLoad ? "Weight (kg)" : "Reps"}
          {target ? (
            <>
              {" "}
              · {coachFirst}’s target <b>{target}</b>
            </>
          ) : null}
        </span>
        <Tap
          className="phn-link"
          onClick={() => {
            onDraft({ bodyweight: !draft.bodyweight });
            onKeypad({ field: draft.bodyweight ? "load" : "reps", replace: true });
          }}
        >
          {draft.bodyweight ? "Use kg" : "Bodyweight"}
        </Tap>
        <Tap className="phn-link" aria-label="Close keypad" onClick={() => onKeypad(null)}>
          Done
        </Tap>
      </div>
      <div className="phn-keys-g">
        {["1", "2", "3"].map(digit)}
        {move(-1)}
        {["4", "5", "6"].map(digit)}
        {move(1)}
        {["7", "8", "9"].map(digit)}
        <Tap className="is-fn" aria-label="Delete" onClick={() => type(replace ? "" : draft[field].slice(0, -1))}>
          <Glyph name="erase" size={22} stroke={2} />
        </Tap>
        <Tap aria-label="Decimal point" disabled={!isLoad} onClick={() => type(pressKey(draft[field], ".", field, replace))}>
          .
        </Tap>
        {digit("0")}
        <Tap
          className="is-fn"
          aria-label={isLoad ? "Next: reps" : "Next: weight"}
          disabled={draft.bodyweight}
          onClick={() => onKeypad({ field: isLoad ? "reps" : "load", replace: true })}
        >
          Next
        </Tap>
        <Tap className="is-main" aria-label={`Log set ${number}`} onClick={onLog}>
          <Glyph name="check" size={18} stroke={2.8} />
          Log
        </Tap>
      </div>
    </div>
  );
}

/** A set's own sheet: change a logged one, log a skipped one, or skip one still to do. */
function SetOptions({
  set,
  coachFirst,
  onSave,
  onUndo,
  onSkip,
  onClose,
}: {
  set: PhoneSet;
  coachFirst: string;
  onSave: (draft: SetDraft) => void;
  onUndo: () => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const label = set.actualLoad ?? set.load;
  const bodyweight = isBodyweight(label);
  const hasKg = plainKg(label) !== "";
  const [load, setLoad] = useState(plainKg(label));
  const [reps, setReps] = useState(String(set.actualReps ?? set.reps ?? ""));

  if (set.status === "pending") {
    return (
      <div className="phn-stackbtns">
        <AppButton label="Skip set" variant="tint" onPress={onSkip} />
        <AppButton label="Keep it" variant="text" onPress={onClose} />
      </div>
    );
  }
  const logged = set.status === "done";
  return (
    <>
      <div className="phn-setform">
        {hasKg ? (
          <label>
            <span>Weight · kg</span>
            <input
              inputMode="decimal"
              value={load}
              maxLength={6}
              onChange={(event) => setLoad(event.target.value.replace(/[^\d.]/g, ""))}
            />
          </label>
        ) : null}
        <label>
          <span>Reps</span>
          <input
            inputMode="numeric"
            value={reps}
            maxLength={3}
            onChange={(event) => setReps(event.target.value.replace(/\D/g, ""))}
          />
        </label>
      </div>
      <p className="phn-cap">
        {logged ? `${coachFirst} sees the set as you last saved it.` : `${coachFirst} sees it as skipped until you log it.`}
      </p>
      <div className="phn-stackbtns">
        <AppButton
          label={logged ? "Save changes" : "Log set"}
          disabled={!(Number(reps) >= 1) || (hasKg && !(load !== "" && Number.isFinite(Number(load))))}
          onPress={() => onSave({ load, reps, bodyweight })}
        />
        {logged ? <AppButton label="Mark not done" variant="tint" onPress={onUndo} /> : null}
      </div>
    </>
  );
}
