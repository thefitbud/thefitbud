import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CheckinFieldDefinition, OnboardingFieldDefinition } from "@fitbud/contracts";
import { formatCivilDate, onboardingAnswerErrors } from "@fitbud/core";
import {
  AppButton,
  cx,
  ErrorNote,
  Glyph,
  IconButton,
  IconTile,
  LinkText,
  Mast,
  PhotoSheet,
  Push,
  Screen,
  SectionTitle,
  SentMark,
  Sheet,
  StatRow,
  Ticks,
} from "./appKit";
import {
  answerText,
  checkinSteps,
  fitAnswer,
  intakeSteps,
  isBlank,
  isWeight,
  measureProblem,
  photoSlot,
  type Answer,
  type Answers,
  type CheckinSection,
  type MeasurementField,
} from "./formRules";
import { usePrefersReducedMotion } from "./motion";
import { CheckinQuestion, IntakeQuestion, MeasureQuestion, PhotoQuestion, WeightQuestion } from "./FormQuestions";

export type ClientFormProps = {
  coachFirst: string;
  today: string;
  /** The question being edited beside the phone. Choosing another moves the phone to it. */
  pickedIds?: readonly string[];
} & (
  | { kind: "checkin"; fields: readonly CheckinFieldDefinition[] }
  | { kind: "onboarding"; fields: readonly OnboardingFieldDefinition[] }
);

/** The client's check-in or intake form, as they fill it in. Answers stay in the phone. */
export function ClientFormPhone(props: ClientFormProps) {
  return props.kind === "checkin" ? <CheckinPhone {...props} /> : <IntakePhone {...props} />;
}

type AnyField = CheckinFieldDefinition | OnboardingFieldDefinition;

/** Answers by question, minus any that no longer suit it. They outlive edits to other questions. */
function useAnswers<F extends AnyField>(fields: readonly F[]) {
  const [given, setGiven] = useState<Answers>({});
  const answers: Answers = Object.fromEntries(fields.map((field) => [field.id, fitAnswer(field, given[field.id])]));
  return {
    answers,
    answer: (id: string) => (value: Answer | undefined) => setGiven((current) => ({ ...current, [id]: value })),
  };
}

/** Which step is on show, following the question picked beside the phone. */
function useSteps(stepIds: string[][], pickedIds: readonly string[] | undefined, onFollow?: () => void) {
  const [at, setAt] = useState({ index: 0, back: false });
  const index = Math.min(at.index, stepIds.length - 1);
  const pane = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);
  const still = usePrefersReducedMotion();

  const picked = pickedIds?.find((id) => stepIds.some((ids) => ids.includes(id)));
  const home = stepIds.findIndex((ids) => picked !== undefined && ids.includes(picked));
  const follow = useRef(onFollow);
  follow.current = onFollow;
  useEffect(() => {
    if (picked === undefined) return;
    pending.current = picked;
    follow.current?.();
    setAt((current) => ({ index: home, back: home < current.index }));
  }, [picked, home]);

  useEffect(() => {
    if (!pending.current || pending.current !== picked || index !== home) return;
    const target = [...(pane.current?.querySelectorAll<HTMLElement>("[data-question]") ?? [])].find(
      (node) => node.dataset.question === pending.current,
    );
    if (!pane.current || !target) return;
    pending.current = null;
    const box = pane.current.getBoundingClientRect();
    const spot = target.getBoundingClientRect();
    const scale = box.height / pane.current.offsetHeight || 1;
    const top = pane.current.scrollTop + (spot.top - box.top) / scale - 96;
    pane.current.scrollTo?.({ top, behavior: still ? "auto" : "smooth" });
  });

  function go(next: number) {
    setAt({ index: next, back: next < index });
    if (pane.current) pane.current.scrollTop = 0;
  }
  const stepClass = cx("phn-step", at.back && "is-back");
  return { index, go, pane, stepClass, picked };
}

/* ------------------------------------------------------------- check-in */

