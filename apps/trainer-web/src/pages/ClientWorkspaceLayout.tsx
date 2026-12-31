import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useParams } from "react-router-dom";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { ClientWorkspace } from "@fitbud/contracts";
import {
  ErrorState,
  ForbiddenState,
  NotFoundState,
  errorKindFromFailure,
  type ErrorKind,
  LoadingCards,
} from "../components/StatePanels";
import { useOnlineStatus } from "../components/OfflineBanner";
import { Toast } from "../components/ui/Toast";
import { WorkspaceHeader } from "../components/workspace/WorkspaceHeader";
import {
  WorkspaceModals,
  type WorkspaceModal,
} from "../components/workspace/WorkspaceModals";
import { apiClient } from "../lib/api";
import { setShellClientTitle } from "../lib/shell-title";
import { useRealtimeHints } from "../realtime/useRealtimeHints";
import type { WorkspaceOutletContext } from "./workspaceContext";

const TOAST_MS = 4000;

export function ClientWorkspaceLayout() {
  const { relationshipId = "" } = useParams();
  const [refreshEpoch, setRefreshEpoch] = useState(0);
  const [workspace, setWorkspace] = useState<ClientWorkspace | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceErrorRequestId, setWorkspaceErrorRequestId] = useState<
    string | null
  >(null);
  const [workspaceErrorKind, setWorkspaceErrorKind] =
    useState<ErrorKind>("server");
  const [notFound, setNotFound] = useState(false);
  const online = useOnlineStatus();
  const [forbidden, setForbidden] = useState(false);
  const [submittedCheckins, setSubmittedCheckins] = useState(0);
  const [modal, setModal] = useState<WorkspaceModal>(null);
  const loadedRelationshipId = useRef<string | null>(null);
  // TW-34 save confirmation (locked: deep-navy bottom pill, 4 s). It lives in
  // the layout, outside the drawer and the loading/loaded branches, so the
  // reload that follows a save cannot unmount it. An object, so two saves with
  // the same copy each restart the timer.
  const [toast, setToast] = useState<{ message: string } | null>(null);

  const reloadWorkspace = useCallback(() => {
    setRefreshEpoch((value) => value + 1);
  }, []);

  useRealtimeHints(apiClient, relationshipId || null, reloadWorkspace);

  const onNoteSaved = useCallback(
    (message: string) => {
      setModal(null);
      setToast({ message });
      reloadWorkspace();
    },
    [reloadWorkspace],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    setToast(null);
  }, [relationshipId]);

  useEffect(() => {
    const name = workspace?.header.traineeDisplayName ?? null;
    setShellClientTitle(name);
    return () => setShellClientTitle(null);
  }, [workspace?.header.traineeDisplayName]);

  useEffect(() => {
    if (!relationshipId) return;
    let cancelled = false;
    // A refresh (refreshEpoch) keeps the current workspace on screen so open
    // drawers are not unmounted by the loading state. Only a different client
    // clears it.
    if (loadedRelationshipId.current !== relationshipId) {
      setWorkspace(null);
      loadedRelationshipId.current = relationshipId;
    }
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    setWorkspaceErrorRequestId(null);
    setNotFound(false);
    setForbidden(false);

    void (async () => {
      try {
        const nextWorkspace = await apiClient.getClientWorkspace(relationshipId);
        if (cancelled) return;
        setWorkspace(nextWorkspace);
        const inbox = await apiClient.listTrainerCheckinInbox();
        if (!cancelled) {
          setSubmittedCheckins(
            inbox.items.filter(
              (item) =>
                item.coachingRelationshipId === relationshipId &&
                item.checkin.status === "submitted",
            ).length,
          );
        }
      } catch (err) {
        if (cancelled) return;
        setWorkspace(null);
        if (err instanceof ApiClientError && err.status === 403) {
          setForbidden(true);
          setWorkspaceError(null);
        } else if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
          setWorkspaceError(null);
        } else {
          const apiError = err instanceof ApiClientError ? err : null;
          setWorkspaceError(apiError?.message ?? "Could not load this client.");
          setWorkspaceErrorKind(
            errorKindFromFailure({
              status: apiError?.status,
              code: apiError?.code,
              message: err instanceof Error ? userFacingMessage(err) : undefined,
            }),
          );
          const rid = apiError?.requestId;
          setWorkspaceErrorRequestId(rid && rid !== "unknown" ? rid : null);
        }
      } finally {
        if (!cancelled) setWorkspaceLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshEpoch]);

  function renderContent() {
    if (forbidden) {
      return (
        <section
          className="page state-card-mount"
          data-testid="screen-TW-33-forbidden"
        >
          <ForbiddenState screenId="TW-09" />
        </section>
      );
    }

    if (notFound) {
      return (
        <section className="page state-card-mount" data-testid="screen-TW-33">
          <NotFoundState />
        </section>
      );
    }

    if (workspaceLoading && !workspace) {
      return (
        <section className="page workspace-shell">
          <div className="wsh-loading" role="status" aria-busy="true">
            <span className="sr-only">Loading client workspace…</span>
            <span className="ui-skel is-avatar" />
            <span className="ui-skel is-name" />
            <span className="ui-skel is-meta" />
            <span className="is-tabs">
              {[62, 32, 52, 60, 66, 50, 58].map((width, i) => (
                <span key={i} className="ui-skel" style={{ width }} />
              ))}
            </span>
          </div>
          <LoadingCards rail />
        </section>
      );
    }

    if (!workspace) {
      return (
        <section
          className="page state-card-mount"
          data-testid="screen-TW-33"
        >
          <ErrorState
            kind={workspaceErrorKind}
            title="Couldn't load this page"
            message={
              workspaceErrorKind === "server" || workspaceErrorKind === "network"
                ? undefined
                : (workspaceError ?? undefined)
            }
            requestId={workspaceErrorRequestId}
            onRetry={reloadWorkspace}
            screenId="TW-09"
          />
        </section>
      );
    }

    const ended = workspace.header.onboardingStatus === "ended";
    const outletContext: WorkspaceOutletContext = {
      workspace,
      workspaceLoading,
      workspaceError,
      notFound,
      refreshEpoch,
      reloadWorkspace,
      openWorkspaceModal: setModal,
      relationshipId,
      online,
      ended,
    };

    return (
      <section className="page workspace-shell">
        <WorkspaceHeader
          workspace={workspace}
          relationshipId={relationshipId}
          submittedCheckinCount={submittedCheckins}
          onOpenModal={setModal}
          onWorkspaceChanged={reloadWorkspace}
          online={online}
        />
        <Outlet context={outletContext} />
        <WorkspaceModals
          relationshipId={relationshipId}
          traineeName={workspace.header.traineeDisplayName}
          traineeGender={workspace.header.traineeProfile.gender}
          lastPlanTitle={workspace.header.effectivePlan?.title ?? null}
          ended={ended}
          modal={modal}
          onClose={() => setModal(null)}
          onChanged={reloadWorkspace}
          onNoteSaved={onNoteSaved}
        />
      </section>
    );
  }

  return (
    <>
      {renderContent()}
      {toast ? <Toast message={toast.message} /> : null}
    </>
  );
}
