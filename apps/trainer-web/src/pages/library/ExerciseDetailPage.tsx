import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { ExerciseLibraryItem } from "@fitbud/contracts";
import { BackLink } from "../../components/BackLink";
import { apiClient } from "../../lib/api";
import { ExerciseDialog } from "../../components/library/ExerciseDialog";
import { NotFoundState } from "../../components/StatePanels";
import { Button, ConfirmDialog, ErrorState, LoadingState, Toast } from "../../components/ui";
import { errorText } from "../templates/shared";
import {
  ExerciseChips,
  ExerciseDetailBody,
  useExerciseDetail,
} from "../../components/library/ExerciseDetailBody";

/**
 * Library exercise page at /library/exercises/:id (Z14-52, D-W14-51). FitBud exercises are
 * read-only; a trainer's own exercise can be edited here or archived.
 */
const LIST_PATH = "/templates/libraries/exercises";

export function ExerciseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { state, reload } = useExerciseDetail(id);
  const [acting, setActing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Same calls and copy the Library drawer used before this page replaced it.
  async function makeCopy(item: ExerciseLibraryItem) {
    setActing(true);
    setActionError(null);
    try {
      const copy = await apiClient.createExerciseLibraryItem({
        name: `${item.name} (mine)`,
        instructions: item.instructions,
        primaryMuscles: item.primaryMuscles,
        secondaryMuscles: item.secondaryMuscles,
        equipment: item.equipment,
        difficulty: item.difficulty,
      });
      navigate(`/library/exercises/${copy.id}`, { state: { notice: "Duplicated to mine." } });
    } catch (err) {
      setActionError(errorText(err, "Could not duplicate."));
    } finally {
      setActing(false);
    }
  }

  async function archive(item: ExerciseLibraryItem) {
    setActing(true);
    setActionError(null);
    try {
      await apiClient.deleteExerciseLibraryItem(item.id);
      navigate(LIST_PATH, { state: { notice: "Archived." } });
    } catch (err) {
      setActionError(errorText(err, "Could not archive. It may be referenced."));
    } finally {
      setActing(false);
    }
  }

  // Make my copy opens the copy's page with its message.
  const notice = (location.state as { notice?: unknown } | null)?.notice;
  useEffect(() => {
    if (typeof notice === "string") setToast(notice);
  }, [notice, id]);

  const name = state.status === "ready" ? state.detail.item.name : null;
  useEffect(() => {
    if (!name) return;
    const previous = document.title;
    document.title = `${name} · Library · FitBud`;
    return () => {
      document.title = previous;
    };
  }, [name]);

  return (
    <div className="exd-page" data-testid="exercise-detail-page">
      <BackLink to={LIST_PATH}>Exercises</BackLink>

      {state.status === "loading" ? (
        <div className="exd-loading" aria-busy="true">
          <LoadingState label="Loading exercise" />
          <LoadingState label="Loading exercise steps" />
        </div>
      ) : null}

      {state.status === "missing" ? (
        <NotFoundState
          title="This exercise isn't in your library"
          message="It may have been removed, or the link is old."
          backTo={LIST_PATH}
          backLabel="Back to exercises"
        />
      ) : null}

      {state.status === "error" ? (
        <ErrorState onRetry={reload}>{state.message}</ErrorState>
      ) : null}

      {state.status === "ready" ? (
        <>
          <header className="exd-head">
            <div>
              <h1>{state.detail.item.name}</h1>
              <ExerciseChips item={state.detail.item} />
            </div>
            <div className="exd-actions">
              {state.detail.item.ownership === "trainer" ? (
                <>
                  <Button
                    variant="secondary"
                    onClick={() => setEditing(true)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={acting}
                    onClick={() => {
                      setActionError(null);
                      setConfirmArchive(true);
                    }}
                  >
                    Archive
                  </Button>
                </>
              ) : (
                <Button variant="secondary" disabled={acting} onClick={() => void makeCopy(state.detail.item)}>
                  Make my copy
                </Button>
              )}
            </div>
          </header>
          {actionError && !confirmArchive ? (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          ) : null}
          {state.detail.item.ownership === "global" ? (
            <p className="exd-note" role="note">
              FitBud base exercises can&apos;t be edited. Make your own copy to change it.
            </p>
          ) : null}
          <ConfirmDialog
            open={confirmArchive}
            onClose={() => {
              setConfirmArchive(false);
              setActionError(null);
            }}
            title="Archive exercise?"
            confirmLabel="Archive"
            busyLabel="Archiving…"
            busy={acting}
            error={actionError}
            onConfirm={() => void archive(state.detail.item)}
          >
            <p>
              {state.detail.item.name} leaves your library. Plans and templates that already use it
              keep it.
            </p>
          </ConfirmDialog>
          {editing ? (
            <ExerciseDialog
              item={state.detail.item}
              onClose={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                setToast("Changes saved");
                reload();
              }}
            />
          ) : null}
          <ExerciseDetailBody detail={state.detail} layout="page" />
        </>
      ) : null}
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