function CheckinPhone({
  fields,
  coachFirst,
  today,
  pickedIds,
}: Extract<ClientFormProps, { kind: "checkin" }>) {
  const { answers, answer } = useAnswers(fields);
  const [stage, setStage] = useState<"form" | "review" | "sent">("form");
  const [missing, setMissing] = useState(false);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const steps = checkinSteps(fields);
  const stepIds = steps.map((step) => step.sections.flatMap((section) => section.fields.map((field) => field.id)));
  const { index, go, pane, stepClass, picked } = useSteps(stepIds, pickedIds, () => {
    setStage("form");
    setPhotoId(null);
  });
  const step = steps[index]!;

  const question = (field: CheckinFieldDefinition, className: string, inside: ReactNode) => (
    <div key={field.id} data-question={field.id} className={cx(className, field.id === picked && "is-picked")}>
      {inside}
    </div>
  );
  const invalid = step.sections.some((section) =>
    section.fields.some(
      (field) => field.type === "measurement" && !isWeight(field) && measureProblem(field, answers[field.id]) != null,
    ),
  );

  function renderSection({ title, fields: asked }: CheckinSection) {
    if (title === "Measurements") {
      const weights = asked.filter(isWeight);
      const others = asked.filter((field) => !isWeight(field)) as MeasurementField[];
      return (
        <div key={title} className="phn-sectionbox">
          {weights.map((field) =>
            question(
              field,
              "phn-card is-form",
              <WeightQuestion answer={answers[field.id]} onAnswer={answer(field.id)} />,
            ),
          )}
          {others.length > 0 ? (
            <div className="phn-card is-form">
              <p className="phn-h3">Body measurements</p>
              <p className="phn-cap phn-measure-help">
                {others.length === 1
                  ? `${coachFirst} asks for this measurement.`
                  : `${coachFirst} asks for these ${others.length}.`}{" "}
                Measure in the morning, before breakfast.
              </p>
              {others.map((field) =>
                question(
                  field,
                  "phn-measure-row",
                  <MeasureQuestion field={field} answer={answers[field.id]} onAnswer={answer(field.id)} />,
                ),
              )}
            </div>
          ) : null}
        </div>
      );
    }
    const photos = title === "Photos";
    return (
      <div key={title} className="phn-sectionbox">
        {title === step.label ? null : <SectionTitle title={title} right={photos ? "Optional" : undefined} />}
        <div className={cx("phn-card is-form", photos && "phn-photos")}>
          {asked.map((field) =>
            field.type === "photo_intent"
              ? question(
                  field,
                  "phn-photo-slot",
                  <PhotoQuestion
                    field={field}
                    answer={answers[field.id]}
                    onOpen={() => setPhotoId(field.id)}
                    onRemove={() => answer(field.id)(undefined)}
                  />,
                )
              : question(
                  field,
                  "phn-question",
                  <CheckinQuestion field={field} answer={answers[field.id]} onAnswer={answer(field.id)} />,
                ),
          )}
        </div>
      </div>
    );
  }

  const photo = fields.find((field) => field.id === photoId);
  function setPhoto(value: Answer | undefined) {
    if (photoId) answer(photoId)(value);
    setPhotoId(null);
  }

  const answered = fields.filter((field) => !isBlank(answers[field.id]));
  const weight = answered.find(isWeight);
  const photos = answered.filter((field) => field.type === "photo_intent").length;
  const sent = [
    ...(weight ? [{ label: "Weight", value: answerText(weight, answers[weight.id]) }] : []),
    ...(photos > 0 ? [{ label: photos === 1 ? "Photo" : "Photos", value: String(photos) }] : []),
  ];

  return (
    <>
      <Screen
        scrollRef={pane}
        mast={
          <Mast
            title="Weekly check-in"
            subtitle={`Due ${formatCivilDate(today)}, 11:59 pm`}
            back="Back"
            onBack={index > 0 ? () => go(index - 1) : undefined}
            right={<IconButton icon="close" label="Close" />}
          >
            <div className="phn-steps">
              <Ticks done={index + 1} total={steps.length} />
              <p className="phn-cap">
                <b>{step.label}</b> · step {index + 1} of {steps.length}
              </p>
            </div>
          </Mast>
        }
        footer={
          <AppButton
            label="Continue"
            arrow
            disabled={invalid}
            onPress={() => {
              setMissing(false);
              if (index < steps.length - 1) go(index + 1);
              else setStage("review");
            }}
          />
        }
      >
        <div key={index} className={stepClass}>
          <p className="phn-cap phn-intro">Takes about 3 min. Only {coachFirst} sees your answers and photos.</p>
          {step.sections.map(renderSection)}
        </div>
      </Screen>

      <PhotoSheet
        open={photo !== undefined}
        title={photo?.type === "photo_intent" ? `${photoSlot(photo)} photo` : ""}
        added={photo !== undefined && !isBlank(answers[photo.id])}
        onAdd={() => setPhoto("added")}
        onRemove={() => setPhoto(undefined)}
        onClose={() => setPhotoId(null)}
      />

      <Push open={stage !== "form"} covered={stage === "sent"}>
        <Screen
          mast={
            <Mast
              title="Review"
              subtitle={`Send to ${coachFirst}`}
              back="Back"
              onBack={() => setStage("form")}
              right={<LinkText label="Cancel" onPress={() => setStage("form")} />}
            />
          }
          footer={
            <AppButton
              label={`Send to ${coachFirst}`}
              onPress={() => {
                const gaps = fields.some((field) => field.required && isBlank(answers[field.id]));
                setMissing(gaps);
                if (!gaps) setStage("sent");
              }}
            />
          }
        >
          {missing ? <ErrorNote message="Required check-in answers are missing." /> : null}
          <div className="phn-card phn-review">
            {answered.map((field) => (
              <div key={field.id}>
                <span className="phn-cap">{field.label}</span>
                <span className="phn-strong">{answerText(field, answers[field.id])}</span>
              </div>
            ))}
          </div>
        </Screen>
      </Push>

      <Push open={stage === "sent"}>
        <Screen footer={<AppButton label="Done" onPress={() => setStage("form")} />}>
          <SentMark
            className="is-checkin"
            title={`Sent to ${coachFirst}`}
            body={`${coachFirst} will review it. We'll let you know.`}
          />
          {sent.length > 0 ? (
            <div className="phn-card">
              <StatRow items={sent} />
            </div>
          ) : null}
        </Screen>
      </Push>
    </>
  );
}

