import { useState } from "react";
import { Link } from "react-router-dom";
import { ErrorState, LoadingState, SidePanel } from "../ui";
import {
  ExerciseChips,
  ExerciseDetailBody,
  exerciseDetailPath,
  useExerciseDetail,
} from "../library/ExerciseDetailBody";

/**
 * Builder side panel (Z14-52): the shared exercise detail in the 540 px docked panel, so unsaved
 * builder edits stay on screen. Esc and Close hand focus back to the info button that opened it
 * (SidePanel's dialog hook restores it). "Open full page" opens a new tab so the builder, and
 * whatever is unsaved in it, stays put. Related exercises swap the panel's content in place.
 */
export function ExerciseDetailPanel({
  exerciseId,
  exerciseName,
  onClose,
}: {
  exerciseId: string | null;
  exerciseName: string;
  onClose: () => void;
}) {
  // A related exercise opened inside the panel overrides the row that opened it.
  const [override, setOverride] = useState<{ base: string; id: string } | null>(null);
  const activeId = override && override.base === exerciseId ? override.id : exerciseId;
  const { state, reload } = useExerciseDetail(activeId ?? undefined);
  const title = state.status === "ready" ? state.detail.item.name : exerciseName;

  function close() {
    setOverride(null);
    onClose();
  }

  return (
    <SidePanel
      open={exerciseId != null}
      onClose={close}
      title={title}
      footer={
        activeId ? (
          <Link
            className="exd-open-full"
            to={exerciseDetailPath(activeId)}
            target="_blank"
            rel="noopener"
          >
            Open full page<span className="sr-only"> (opens in a new tab)</span>
          </Link>
        ) : null
      }
    >
      <div data-testid="exercise-detail-panel">
        {state.status === "loading" ? (
          <div className="exd-loading" aria-busy="true">
            <LoadingState label="Loading exercise" />
          </div>
        ) : null}
        {state.status === "missing" ? (
          <p role="status">This exercise isn&apos;t in your library.</p>
        ) : null}
        {state.status === "error" ? <ErrorState onRetry={reload}>{state.message}</ErrorState> : null}
        {state.status === "ready" ? (
          <>
            <div className="exd-panel-head">
              <ExerciseChips item={state.detail.item} />
            </div>
            <ExerciseDetailBody
              detail={state.detail}
              layout="panel"
              onOpenRelated={(id) => exerciseId && setOverride({ base: exerciseId, id })}
            />
          </>
        ) : null}
      </div>
    </SidePanel>
  );
}
