import { useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { flash } from "../../components/flash";
import { ConfirmDialog } from "../../components/ui";
import { apiClient } from "../../lib/api";

export type DeletableKind = "plan" | "checkin" | "onboarding";

const REMOVE: Record<DeletableKind, (id: string) => Promise<void>> = {
  plan: (id) => apiClient.deletePlanTemplate(id),
  checkin: (id) => apiClient.deleteCheckinFormTemplate(id),
  onboarding: (id) => apiClient.deleteOnboardingFormTemplate(id),
};

export function DeleteTemplateModal({
  kind,
  id,
  name,
  onClose,
  onDeleted,
}: {
  kind: DeletableKind;
  id: string;
  name: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A form that clients depend on stays; asking again would not change that.
  const [refused, setRefused] = useState(false);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await REMOVE[kind](id);
    } catch (err) {
      // Already deleted, in another tab or on an earlier try: that is what was asked.
      if (!(err instanceof ApiClientError && err.status === 404)) {
        setRefused(err instanceof ApiClientError && err.status === 409);
        setError(userFacingMessage(err, { fallback: "Couldn't delete it. Try again." }));
        setDeleting(false);
        return;
      }
    }
    flash(`Deleted “${name}”`);
    onDeleted();
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={`Delete “${name}”?`}
      confirmLabel={refused ? undefined : kind === "plan" ? "Delete template" : "Delete form"}
      busyLabel="Deleting…"
      cancelLabel={refused ? "Close" : "Cancel"}
      busy={deleting}
      error={error}
      onConfirm={() => void remove()}
    >
      {refused ? null : (
        <p>
          {kind === "plan"
            ? "Clients who already have this plan keep it."
            : "This can't be undone."}
        </p>
      )}
    </ConfirmDialog>
  );
}
