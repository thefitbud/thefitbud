import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { userFacingMessage } from "@fitbud/api-client";
import { apiClient } from "../../lib/api";
import { CoachingLifecycleModals } from "../../components/coaching/CoachingLifecycleModals";
import { pageClientDirectory } from "../../lib/clients";
import { ErrorState } from "../../components/StatePanels";
import { SettingsCard } from "./SettingsLayout";

export function EndedClientsSettingsPage() {
  const [items, setItems] = useState<ClientDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reactivateId, setReactivateId] = useState<string | null>(null);
  const [nameById, setNameById] = useState<Map<string, string>>(new Map());
  const [planById, setPlanById] = useState<Map<string, string | null>>(
    new Map(),
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await pageClientDirectory((q) => apiClient.listClients(q), {
        q: "",
        status: ["ended"],
        adherenceState: [],
        goal: [],
        renewal: [],
        updates: false,
        paused: false,
        sort: "recent",
        segment: "ended",
      });
      const ended = all.filter(
        (item) => item.status === "ended" && item.relationshipId,
      );
      setItems(ended);
      const names = new Map<string, string>();
      const plans = new Map<string, string | null>();
      for (const item of ended) {
        if (item.relationshipId) {
          names.set(item.relationshipId, item.traineeDisplayName);
          plans.set(item.relationshipId, item.effectivePlan?.title ?? null);
        }
      }
      setNameById(names);
      setPlanById(plans);
    } catch (err) {
      setItems([]);
      setError(
        userFacingMessage(err, { fallback: "Could not load ended clients." }),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SettingsCard
      title="Ended clients"
      aside="Read-only until you reactivate with the same client"
      testId="screen-TW-30"
    >
      <div className="settings-card-pad">
      {loading ? <p className="muted">Loading…</p> : null}
      {error ? (
        <ErrorState
          kind="server"
          title="Could not load ended clients"
          message={error}
          onRetry={() => void load()}
          screenId="TW-30"
        />
      ) : null}
      {!loading && !error && items.length === 0 ? (
        <p className="muted">No ended clients.</p>
      ) : null}
      {!loading && !error && items.length > 0 ? (
        <ul className="ended-client-list">
          {items.map((item) => {
            // Z10-21: trainer-zone civil date; UTC slice only as a fallback.
            const endedOn = item.endedOn ?? item.endedAt?.slice(0, 10) ?? null;
            return (
              <li key={item.relationshipId!}>
                <div>
                  <strong>{item.traineeDisplayName}</strong>
                  {endedOn ? (
                    <span className="status-chip status-chip-xs">
                      {" "}
                      Ended {formatCivilDate(endedOn)}
                    </span>
                  ) : (
                    <span className="muted"> · Ended</span>
                  )}
                </div>
                <div className="button-row">
                  <Link
                    className="button-secondary"
                    to={`/clients/${item.relationshipId}/overview`}
                  >
                    View history
                  </Link>
                  <button
                    type="button"
                    className="button-primary"
                    onClick={() => setReactivateId(item.relationshipId!)}
                  >
                    Reactivate
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {reactivateId ? (
        <CoachingLifecycleModals
          mode="reactivate"
          relationshipId={reactivateId}
          traineeName={nameById.get(reactivateId) ?? "Client"}
          lastPlanTitle={planById.get(reactivateId) ?? null}
          onClose={() => setReactivateId(null)}
          onChanged={() => {
            setReactivateId(null);
            void load();
          }}
        />
      ) : null}
      </div>
    </SettingsCard>
  );
}
