import type { ReactNode } from "react";
import type { useLeaveGuard } from "./form-builder/useLeaveGuard";
import { ConfirmDialog } from "./ui";

/** The question `useLeaveGuard` asks: keep editing, or go and lose what was typed. */
export function LeaveDialog({
  guard,
  children,
}: {
  guard: Pick<ReturnType<typeof useLeaveGuard>, "leaving" | "stay" | "leave">;
  children: ReactNode;
}) {
  return (
    <ConfirmDialog
      open={guard.leaving}
      onClose={guard.stay}
      title="Leave without saving?"
      cancelLabel="Keep editing"
      confirmLabel="Leave"
      onConfirm={guard.leave}
    >
      <p>{children}</p>
    </ConfirmDialog>
  );
}
