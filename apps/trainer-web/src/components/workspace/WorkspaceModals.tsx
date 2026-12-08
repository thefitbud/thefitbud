import type { TrainerNote } from "@fitbud/contracts";
import { NoteComposer } from "../NoteComposer";
import { CoachingLifecycleModals } from "../coaching/CoachingLifecycleModals";
import type { ReactNode } from "react";
import { Modal } from "../ui/Modal";

/**
 * The one place the workspace dialogs choose their container (D-TWF2-4):
 * the shared centred `ui/Modal`. `screenId` keeps the old screen anchors.
 */
export function WorkspaceDialog({
  screenId,
  title,
  subtitle,
  footer,
  onClose,
  children,
}: {
  screenId: string;
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal open onClose={onClose} title={title} subtitle={subtitle} footer={footer}>
      <div data-testid={screenId}>{children}</div>
    </Modal>
  );
}

export type WorkspaceModal =
  | { type: "note"; note?: TrainerNote }
  | { type: "end" }
  | { type: "reactivate" }
  | null;

export function WorkspaceModals({
  relationshipId,
  traineeName,
  traineeGender,
  lastPlanTitle,
  ended = false,
  modal,
  onClose,
  onChanged,
  onNoteSaved,
}: {
  relationshipId: string;
  traineeName: string;
  traineeGender?: string | null;
  lastPlanTitle?: string | null;
  ended?: boolean;
  modal: WorkspaceModal;
  onClose: () => void;
  onChanged: () => void;
  /** TW-34: the note is saved; the layout closes the dialog and shows the toast. */
  onNoteSaved: (message: string) => void;
}) {
  if (!modal) return null;

  if (modal.type === "note") {
    if (ended) {
      return null;
    }
    const firstName = traineeName.trim().split(/\s+/)[0] || traineeName;
    return (
      <WorkspaceDialog
        screenId="screen-TW-34"
        title={`${modal.note ? "Edit note" : "Add note"} for ${firstName}`}
        onClose={onClose}
      >
        <NoteComposer
          relationshipId={relationshipId}
          traineeName={traineeName}
          traineeGender={traineeGender}
          note={modal.note}
          onSaved={onNoteSaved}
          onClose={onClose}
        />
      </WorkspaceDialog>
    );
  }

  if (modal.type === "end") {
    return (
      <CoachingLifecycleModals
        mode="end"
        relationshipId={relationshipId}
        traineeName={traineeName}
        traineeGender={traineeGender}
        onClose={onClose}
        onChanged={onChanged}
      />
    );
  }

  return (
    <CoachingLifecycleModals
      mode="reactivate"
      relationshipId={relationshipId}
      traineeName={traineeName}
      traineeGender={traineeGender}
      lastPlanTitle={lastPlanTitle}
      onClose={onClose}
      onChanged={onChanged}
    />
  );
}