/* --------------------------------------------------------------- intake */

function IntakePhone({
  fields,
  coachFirst,
  today,
  pickedIds,
}: Extract<ClientFormProps, { kind: "onboarding" }>) {
  const { answers, answer } = useAnswers(fields);
  const [sent, setSent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const steps = intakeSteps(fields);
  const { index, go, pane, stepClass, picked } = useSteps(
    steps.map((step) => step.map((field) => field.id)),
    pickedIds,
    () => setSent(false),
  );
  const last = index === steps.length - 1;

  function submit() {
    const numbers = new Set(fields.filter((field) => field.type === "number").map((field) => field.id));
    const given = Object.fromEntries(
      Object.entries(answers)
        .filter(([, value]) => !isBlank(value))
        .map(([id, value]) => [id, numbers.has(id) ? Number(value) : value]),
    );
    const errors = onboardingAnswerErrors([...fields], given as Parameters<typeof onboardingAnswerErrors>[1]);
    const ids = [...errors.missingFieldIds, ...errors.invalidFieldIds];
    setProblems(ids);
    if (ids.length === 0) {
      setSent(true);
      return;
    }
    go(steps.findIndex((step) => step.some((field) => ids.includes(field.id))));
  }

  return (
    <>
      <Screen
        className="is-intake"
        scrollRef={pane}
        fixed={
          <Mast
            title="Getting to know you"
            subtitle={`Step ${index + 1} of ${steps.length}`}
            right={<IconButton icon="close" label="Close" onPress={() => setLeaving(true)} />}
          >
            <div className="phn-steps">
              <Ticks done={index + 1} total={steps.length} />
            </div>
          </Mast>
        }
        footer={
          <>
            <div className="phn-intakefoot">
              {index > 0 ? <AppButton label="Back" variant="tint" onPress={() => go(index - 1)} /> : null}
              <AppButton
                label={last ? "Submit intake" : "Continue"}
                onPress={() => {
                  setSaved(true);
                  if (last) submit();
                  else go(index + 1);
                }}
              />
            </div>
            {saved ? <p className="phn-cap phn-savedline">Answers saved</p> : null}
          </>
        }
      >
        <div key={index} className={stepClass}>
          {steps[index]!.length === 0 ? (
            <p className="phn-ink3">Your coach hasn't added any questions yet.</p>
          ) : null}
          {steps[index]!.map((field) => (
            <div
              key={field.id}
              data-question={field.id}
              className={cx("phn-intakeq", field.id === picked && "is-picked")}
            >
              <IntakeQuestion
                field={field}
                answer={answers[field.id]}
                onAnswer={(value) => {
                  setProblems((current) => current.filter((id) => id !== field.id));
                  answer(field.id)(value);
                }}
              />
              {problems.includes(field.id) ? (
                <p className="phn-bad" role="alert">
                  Answer this question to continue.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </Screen>

      <Sheet
        open={leaving}
        title="Finish later?"
        subtitle="Your answers are saved. Sign in again any time to carry on."
        onClose={() => setLeaving(false)}
      >
        <AppButton label="Keep going" onPress={() => setLeaving(false)} />
        <AppButton label="Sign out" variant="outline" />
      </Sheet>

      <Push open={sent}>
        <Screen
          mast={
            <Mast title="Hi, there" subtitle={formatCivilDate(today)} right={<IconButton icon="user" label="Your account" />} />
          }
        >
          <div className="phn-card phn-waiting">
            <span>
              <Glyph name="clock" size={28} />
            </span>
            <p className="phn-h2">{coachFirst} is building your plan</p>
            <p>You'll get a notification when your first workout and meals are ready.</p>
          </div>
          <SectionTitle title="While you wait" />
          <div className="phn-card phn-list phn-wait">
            <div>
              <IconTile icon="note" />
              <span className="phn-row-t">
                <span className="phn-strong">Intake form</span>
                <span className="phn-cap">Sent {formatCivilDate(today)}</span>
              </span>
              <span className="phn-state is-done">Sent</span>
            </div>
            <div>
              <IconTile icon="bell" />
              <span className="phn-row-t">
                <span className="phn-strong">Reminders</span>
                <span className="phn-cap">Meals, workouts and check-ins</span>
              </span>
            </div>
          </div>
        </Screen>
      </Push>
    </>
  );
}
