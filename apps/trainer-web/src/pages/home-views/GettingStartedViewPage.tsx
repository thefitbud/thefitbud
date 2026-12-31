import { UserPlus } from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import { GettingStartedAction } from "../home/SideLists";
import { useHomeSections, type GettingStartedRow } from "../home/useHomeSections";
import { HomeView, ViewEmpty, ViewError, ViewSkeleton, ViewStale } from "./HomeView";

/** The way from an invite to coaching, and how far each kind of row has come. */
const STEPS = ["Invited", "Joined", "Intake", "Ready to coach"] as const;
const DONE: Record<GettingStartedRow["kind"], number> = { invite: 1, intake: 3 };

function Steps({ kind }: { kind: GettingStartedRow["kind"] }) {
  const done = DONE[kind];
  return (
    <ol className="hv-steps" aria-label={`${done} of ${STEPS.length} steps done`}>
      {STEPS.map((step, i) => (
        <li key={step} className={i < done ? "is-done" : i === done ? "is-next" : undefined}>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** Everyone the trainer invited who is not being coached yet (D-WEB-42). */
export function GettingStartedViewPage() {
  const { me } = useAuth();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const { gettingStarted, sectionLoading, sectionErrors, failures, refreshSection } = useHomeSections({
    timeZone,
    only: ["gettingStarted"],
  });
  const error = sectionErrors.gettingStarted;
  const count = gettingStarted.length;
  const refresh = () => void refreshSection("gettingStarted");

  return (
    <HomeView
      testId="screen-home-getting-started"
      title="Getting started"
      count={count}
      countLabel={`${count} ${count === 1 ? "client" : "clients"}`}
      sub="Clients you invited who are not coaching-ready yet."
    >
      {error && count === 0 ? (
        <ViewError title={error} reason={failures.gettingStarted} onRetry={refresh} />
      ) : sectionLoading.gettingStarted && count === 0 ? (
        <ViewSkeleton label="Loading invites and intakes" rows={4} />
      ) : count === 0 ? (
        <ViewEmpty
          icon={<UserPlus size={28} strokeWidth={1.75} aria-hidden />}
          title="No invites or intakes are waiting"
        >
          A client you invite shows here until they join and you have reviewed their intake.
        </ViewEmpty>
      ) : (
        <div className="hv-card is-list">
          {error ? <ViewStale what="this list" onRetry={refresh} /> : null}
          <ul className="hv-list" aria-label="Getting started">
            {gettingStarted.map((row) => (
              <li key={row.id}>
                <div className="hv-row hv-row-steps">
                  <div data-part="who">
                    <b>{row.name}</b>
                    <span>{row.subtitle}</span>
                  </div>
                  <Steps kind={row.kind} />
                  <GettingStartedAction row={row} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </HomeView>
  );
}
