import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { ErrorState, NotFoundState } from "../../components/StatePanels";

/** Why a template or form is not on screen: it is gone, or it could not be read just now. */
export function LoadFailed({
  error,
  noun,
  onRetry,
  screenId,
}: {
  error: unknown;
  noun: "template" | "form";
  onRetry: () => void;
  screenId: string;
}) {
  if (error instanceof ApiClientError && error.status === 404) {
    return (
      <NotFoundState
        title={`This ${noun} isn't here any more`}
        message="It may have been deleted, or the link is old."
        backTo="/templates"
        backLabel="Go to Templates"
      />
    );
  }
  return (
    <ErrorState
      message={userFacingMessage(error, { fallback: `Couldn't load this ${noun}.` })}
      onRetry={onRetry}
      screenId={screenId}
    />
  );
}
