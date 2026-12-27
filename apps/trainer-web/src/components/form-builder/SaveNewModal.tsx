import { Button, Modal, ModalCancel } from "../ui";
import type { NewTemplate } from "./useNewTemplate";

/** Asked when the trainer leaves a new template with something in it. */
export function SaveNewModal({
  flow,
  noun = "template",
}: {
  flow: NewTemplate;
  noun?: "template" | "form";
}) {
  return (
    <Modal
      open={flow.leaving}
      onClose={flow.stay}
      title={`Save this ${noun}?`}
      busy={flow.saving}
      footerNote={
        <Button variant="danger-quiet" disabled={flow.saving} onClick={flow.leave}>
          Discard
        </Button>
      }
      footer={
        <>
          <ModalCancel>Keep editing</ModalCancel>
          <Button disabled={flow.saving} onClick={() => void flow.saveAndLeave()}>
            {flow.saving ? "Saving…" : `Save ${noun}`}
          </Button>
        </>
      }
    >
      <p>It isn&apos;t saved yet. Discard and nothing is kept.</p>
    </Modal>
  );
}
