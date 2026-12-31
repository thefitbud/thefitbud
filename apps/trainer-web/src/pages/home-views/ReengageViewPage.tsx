import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { formatCivilDate, formatLocalDate } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { useUndoToast } from "../../components/attention/useUndoToast";
import { quietFor, ReengageAction } from "../home/SideLists";
import { useHomeSections } from "../home/useHomeSections";
import { HomeView, ViewEmpty, ViewError, ViewSkeleton, ViewStale } from "./HomeView";

/** Every client who went quiet, with a WhatsApp message ready to send (D-WEB-42). */
export function ReengageViewPage() {
  const { me } = useAuth();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const today = formatLocalDate(new Date(), timeZone);
  const { reengage, lastLogged, sectionLoading, sectionErrors, failures, refreshReengage } =
    useHomeSections({ timeZone, only: ["reengage", "gettingStarted"] });
  const error = sectionErrors.reengage;
  const { toast, say } = useUndoToast();
  const count = reengage.length;

  return (
    <HomeView
      testId="screen-home-re-engage"
      title="Re-engage on WhatsApp"
      count={count}
      countLabel={`${count} ${count === 1 ? "client" : "clients"}`}
      sub="Clients with no logs recently whose reminders went unanswered."
    >
      {error && count === 0 ? (
        <ViewError title={error} reason={failures.reengage} onRetry={() => void refreshReengage()} />
      ) : sectionLoading.reengage && count === 0 ? (
        <ViewSkeleton label="Loading clients to re-engage" rows={4} />
      ) : count === 0 ? (
        <ViewEmpty
          icon={<MessageCircle size={28} strokeWidth={1.75} aria-hidden />}
          title="Nobody has gone quiet"
        >
          A client who stops logging and doesn&apos;t answer reminders shows up here.
        </ViewEmpty>
      ) : (
        <>
          <div className="hv-card is-list">
            {error ? (
              <ViewStale what="this list" onRetry={() => void refreshReengage()} />
            ) : null}
            <ul className="hv-list" aria-label="Re-engage on WhatsApp">
              {reengage.map((item) => {
                const last = lastLogged.get(item.relationshipId);
                return (
                  <li key={item.relationshipId}>
                    <div className="hv-row hv-row-act">
                      <Link className="hv-name" to={`/clients/${item.relationshipId}`}>
                        {item.traineeDisplayName}
                      </Link>
                      <span data-part="what">{quietFor(last, today)}, reminders unanswered</span>
                      <span data-part="when">
                        {last ? `Last logged ${formatCivilDate(last)}` : ""}
                      </span>
                      <span data-part="far" />
                      <ReengageAction
                        item={item}
                        onOpened={() => say("Opened WhatsApp · today")}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="hv-note">
            Opens WhatsApp with a message written as you. You can edit it, and you press Send.
          </p>
        </>
      )}
      {toast}
    </HomeView>
  );
}
