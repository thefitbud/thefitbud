import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { TrainerNote } from "@fitbud/contracts";
import { formatRelative, labelFor } from "@fitbud/core";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { stage1Api } from "../../lib/stage1-api";
import { Card, CardLoading } from "../card/Card";
import { OverflowMenu } from "../OverflowMenu";
import { ErrorState } from "../StatePanels";
import { Button } from "../ui/Button";
import { WorkspaceDialog } from "../workspace/WorkspaceModals";
import "./coach-notes.css";

type LoadError = { message: string; requestId: string | null };

/** The coach's notes on one client, newest first. */
export function useCoachNotes(relationshipId: string, enabled: boolean, refreshEpoch: number) {
  const [notes, setNotes] = useState<TrainerNote[] | null>(null);
  const [loadError, setLoadError] = useState<LoadError | null>(null);

  const reload = useCallback(() => {
    if (!relationshipId) return;
    void apiClient
      .listTrainerNotes(relationshipId)
      .then((res) => {
        setLoadError(null);
        setNotes(res.items);
      })
      .catch((err: unknown) => {
        const requestId = err instanceof ApiClientError ? err.requestId : null;
        setLoadError({
          message: userFacingMessage(err, { fallback: "Could not load notes." }),
          requestId: requestId && requestId !== "unknown" ? requestId : null,
        });
      });
  }, [relationshipId]);

  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload, refreshEpoch]);

  return { notes, loadError, reload };
}

/**
 * The coach's notes as a card, the same on Overview and History. What can be done
 * to one is in its own menu; an ended client's notes are only read (D-WEB-25).
 */
export function CoachNotesCard({
  relationshipId,
  refreshEpoch,
  online,
  readOnly = false,
  first,
  screenId,
  onAdd,
  onEdit,
}: {
  relationshipId: string;
  refreshEpoch: number;
  online: boolean;
  readOnly?: boolean;
  /** Notes shown before "Show older notes". */
  first: number;
  screenId: string;
  onAdd: () => void;
  onEdit: (note: TrainerNote) => void;
}) {
  const { notes, loadError, reload } = useCoachNotes(relationshipId, true, refreshEpoch);
  const [showAll, setShowAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TrainerNote | null>(null);

  async function change(note: TrainerNote, run: () => Promise<unknown>, fallback: string) {
    setBusyId(note.id);
    setError(null);
    try {
      await run();
      reload();
    } catch (err) {
      setError(userFacingMessage(err, { fallback }));
    } finally {
      setBusyId(null);
    }
  }

  const shown = showAll ? (notes ?? []) : (notes ?? []).slice(0, first);
  return (
    <Card
      title="Coach notes"
      testId="coach-notes"
      action={
        readOnly ? undefined : (
          <button type="button" className="fc-link" disabled={!online} onClick={onAdd}>
            <Plus size={15} strokeWidth={2} aria-hidden />
            Add note
          </button>
        )
      }
    >
      {error ? (
        <p className="fc-none form-error" role="alert">
          {error}
        </p>
      ) : null}
      {loadError ? (
        <ErrorState
          kind="server"
          title="We couldn't load notes"
          message={loadError.message}
          requestId={loadError.requestId}
          onRetry={reload}
          screenId={screenId}
        />
      ) : notes === null ? (
        <CardLoading label="Loading notes…" />
      ) : notes.length === 0 ? (
        <p className="fc-none">No notes yet</p>
      ) : (
        <>
          <ul className="fc-list cn-list">
            {shown.map((note) => {
              const disabled = !online || busyId === note.id;
              return (
                <li key={note.id}>
                  <div>
                    <p>{note.body}</p>
                    <span className="cn-meta">
                      {labelFor("trainer_note_visibility", note.visibility)} ·{" "}
                      <time dateTime={note.createdAt}>{formatRelative(note.createdAt)}</time>
                    </span>
                  </div>
                  {readOnly ? null : (
                    <OverflowMenu
                      label={`More actions for the note “${note.body.slice(0, 40)}”`}
                      items={[
                        { id: "edit", label: "Edit", disabled, onSelect: () => onEdit(note) },
                        ...(note.visibility === "client"
                          ? [
                              {
                                id: "private",
                                label: "Make private",
                                disabled,
                                onSelect: () =>
                                  void change(
                                    note,
                                    () =>
                                      stage1Api.patchTrainerNote(
                                        relationshipId,
                                        note.id,
                                        { visibility: "private" },
                                        createIdempotencyKey(),
                                      ),
                                    "Could not update note.",
                                  ),
                              },
                            ]
                          : []),
                        {
                          id: "delete",
                          label: "Delete",
                          destructive: true,
                          disabled,
                          onSelect: () => setPendingDelete(note),
                        },
                      ]}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {notes.length > shown.length ? (
            <div className="fc-more">
              <button type="button" className="fc-link" onClick={() => setShowAll(true)}>
                Show older notes
              </button>
            </div>
          ) : null}
        </>
      )}

      {pendingDelete ? (
        <WorkspaceDialog
          screenId="screen-TW-34-delete"
          title="Delete this note?"
          onClose={() => setPendingDelete(null)}
          footer={
            <>
              <span className="ui-sp" />
              <Button variant="secondary" onClick={() => setPendingDelete(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={!online}
                onClick={() => {
                  const note = pendingDelete;
                  setPendingDelete(null);
                  void change(
                    note,
                    () => apiClient.deleteTrainerNote(relationshipId, note.id),
                    "Could not delete note.",
                  );
                }}
              >
                Delete note
              </Button>
            </>
          }
        >
          <p className="muted">This cannot be undone.</p>
        </WorkspaceDialog>
      ) : null}
    </Card>
  );
}
