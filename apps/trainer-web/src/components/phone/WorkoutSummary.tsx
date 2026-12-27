import { useState } from "react";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { AppButton, cx, Glyph, IconTile, Mast, Screen, SectionTitle, SentMark, StatRow, Tap } from "./appKit";
import { elapsedSeconds, type WorkoutRun } from "./WorkoutLog";
import { planChanges, setCounts, volumeKg } from "./workoutRules";

/** What the status bar says, so every time on the phone agrees with it. */
export const PHONE_TIME = "9:41 am";

export function runStats(run: WorkoutRun) {
  const { exercises } = run.session;
  const counts = setCounts(exercises);
  const volume = volumeKg(exercises);
  return [
    { label: "Duration", value: `${Math.max(1, Math.round(elapsedSeconds(run, Date.now()) / 60))} min` },
    { label: "Volume", value: volume > 0 ? `${formatNumber(volume)} kg` : "—" },
    { label: "Sets", value: `${counts.done} / ${counts.total}` },
  ];
}

export function WorkoutSummary({
  run,
  title,
  date,
  coachFirst,
  viewing,
  onSave,
  onClose,
}: {
  run: WorkoutRun;
  title: string;
  date: string;
  coachFirst: string;
  /** Opened again from the tab, after it was shared. */
  viewing: boolean;
  onSave: () => void;
  onClose: () => void;
}) {
  const [effort, setEffort] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const { exercises } = run.session;
  const changes = planChanges(exercises);
  const day = formatCivilDate(date);
  return (
    <Screen
      mast={
        viewing ? (
          <Mast title={title} subtitle={day} back="Workout" onBack={onClose} />
        ) : (
          <Mast title="Workout done" subtitle={`${title} · ${day}`} />
        )
      }
      footer={
        viewing ? (
          <AppButton label="Done" onPress={onClose} />
        ) : (
          <AppButton label={`Save and share with ${coachFirst}`} arrow onPress={onSave} />
        )
      }
    >
      <div className="phn-card">
        <StatRow items={runStats(run)} />
      </div>
      {changes.length > 0 ? (
        <div>
          <SectionTitle title="Changed from the plan" right={`${coachFirst} sees this`} />
          <div className="phn-card phn-list">
            {changes.map((row) => (
              <div key={row.id} className="phn-change">
                <IconTile icon={row.skipped ? "skip" : "arrow"} tone={row.skipped ? undefined : "done"} />
                <span className="phn-row-t">
                  <span className="phn-strong">{row.name}</span>
                  <span className="phn-cap">{row.detail}</span>
                </span>
                <b>{row.value}</b>
              </div>
            ))}
          </div>
        </div>
      ) : viewing ? (
        <div className="phn-card phn-note">
          <IconTile icon="check" tone="done" />
          <div>
            <p className="phn-strong">Done as planned</p>
            <p className="phn-cap">
              All {exercises.length} exercises · no changes from {coachFirst}’s plan
            </p>
          </div>
        </div>
      ) : null}
      {viewing ? null : (
        <div className="phn-effort">
          <div className="phn-effort-h">
            <p className="phn-h3">How hard was it?</p>
            <span className="phn-cap">Optional</span>
          </div>
          <div className="phn-effort-g" role="radiogroup" aria-label="How hard was it?">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((value) => (
              <Tap
                key={value}
                role="radio"
                aria-checked={effort === value}
                aria-label={`${value} of 10`}
                className={cx("phn-chip", effort === value && "is-on")}
                onClick={() => setEffort(effort === value ? null : value)}
              >
                {value}
              </Tap>
            ))}
          </div>
          <div className="phn-effort-f phn-cap">
            <span>1 Very easy · 5 Hard · 10 Max effort</span>
            {effort ? (
              <span>
                <b>{effort}</b> of 10
              </span>
            ) : null}
          </div>
          <label className="phn-field">
            <span>Note for {coachFirst}</span>
            <textarea
              value={note}
              placeholder={`Anything ${coachFirst} should know?`}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
        </div>
      )}
    </Screen>
  );
}

export function WorkoutShared({
  coachFirst,
  date,
  week,
  doneDates,
  planned,
  onDone,
}: {
  coachFirst: string;
  date: string;
  week: string[];
  doneDates: ReadonlySet<string>;
  planned: number;
  onDone: () => void;
}) {
  return (
    <Screen footer={<AppButton label="Done" onPress={onDone} />}>
      <SentMark
        title={`Shared with ${coachFirst}`}
        body={`Saved at ${PHONE_TIME}. ${coachFirst} will see your sets.`}
      />
      <div className="phn-card phn-week">
        <SectionTitle title="This week" right={`${doneDates.size} of ${planned} done`} />
        <div>
          {week.map((day) => (
            <span key={day}>
              <span className="phn-cap">{formatCivilDate(day).split(" ")[0]}</span>
              <i className={cx(doneDates.has(day) && "is-done", day === date && "is-new")}>
                {doneDates.has(day) ? <Glyph name="check" size={18} stroke={2.2} /> : null}
              </i>
            </span>
          ))}
        </div>
      </div>
    </Screen>
  );
}
