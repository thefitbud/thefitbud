import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { Button, ErrorState, LoadingState } from "../../components/ui";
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
  const { state, reload } = useExerciseDetail(id);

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
            {state.detail.item.ownership === "trainer" ? (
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
            ) : null}
          </header>
          <ExerciseDetailBody detail={state.detail} layout="page" />
        </>
      ) : null}
    </div>
  );
}
