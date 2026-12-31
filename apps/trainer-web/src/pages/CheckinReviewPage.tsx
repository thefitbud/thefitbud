import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BackLink } from "../components/BackLink";
import { useAuth } from "../auth/AuthProvider";
import { CardColumns } from "../components/card/Card";
import { ReadingColumn } from "../components/checkin-review/ReadingColumn";
import { SideColumn } from "../components/checkin-review/SideColumn";
import { useCheckinReview } from "../components/checkin-review/useCheckinReview";
import { EmptyState, ErrorState, LoadingCards } from "../components/StatePanels";
import { useBackTo, useOrigin } from "../layout/pageScroll";
import { apiClient } from "../lib/api";
import type { WorkspaceOutletContext } from "./workspaceContext";
import { LeaveDialog } from "../components/LeaveDialog";
import { useLeaveGuard } from "../components/form-builder/useLeaveGuard";
import "./CheckinReviewPage.css";

type ReviewStop = { checkinId: string; relationshipId: string };
type Pager = { index: number; total: number; prev: ReviewStop | null; next: ReviewStop | null };

/** "2 of 3 to review": this check-in in the inbox queue, with both neighbours. */
function usePager(checkinId: string): Pager | null {
  const [pager, setPager] = useState<Pager | null>(null);
  useEffect(() => {
    if (!checkinId) {
      setPager(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const inbox = await apiClient.listTrainerCheckinInbox();
        const queue = inbox.items.filter((row) => row.checkin.status === "submitted");
        const index = queue.findIndex((row) => row.checkin.id === checkinId);
        const stop = (row: (typeof queue)[number] | undefined): ReviewStop | null =>
          row
            ? { checkinId: row.checkin.id, relationshipId: row.coachingRelationshipId }
            : null;
        if (!cancelled) {
          setPager(
            index >= 0
              ? {
                  index: index + 1,
                  total: queue.length,
                  prev: stop(queue[index - 1]),
                  next: stop(queue[index + 1]),
                }
              : null,
          );
        }
      } catch {
        // The pager is a convenience; the review loads and saves without it.
        if (!cancelled) setPager(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checkinId]);
  return pager;
}

function Step({ to, label, children }: { to: string | null; label: string; children: React.ReactNode }) {
  return to ? (
    <Link className="checkin-review-step" aria-label={label} to={to}>
      {children}
    </Link>
  ) : (
    <span className="checkin-review-step is-off" aria-hidden="true">
      {children}
    </span>
  );
}

/** Keyed by check-in, so nothing typed for one can be saved to the next. */
export function CheckinReviewPage() {
  const { checkinId = "" } = useParams();
  return <Review key={checkinId} checkinId={checkinId} />;
}

function Review({ checkinId }: { checkinId: string }) {
  const navigate = useNavigate();
  const { me } = useAuth();
  const [searchParams] = useSearchParams();
  const { relationshipId: routeRelationshipId = "" } = useParams();
  const outlet = useOutletContext<WorkspaceOutletContext | undefined>();
  const workspace = outlet?.workspace ?? null;
  const refreshEpoch = outlet?.refreshEpoch ?? 0;
  const review = useCheckinReview({
    checkinId,
    refreshEpoch,
    onSaved: (outcome, relationshipId) => {
      if (outcome !== "adjust_coaching" || !relationshipId) return false;
      navigate(`/clients/${relationshipId}/plan`);
      return true;
    },
  });
  const { context, loading, error, message, online } = review;
  const pager = usePager(checkinId);
  const guard = useLeaveGuard(review.writing && review.form.note.trim() !== "");

  const relationshipId = routeRelationshipId || context?.checkin.coachingRelationshipId || "";
  const trainerTz = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const clientTz = workspace?.header.traineeTimezone ?? trainerTz;
  const clientName = workspace?.header.traineeDisplayName ?? "Client";
  const fromInbox = searchParams.get("from") === "inbox";
  // Keep "from the inbox" through the pager so Back-style context survives.
  const pagerQuery = fromInbox ? "?from=inbox" : "";
  const backToInbox = useBackTo("/checkins");
  // The client's header already leads back to Check-ins when it was opened from there.
  const headerLeadsToInbox = useOrigin().label === "Check-ins" && Boolean(workspace) && fromInbox;
  const stopPath = (stop: ReviewStop | null) =>
    stop
      ? `/clients/${stop.relationshipId}/check-ins/${stop.checkinId}${pagerQuery}`
      : null;

  return (
    <div className="workspace-page checkin-review-page" data-testid="screen-TW-20">
      <div className="checkin-review-top">
        {headerLeadsToInbox ? null : (
          <BackLink
            to={fromInbox || !relationshipId ? "/checkins" : `/clients/${relationshipId}/check-ins`}
            onClick={fromInbox ? backToInbox : undefined}
          >
            Check-ins
          </BackLink>
        )}
        {pager ? (
          <nav className="checkin-review-pager" aria-label="Check-ins to review">
            <span>
              {pager.index} of {pager.total} to review
            </span>
            <Step to={stopPath(pager.prev)} label="Previous check-in to review">
              <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
            </Step>
            <Step to={stopPath(pager.next)} label="Next check-in to review">
              <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
            </Step>
          </nav>
        ) : null}
      </div>

      {!online ? (
        <p className="offline-banner" role="status">
          You&apos;re offline. Saving is unavailable.
        </p>
      ) : null}
      {error ? <ErrorState message={error} screenId="TW-20" onRetry={review.retry} /> : null}
      {message ? (
        <p className="form-success" role="status">
          {message}
        </p>
      ) : null}
      {loading && !context ? <LoadingCards rail label="Loading review…" /> : null}
      {!loading && !context && !error ? <EmptyState title="Check-in not found." /> : null}

      {context ? (
        <CardColumns
          main={
            <ReadingColumn
              context={context}
              clientName={clientName}
              timeZone={clientTz}
              refreshKey={refreshEpoch}
            />
          }
          side={
            <SideColumn
              review={review}
              plan={{
                workspace,
                failed: Boolean(outlet?.workspaceError),
                retry: () => outlet?.reloadWorkspace(),
              }}
              clientName={clientName}
              timeZone={clientTz}
              trainerTimeZone={trainerTz}
              ended={outlet?.ended}
            />
          }
        />
      ) : null}
      <LeaveDialog guard={guard}>Your review note is not saved yet.</LeaveDialog>
    </div>
  );
}
