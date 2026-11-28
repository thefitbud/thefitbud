import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import type { ExerciseLibraryItem } from "@fitbud/contracts";
import { apiClient } from "../../lib/api";
import { Button as LegacyButton } from "../../components/Button";
import { Button, ErrorState, LoadingState } from "../../components/ui";
import { errorText } from "../templates/shared";
import {
  ExerciseChips,
  ExerciseDetailBody,
  useExerciseDetail,
} from "../../components/library/ExerciseDetailBody";

/**
 * Library exercise page at /library/exercises/:id (Z14-52, D-W14-51). FitBud exercises are
 * read-only; a trainer's own exercise gets Edit, which opens the existing edit form in the
 * Library list and returns here after Save or Cancel.
 */
const LIST_PATH = "/templates/libraries/exercises";

export function ExerciseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { state, reload } = useExerciseDetail(id);
  const [acting, setActing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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
      setConfirmArchive(false);
      setActionError(errorText(err, "Could not archive. It may be referenced."));
    } finally {
      setActing(false);
    }
  }

  const notice = (location.state as { notice?: unknown } | null)?.notice;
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
      <nav aria-label="Breadcrumb">
        <ol className="exd-crumb">
          <li>
            <Link to={LIST_PATH}>Library</Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link to={LIST_PATH}>Exercises</Link>
          </li>
          {name ? (
            <>
              <li aria-hidden="true">/</li>
              <li aria-current="page">{name}</li>
            </>
          ) : null}
        </ol>
      </nav>
      <Link className="exd-back" to={LIST_PATH}>
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
        Exercises
      </Link>

      {state.status === "loading" ? (
        <div className="exd-loading" aria-busy="true">
          <LoadingState label="Loading exercise" />
          <LoadingState label="Loading exercise steps" />
        </div>
      ) : null}

      {state.status === "missing" ? (
        <div className="exd-missing" role="status">
          <p>This exercise isn&apos;t in your library.</p>
          <Link className="ui-btn ui-btn-secondary" to={LIST_PATH}>
            Back to exercises
          </Link>
        </div>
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
                    onClick={() =>
                      navigate(`${LIST_PATH}?edit=${encodeURIComponent(state.detail.item.id)}`, {
                        state: { returnTo: `/library/exercises/${state.detail.item.id}` },
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button variant="secondary" disabled={acting} onClick={() => setConfirmArchive(true)}>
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
          {typeof notice === "string" ? (
            <p className="form-success" role="status">
              {notice}
            </p>
          ) : null}
          {actionError ? (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          ) : null}
          {state.detail.item.ownership === "global" ? (
            <p className="exd-note" role="note">
              FitBud base exercises can&apos;t be edited. Make your own copy to change it.
            </p>
          ) : null}
          {confirmArchive ? (
            <div className="modal-scrim" role="presentation" onClick={() => setConfirmArchive(false)}>
              <dialog open className="modal-card" aria-labelledby="exd-archive-title" onClick={(event) => event.stopPropagation()}>
                <h2 id="exd-archive-title">Archive exercise?</h2>
                <p>
                  Archive <em>{state.detail.item.name}</em>? Referenced items are archived, not
                  deleted.
                </p>
                <div className="button-row">
                  <LegacyButton
                    variant="destructive"
                    disabled={acting}
                    onClick={() => void archive(state.detail.item)}
                  >
                    Archive
                  </LegacyButton>
                  <LegacyButton variant="tertiary" onClick={() => setConfirmArchive(false)}>
                    Cancel
                  </LegacyButton>
                </div>
              </dialog>
            </div>
          ) : null}
          <ExerciseDetailBody detail={state.detail} layout="page" />
        </>
      ) : null}
    </div>
  );
}
