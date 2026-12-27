import type { ReactNode } from "react";
import {
  Bell,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Dumbbell,
  Scale,
  Target,
  Utensils,
} from "lucide-react";
import type { ConfigurationSectionId } from "@fitbud/contracts";
import { Button, Modal, ModalCancel } from "../../components/ui";
import type { VersionChange } from "./versionChanges";

function ConfigureDialog({
  title,
  lede,
  children,
  cancelLabel,
  confirmLabel,
  busy,
  error,
  onCancel,
  onConfirm,
  testId,
}: {
  title: string;
  lede: string;
  children: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  testId: string;
}) {
  return (
    <Modal
      open
      onClose={onCancel}
      title={title}
      subtitle={lede}
      busy={busy}
      error={error}
      testId={testId}
      footer={
        <>
          <ModalCancel>{cancelLabel}</ModalCancel>
          <Button autoFocus disabled={busy} aria-busy={busy} onClick={onConfirm}>
            {busy ? "Saving…" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="ui-form">{children}</div>
    </Modal>
  );
}

export type ActivateSummaryRow = { label: string; value: string };

/** DS3 Activate: everything that starts, then one atomic activate call. */
export function ActivateDialog({
  firstName,
  rows,
  notice,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  firstName: string;
  rows: ActivateSummaryRow[];
  notice: string | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfigureDialog
      testId="configure-activate-dialog"
      title={`Start coaching ${firstName}?`}
      lede={`${firstName} gets everything below from the start date. You can change any of it later with Save as v2.`}
      cancelLabel="Back to setup"
      confirmLabel="Activate coaching"
      busy={busy}
      error={error}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <dl className="cs-dialog-summary">
        {rows.map((row) => (
          <div key={row.label} className="cs-dialog-summary-row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      {notice ? (
        <p className="cs-dialog-notice">
          <Bell className="ui-i" strokeWidth={1.75} aria-hidden="true" />
          <span>{notice}</span>
        </p>
      ) : null}
    </ConfigureDialog>
  );
}

const SECTION_ICON: Record<ConfigurationSectionId, typeof Target> = {
  goal: Target,
  expectations: Dumbbell,
  checkins: ClipboardCheck,
  tracking: Scale,
};

/** DS3 draws meals with a fork and knife, workouts with a dumbbell. */
const MEAL_KEYS = new Set([
  "mealsPerDay",
  "confirmationWindowHours",
  "photoRequirement",
]);

/** DS3 Save as vN+1: the changes only, and the day they apply from. */
export function SaveVersionDialog({
  firstName,
  currentVersion,
  nextVersion,
  changes,
  startsLabel,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  firstName: string;
  /** The active version this replaces, or null when it is not known (a draft saved earlier). */
  currentVersion: number | null;
  nextVersion: number;
  /** Null when the draft was saved in an earlier visit and the diff is not known. */
  changes: VersionChange[] | null;
  startsLabel: string | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const previous = currentVersion ?? nextVersion - 1;
  return (
    <ConfigureDialog
      testId="configure-save-version-dialog"
      title={`Save as version ${nextVersion}?`}
      lede={`Version ${previous} is kept as it was. ${firstName} gets the new targets from tomorrow.`}
      cancelLabel="Keep editing"
      confirmLabel={`Save as version ${nextVersion}`}
      busy={busy}
      error={error}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {changes ? (
        <>
          <p className="cs-dialog-label">What changes · {changes.length}</p>
          <ul className="cs-dialog-diff" aria-label="What changes">
            {changes.map((change) => {
              const Icon = MEAL_KEYS.has(change.key)
                ? Utensils
                : SECTION_ICON[change.section];
              return (
                <li key={change.key}>
                  <Icon className="ui-i" strokeWidth={1.75} aria-hidden="true" />
                  <span className="cs-dialog-diff-label">{change.label}</span>
                  <span className="cs-dialog-diff-value">
                    {change.from != null ? (
                      <>
                        <s>
                          <span className="sr-only">from </span>
                          {change.from}
                        </s>
                        <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
                      </>
                    ) : null}
                    <em>
                      {change.from != null ? (
                        <span className="sr-only">to </span>
                      ) : null}
                      {change.to}
                    </em>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="cs-dialog-label">
          {`Version ${nextVersion} was saved as a draft earlier. Its changes from version ${previous} aren't listed here.`}
        </p>
      )}
      <p className="cs-dialog-label">Starts</p>
      <div className="cs-dialog-starts" aria-label="Starts">
        <CalendarDays className="ui-i" strokeWidth={1.75} aria-hidden="true" />
        <div>
          <b>{startsLabel ? `Tomorrow · ${startsLabel}` : "Tomorrow"}</b>
          <span>Today&apos;s plan stays as it is.</span>
        </div>
      </div>
    </ConfigureDialog>
  );
}
