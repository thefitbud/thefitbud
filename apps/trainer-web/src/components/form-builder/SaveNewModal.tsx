import { Button, Modal } from "../ui";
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
      footer={
        <>
          <Button variant="secondary" onClick={flow.stay}>
            Keep editing
          </Button>
          <Button variant="secondary" disabled={flow.saving} onClick={flow.leave}>
            Discard
          </Button>
          <Button variant="primary" disabled={flow.saving} onClick={() => void flow.saveAndLeave()}>
            {flow.saving ? "Saving…" : `Save ${noun}`}
          </Button>
        </>
      }
    >
      <p>It isn&apos;t saved yet. Discard and nothing is kept.</p>
    </Modal>
  );
}
