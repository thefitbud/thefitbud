import type { ReactNode } from "react";
import type { useLeaveGuard } from "./form-builder/useLeaveGuard";
import { Button, Modal } from "./ui";

/** The question `useLeaveGuard` asks: keep editing, or go and lose what was typed. */
export function LeaveDialog({
  guard,
  children,
}: {
  guard: Pick<ReturnType<typeof useLeaveGuard>, "leaving" | "stay" | "leave">;
  children: ReactNode;
}) {
  return (
    <Modal
      open={guard.leaving}
      onClose={guard.stay}
      title="Leave without saving?"
      footer={
        <>
          <Button variant="secondary" onClick={guard.stay}>
            Keep editing
          </Button>
          <Button variant="danger" onClick={guard.leave}>
            Leave
          </Button>
        </>
      }
    >
      <p>{children}</p>
    </Modal>
  );
}
