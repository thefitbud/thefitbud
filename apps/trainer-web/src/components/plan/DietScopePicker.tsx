import type { DietAdjustmentScope } from "@fitbud/core";
import { formatCivilDate } from "@fitbud/core";
import { Button, ErrorState, Modal, ModalCancel, RadioCards } from "../ui";
import "./plan-modals.css";

export type TodayMealsPreview =
  | { status: "loading" }
  | { status: "error"; message: string; onRetry: () => void }
  | { status: "ready"; changing: string[]; protectedMeals: string[]; total: number };

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function PreviewLine({ preview }: { preview: TodayMealsPreview }) {
  if (preview.status === "loading") {
    return (
      <p className="publish-note" aria-busy="true">
        Checking today&apos;s meals…
      </p>
    );
  }
  if (preview.status === "error") {
    return (
      <ErrorState retryLabel="Retry" onRetry={preview.onRetry}>
        Couldn&apos;t check today&apos;s meals.
      </ErrorState>
    );
  }
  if (preview.total === 0) {
    return <p className="publish-note">No meals are scheduled for today.</p>;
  }
  if (preview.changing.length === 0) {
    return (
      <p className="publish-note" data-testid="diet-preview">
        All of today&apos;s meals are already logged. Nothing will change today.
      </p>
    );
  }
  const count = preview.changing.length;
  return (
    <p className="publish-note" data-testid="diet-preview">
      {count} {count === 1 ? "meal" : "meals"} will change today: {preview.changing.join(", ")}.
      {preview.protectedMeals.length > 0
        ? ` ${listNames(preview.protectedMeals)} ${
            preview.protectedMeals.length === 1 ? "is" : "are"
          } already logged and won't change.`
        : ""}
    </p>
  );
}

/**
 * Frame 156 / TW-15: diet change scope when a nutrition-only adjustment is published.
 * Values stay on the API's today_onward | today_only (frame's "Only Thursdays" is not in
 * DietAdjustmentScope — noted as a follow-up).
 */
export function DietScopePicker({
  value,
  onChange,
  preview,
  today,
  changeSummary,
  acting = false,
  error,
  onCancel,
  onApply,
}: {
  value: DietAdjustmentScope;
  onChange: (next: DietAdjustmentScope) => void;
  preview: TodayMealsPreview;
  /** Trainee-local civil today, for civil-date copy. */
  today: string;
  /** Under the title: the plan and whose it is. */
  changeSummary: string;
  acting?: boolean;
  /** Publishing failed. */
  error?: string | null;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <Modal
      open
      onClose={onCancel}
      title="Apply this change to…"
      subtitle={changeSummary}
      busy={acting}
      error={error}
      footer={
        <>
          <ModalCancel />
          <Button disabled={acting} onClick={onApply}>
            {acting ? "Applying…" : "Apply change"}
          </Button>
        </>
      }
    >
      <div className="ui-form" data-testid="screen-TW-15">
        <RadioCards
          aria-label="Diet change scope"
          value={value}
          onChange={onChange}
          disabled={acting}
          options={[
            {
              value: "today_onward",
              title: `From today, ${formatCivilDate(today)}`,
              detail:
                "Updates the plan from today. Today's and future meals that aren't logged yet will change.",
            },
            {
              value: "today_only",
              title: "Today only",
              detail:
                "Changes only today's meals that aren't logged yet. The plan stays the same from tomorrow.",
            },
          ]}
        />
        <PreviewLine preview={preview} />
        <p className="publish-help">Workouts aren&apos;t affected. Logged meals are protected.</p>
      </div>
    </Modal>
  );
}
