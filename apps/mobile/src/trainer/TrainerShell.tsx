import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Glyph, type GlyphName } from "../components/Glyph";
import { TabBar } from "../components/TabBar";
import type {
  CoachAsk,
  McpConsentResponse,
  McpToken,
  OnboardingStatus,
  TrainerCheckinInboxItem,
} from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { spacing } from "@fitbud/ui-mobile";
import { useAuth } from "../auth/AuthProvider";
import { AttentionTab } from "./AttentionTab";
import { TrainerMoreScreen } from "./MoreScreen";
import { TrainerNotificationSettingsScreen } from "./TrainerNotificationSettingsScreen";
import { TrainerProfileScreen } from "./TrainerProfileScreen";
import { DeleteAccountScreen } from "../trainee/settings/DeleteAccountScreen";
import { CheckinReviewScreen } from "./CheckinReviewScreen";
import { CheckinsTab } from "./CheckinsTab";
import { onboardingStatusLabel,
  type ClientDirectoryRow,
} from "./clients";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  trainerCacheEpoch,
  writeClientMeta,
} from "./cache";
import { createIdempotencyKey } from "../lib/idempotency";
import { reportError } from "../lib/reportError";
import { TabPane } from "../motion/TabPane";
import { ClientsTab } from "./ClientsTab";
import { ClientStatusScreen } from "./ClientStatusScreen";
import { ExceptionReviewScreen } from "./ExceptionReviewScreen";
import { AskDetailScreen } from "./ask/AskDetailScreen";
import { DietDayReviewScreen } from "./diet/DietDayReviewScreen";
import { SessionDetailScreen } from "./session/SessionDetailScreen";
import type { ClientTab } from "./clientStatus/ClientHeader";
import type { PlanEditorTarget } from "./plan/openPlan";
import { AiConnectionsScreen } from "./ai/AiConnectionsScreen";
import { ConnectAppScreen } from "./ai/ConnectAppScreen";
import { ConnectionScreen } from "./ai/ConnectionScreen";
import { AddClientScreen } from "./invite/AddClientScreen";
import { InvitationScreen } from "./invite/InvitationScreen";
import { PlanEditorScreen } from "./plan/PlanEditorScreen";
import { TemplatesTab, type TemplatesSegment } from "./templates/TemplatesTab";
import { isCaptureModeEnabled,
  registerTrainerCaptureNav,
} from "../dev/captureBridge";
import { stage1Api } from "../lib/stage1Api";
import type { TrainerNotificationRoute } from "../notifications/routing";
import { roleForLinkKind } from "../navigation/resolveRoute";
import { backOverlays, pushOverlay, startOverlays } from "./overlayStack";
import {
  HIDDEN_FROM_READERS,
  PushedScreen,
  PushedUnder,
  usePushLevels,
} from "../components/PushedScreen";
import { useHardwareBack } from "../lib/useHardwareBack";
import { ThemeScope, createThemedStyles } from "../providers/ThemeProvider";

type TrainerTab = "attention" | "clients" | "checkins" | "templates" | "more";

type Overlay =
  | { kind: "exception"; exceptionId: string; displayName?: string }
  | {
      kind: "client";
      relationshipId: string;
      displayName: string;
      onboardingStatusLabelText: string;
      /** The section to open on; Overview when none is named. */
      tab?: ClientTab;
    }
  | {
      // Z14-16: a client's meal-log change opens their diet day, with the meal
      // sheet on the entry (none for a removed entry).
      kind: "clientDiet";
      relationshipId: string;
      displayName: string;
      clientZone: string;
      whatsappE164: string | null;
      date: string | null;
      entryId: string | null;
    }
  | {
      kind: "checkin";
      checkinId: string;
      relationshipId: string;
      // Opened from a push with no screen below it: Back goes to the client page.
      cold?: boolean;
    }
  | {
      kind: "ask";
      askId: string;
      relationshipId: string;
      displayName: string;
      initialAsk?: CoachAsk | null;
    }
  | {
      kind: "session";
      executionId: string;
      relationshipId: string;
      displayName: string;
    }
  // Each opening is its own screen: a template's editor can open a client's.
  | { kind: "planEditor"; id: string; target: PlanEditorTarget }
  | { kind: "addClient" }
  | { kind: "invitation"; invitationId: string; displayName: string }
  | { kind: "notifications" }
  | { kind: "profile" }
  | { kind: "aiConnections" }
  | { kind: "aiConnect"; consent: McpConsentResponse; liveCount: number }
  | { kind: "aiConnection"; token: McpToken; canEdit: boolean }
  | { kind: "deleteAccount" };

/** These save or ask before they close, so the screen decides, not the edge swipe. */
const OWN_BACK: ReadonlySet<Overlay["kind"]> = new Set([
  "planEditor",
  "addClient",
  "aiConnect",
  "aiConnection",
]);

const TABS: Array<{ id: TrainerTab; label: string; icon: GlyphName }> = [
  { id: "attention", label: "Home", icon: "home" },
  { id: "clients", label: "Clients", icon: "people" },
  { id: "checkins", label: "Check-ins", icon: "calendar" },
  { id: "templates", label: "Templates", icon: "book" },
  { id: "more", label: "More", icon: "more" },
];

// Shown on the client page only when no name could be loaded; never a real name.
const CLIENT_NAME_PLACEHOLDER = "Client";

export function TrainerShell() {
  return (
    <ThemeScope scheme="system">
      <TrainerShellBody />
    </ThemeScope>
  );
}

function TrainerShellBody() {
  const styles = useStyles();
  const {
    relationships,
    api,
    signOut,
    pendingNotificationLink,
    clearPendingNotificationLink,
    pendingDeepLink,
    clearPendingDeepLink,
    refreshSession,
  } = useAuth();
  const s1 = stage1Api(api);
  const [tab, setTab] = useState<TrainerTab>("attention");
  // Z14-3: a tab stays mounted once visited, so switching back shows its last
  // data at once instead of a skeleton and a refetch.
  const [visited, setVisited] = useState<ReadonlySet<TrainerTab>>(
    () => new Set<TrainerTab>(["attention"]),
  );
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  // Back stack of detail screens over the current tab (see overlayStack.ts).
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const open = (next: Overlay) => setOverlays((stack) => pushOverlay(stack, next));
  const startAt = (next: Overlay) => setOverlays(startOverlays(next));
  const closeAll = () => setOverlays([]);
  const openEditor = (target: PlanEditorTarget) =>
    open({ kind: "planEditor", id: createIdempotencyKey(), target });
  // Z14-3: bumped when the detail stack empties, so the tab underneath
  // refreshes in the background (the trainer may have written something).
  const [returnNonce, setReturnNonce] = useState(0);
  // Derived in the same render the tabs wake in, so they see both together.
  const [hadOverlays, setHadOverlays] = useState(false);
  if (hadOverlays !== overlays.length > 0) {
    setHadOverlays(overlays.length > 0);
    if (hadOverlays) setReturnNonce((n) => n + 1);
  }
  const goBack = (resolvedRelationshipId?: string) => {
    const result = backOverlays(overlays, resolvedRelationshipId);
    if (result.kind === "client") {
      void openClientById(result.relationshipId, latestPushRef.current, "start");
      return;
    }
    setOverlays(result.stack);
  };
  // Back from the top screen: the iOS edge swipe, the hardware back and each
  // screen's own back all land here. A cold check-in (opened from a push, with
  // nothing below it) goes to its client's page, so the client is looked up
  // the way the review screen itself reads it.
  const editorBack = useRef<(() => void) | null>(null);
  const overlaysRef = useRef(overlays);
  overlaysRef.current = overlays;
  const backFromTop = () => {
    const top = overlays[0];
    if (overlays.length === 1 && top?.kind === "checkin" && top.cold) {
      const at = overlays;
      api.getCheckinReviewContext(top.checkinId).then(
        (context) => {
          if (overlaysRef.current === at) {
            goBack(context.checkin.coachingRelationshipId);
          }
        },
        () => {
          if (overlaysRef.current === at) goBack();
        },
      );
      return;
    }
    goBack();
  };
  // Z14-36: Attention reports a full-screen child (a section's See all page);
  // the tab bar is not rendered while it is open (TM-01a6).
  const [attentionFullScreen, setAttentionFullScreen] = useState(false);
  const [clientsSegment, setClientsSegment] = useState<"clients" | "activity">(
    "clients",
  );

  // Home's "View all" opens Activity on the changes, however Clients was left.
  // Counts the taps, and only until the next refresh remounts the tab.
  const [changesNonce, setChangesNonce] = useState(0);
  const changesUntil = useRef<number | null>(null);
  // What the last AI connection screen did, shown on the list under it.
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [templatesSegment, setTemplatesSegment] = useState<TemplatesSegment>("plans");

  // Bumped per opened push so screens remount and refetch; the payload is
  // routing only and never rendered.
  const [refreshNonce, setRefreshNonce] = useState(0);
  const latestPushRef = useRef(0);

  function openClientFromRow(row: ClientDirectoryRow, onTab?: ClientTab) {
    if (!row.relationshipId) {
      // Invited, not joined yet: the invite is all there is to open.
      if (row.invitationId) {
        startAt({ kind: "invitation", invitationId: row.invitationId, displayName: row.name });
      }
      return;
    }
    startAt({
      kind: "client",
      relationshipId: row.relationshipId,
      displayName: row.name,
      onboardingStatusLabelText: onboardingStatusLabel(row.onboardingStatus),
      ...(onTab ? { tab: onTab } : {}),
    });
  }

  async function openClientById(
    relationshipId: string,
    push?: number,
    mode: "push" | "start" = "push",
    onTab?: ClientTab,
  ) {
    let displayName = CLIENT_NAME_PLACEHOLDER;
    let statusLabelText = "Unknown";
    // Z14-19: the name and status come from the client-meta cache, then from
    // this one client's workspace header, never from a page of the list (a
    // client past the first 50 would open as "Client"). Offline, or on a miss,
    // the page still opens: it paints its own cached snapshot or its offline
    // state.
    const cached = readClientMeta(relationshipId);
    if (cached?.name) {
      displayName = formatPersonName(cached.name);
      if (cached.status) {
        statusLabelText = onboardingStatusLabel(
          cached.status as OnboardingStatus,
        );
      }
    } else {
      const cacheEpoch = trainerCacheEpoch();
      try {
        const workspace = await api.getClientWorkspace(relationshipId);
        displayName = formatPersonName(workspace.header.traineeDisplayName);
        statusLabelText = onboardingStatusLabel(
          workspace.header.onboardingStatus,
        );
        writeClientMeta(
          relationshipId,
          clientMetaFromWorkspaceHeader(workspace.header),
          cacheEpoch,
        );
      } catch (err) {
        reportError("trainer-shell.client-header", err);
        const relationship = relationships.find(
          (item) => item.id === relationshipId,
        );
        if (relationship) {
          statusLabelText = onboardingStatusLabel(relationship.onboardingStatus);
        }
      }
    }
    // A newer push opened something else while the client list loaded.
    if (push !== undefined && push !== latestPushRef.current) return;
    const next: Overlay = {
      kind: "client",
      relationshipId,
      displayName,
      onboardingStatusLabelText: statusLabelText,
      ...(onTab ? { tab: onTab } : {}),
    };
    if (mode === "start") startAt(next);
    else open(next);
  }

  // Z14-16: the push carries ids only, so the day and entry come from the
  // stored notification row (looked up by id) unless the tap came from a row
  // that already had them. Anything that cannot be read opens the client's
  // diet day for today.
  async function openClientDiet(
    route: Extract<TrainerNotificationRoute, { kind: "clientDiet" }>,
    push: number,
  ) {
    let date = route.date;
    let entryId = route.entryId;
    if (!date && route.notificationId) {
      try {
        const inbox = await api.listNotifications();
        const row = inbox.items.find((item) => item.id === route.notificationId);
        if (row?.logEdit) {
          date = row.logEdit.mealDate;
          entryId = row.logEdit.action === "edited" ? row.logEdit.entryId : null;
        }
      } catch (err) {
        reportError("trainer-shell.log-edit-row", err);
      }
    }
    let displayName = "Client";
    let clientZone = "Asia/Kolkata";
    let whatsappE164: string | null = null;
    try {
      const workspace = await api.getClientWorkspace(route.relationshipId);
      displayName = formatPersonName(workspace.header.traineeDisplayName);
      clientZone = workspace.header.traineeTimezone ?? clientZone;
      whatsappE164 = workspace.header.clientWhatsappE164 ?? null;
    } catch (err) {
      reportError("trainer-shell.client-diet-header", err);
      const cached = readClientMeta(route.relationshipId);
      if (cached?.name) displayName = formatPersonName(cached.name);
    }
    // A newer push opened something else while this one loaded.
    if (push !== latestPushRef.current) return;
    startAt({
      kind: "clientDiet",
      relationshipId: route.relationshipId,
      displayName,
      clientZone,
      whatsappE164,
      date,
      entryId,
    });
  }

  function openCheckin(item: TrainerCheckinInboxItem) {
    startAt({
      kind: "checkin",
      checkinId: item.checkin.id,
      relationshipId: item.coachingRelationshipId,
    });
  }

  useEffect(() => {
    if (!pendingNotificationLink) return;
    const route = pendingNotificationLink.trainerRoute;
    if (!route) return; // Not a trainer push; the trainee shell owns those.
    clearPendingNotificationLink(); // Navigate once per link.
    const push = ++latestPushRef.current;
    void refreshSession();
    setRefreshNonce((n) => n + 1);
    setClientsSegment("clients");
    switch (route.kind) {
      case "checkin":
        // The review screen reads the relationship from the fetched check-in.
        startAt({
          kind: "checkin",
          checkinId: route.checkinId,
          relationshipId: "",
          cold: true,
        });
        return;
      case "client":
        void openClientById(route.relationshipId, push, "start");
        return;
      case "clientDiet":
        void openClientDiet(route, push);
        return;
      case "attention":
        closeAll();
        setTab("attention");
        return;
    }
  }, [pendingNotificationLink]);

  // Z11-14: a coach link (exception, ask, client), opened here directly or
  // after frame 61's Switch. A trainee link is left for the trainee shell, as
  // before. The link carries an id only; each screen fetches its own data.
  useEffect(() => {
    if (!pendingDeepLink) return;
    if (roleForLinkKind(pendingDeepLink.kind) !== "trainer") return;
    const link = pendingDeepLink;
    clearPendingDeepLink(); // Navigate once per link.
    const push = ++latestPushRef.current;
    setRefreshNonce((n) => n + 1);
    setClientsSegment("clients");
    switch (link.kind) {
      case "exception":
        // Back from a warm exception link shows Attention ("Back to Attention").
        setTab("attention");
        startAt({ kind: "exception", exceptionId: link.id });
        return;
      case "client":
        void openClientById(link.id, push, "start");
        return;
      default:
        // Asks are answered under the Attention tab's Asked filter.
        closeAll();
        setTab("attention");
        return;
    }
  }, [pendingDeepLink]);

  useEffect(() => {
    if (!isCaptureModeEnabled()) return;
    registerTrainerCaptureNav({
      setTab,
      signOut,
      clearOverlay() {
        closeAll();
        setClientsSegment("clients");
      },
      openActivity() {
        setTab("clients");
        setClientsSegment("activity");
      },
      async openFirstClient() {
        const page = await api.listRelationships({ limit: 20 });
        const ready = page.items.find(
          (item) =>
            item.onboardingStatus === "coaching_ready" ||
            item.onboardingStatus === "active",
        );
        if (ready) {
          openClientById(ready.id, undefined, "start");
        }
      },
      async openFirstException() {
        const groups = await s1.getAttentionGroups();
        const first = groups.groups[0]?.items?.[0];
        if (first?.id) {
          startAt({ kind: "exception", exceptionId: first.id });
        }
      },
      async openFirstCheckin() {
        const inbox = await api.listTrainerCheckinInbox();
        const item = inbox.items.find(
          (row) => row.checkin.status === "submitted",
        );
        if (item) openCheckin(item);
      },
    });
    return () => registerTrainerCaptureNav(null);
  }, [api, s1, signOut]);

  // Z14-18: every open detail screen is its own layer over the tabs, which
  // stay mounted and visible underneath (as does each screen lower in the
  // stack), so Back and the iOS edge swipe show the same data, unchanged.
  // Short name of the screen below an overlay, for the iOS back label (BK-01).
  function parentLabel(index: number): string {
    const below = overlays[index - 1];
    if (!below) return TABS.find((item) => item.id === tab)?.label ?? "Back";
    switch (below.kind) {
      case "client":
      case "clientDiet":
        return below.displayName.split(" ")[0] || "Back";
      case "exception":
        return "Review";
      case "checkin":
        return "Check-in";
      case "ask":
        return "Ask";
      case "session":
        return "Session";
      case "planEditor":
        return below.target.owner === "template" ? "Template" : "Plan";
      case "addClient":
        return "Add client";
      case "invitation":
        return below.displayName.split(" ")[0] || "Back";
      case "notifications":
        return "Notifications";
      case "aiConnections":
        return "AI connections";
      default:
        return "Back";
    }
  }

  function renderOverlay(overlay: Overlay, index: number): ReactNode {
    let overlayNode: ReactNode = null;
  if (overlay?.kind === "exception") {
    overlayNode = (
      <ExceptionReviewScreen
        key={refreshNonce}
        exceptionId={overlay.exceptionId}
        {...(overlay.displayName ? { displayName: overlay.displayName } : {})}
        onBack={() => goBack()}
        onOpenClient={(relationshipId) => openClientById(relationshipId)}
      />
    );
  } else if (overlay?.kind === "client") {
    overlayNode = (
      <ClientStatusScreen
        key={refreshNonce}
        relationshipId={overlay.relationshipId}
        displayName={overlay.displayName}
        onboardingStatusLabelText={overlay.onboardingStatusLabelText}
        initialTab={overlay.tab}
        backLabel={parentLabel(index)}
        active={index === overlays.length - 1}
        onBack={() => goBack()}
        onOpenException={(exceptionId, name) => {
          // MFX-9a: forward only a real name; the "Client" placeholder is
          // unknown, so the review screen shows a skeleton, never a "C".
          const known = name || overlay.displayName;
          open({
            kind: "exception",
            exceptionId,
            ...(known && known !== CLIENT_NAME_PLACEHOLDER
              ? { displayName: known }
              : {}),
          });
        }}
        onOpenCheckin={(checkinId) =>
          open({
            kind: "checkin",
            checkinId,
            relationshipId: overlay.relationshipId,
          })
        }
        onOpenSession={(executionId, displayName) =>
          open({
            kind: "session",
            executionId,
            relationshipId: overlay.relationshipId,
            displayName,
          })
        }
        onOpenAsk={(askId, displayName) =>
          open({
            kind: "ask",
            askId,
            relationshipId: overlay.relationshipId,
            displayName,
          })
        }
        onEditPlan={openEditor}
      />
    );
  } else if (overlay?.kind === "clientDiet") {
    overlayNode = (
      <DietDayReviewScreen
        key={`${refreshNonce}:${overlay.date}:${overlay.entryId}`}
        relationshipId={overlay.relationshipId}
        displayName={overlay.displayName}
        clientZone={overlay.clientZone}
        whatsappE164={overlay.whatsappE164}
        initialDate={overlay.date ?? undefined}
        initialEntryId={overlay.entryId}
        onBack={() => goBack()}
      />
    );
  } else if (overlay?.kind === "checkin") {
    overlayNode = (
      <CheckinReviewScreen
        key={refreshNonce}
        checkinId={overlay.checkinId}
        relationshipId={overlay.relationshipId}
        onBack={goBack}
        onOpenClient={(relationshipId) => openClientById(relationshipId)}
      />
    );
  } else if (overlay?.kind === "ask") {
    overlayNode = (
      <AskDetailScreen
        key={refreshNonce}
        askId={overlay.askId}
        initialAsk={overlay.initialAsk}
        relationshipId={overlay.relationshipId}
        displayName={overlay.displayName}
        onBack={() => goBack()}
        onAnswered={() => goBack()}
        onOpenClient={(relationshipId) => openClientById(relationshipId)}
      />
    );
  } else if (overlay?.kind === "session") {
    overlayNode = (
      <SessionDetailScreen
        key={refreshNonce}
        executionId={overlay.executionId}
        relationshipId={overlay.relationshipId}
        displayName={overlay.displayName}
        onBack={() => goBack()}
        onOpenClient={(relationshipId) => openClientById(relationshipId)}
      />
    );
  } else if (overlay?.kind === "planEditor") {
    overlayNode = (
      <PlanEditorScreen
        target={overlay.target}
        backLabel={parentLabel(index)}
        active={index === overlays.length - 1}
        onBack={() => goBack()}
        onOpenEditor={openEditor}
        backRef={editorBack}
      />
    );
  } else if (overlay?.kind === "addClient") {
    overlayNode = (
      <AddClientScreen
        backLabel={parentLabel(index)}
        active={index === overlays.length - 1}
        backRef={editorBack}
        onBack={() => goBack()}
        onOpenInvitation={(invitationId, displayName) =>
          open({ kind: "invitation", invitationId, displayName })
        }
        onOpenClient={(relationshipId) => openClientById(relationshipId)}
      />
    );
  } else if (overlay?.kind === "invitation") {
    overlayNode = (
      <InvitationScreen
        invitationId={overlay.invitationId}
        displayName={overlay.displayName}
        backLabel={parentLabel(index)}
        onBack={() => goBack()}
        onOpenClient={(relationshipId) => openClientById(relationshipId)}
      />
    );
  } else if (overlay?.kind === "notifications") {
    overlayNode = (
      <TrainerNotificationSettingsScreen onBack={() => goBack()} />
    );
  } else if (overlay?.kind === "profile") {
    overlayNode = <TrainerProfileScreen onBack={() => goBack()} />;
  } else if (overlay?.kind === "aiConnections") {
    overlayNode = (
      <AiConnectionsScreen
        backLabel={parentLabel(index)}
        active={index === overlays.length - 1}
        message={aiMessage}
        onMessage={setAiMessage}
        onBack={() => goBack()}
        onConnect={(consent, liveCount) => open({ kind: "aiConnect", consent, liveCount })}
        onOpenConnection={(token, canEdit) => open({ kind: "aiConnection", token, canEdit })}
      />
    );
  } else if (overlay?.kind === "aiConnect" || overlay?.kind === "aiConnection") {
    const shared = {
      backLabel: parentLabel(index),
      backRef: editorBack,
      onBack: () => goBack(),
      onDone: (message: string) => {
        setAiMessage(message);
        goBack();
      },
    };
    overlayNode =
      overlay.kind === "aiConnect" ? (
        <ConnectAppScreen
          mcpUrl={overlay.consent.mcpUrl}
          liveCount={overlay.liveCount}
          {...shared}
        />
      ) : (
        <ConnectionScreen token={overlay.token} canEdit={overlay.canEdit} {...shared} />
      );
  } else if (overlay?.kind === "deleteAccount") {
    overlayNode = (
      <DeleteAccountScreen
        onBack={() => goBack()}
        onGoToClients={() => {
          closeAll();
          setClientsSegment("clients");
          setTab("clients");
        }}
      />
    );
  }
    return overlayNode;
  }

  const atTabs = overlays.length === 0;
  const level = usePushLevels();
  const opened = useRef(false);
  useEffect(() => {
    opened.current = true;
  }, []);
  const pane = (id: TrainerTab) => ({
    shown: tab === id,
    appear: opened.current,
    style: tab === id ? styles.content : styles.hidden,
  });
  // Z14-18: Android back and the back gesture. One handler for the shell; it
  // goes through the same `backFromTop` as the iOS edge swipe. Sheets are
  // Modals that close themselves first (onRequestClose); a client page's
  // sub-screens register their own handlers, which run before this one.
  useHardwareBack(() => {
    if (overlays.length > 0) {
      backFromTop();
      return true;
    }
    if (tab !== "attention") {
      setTab("attention");
      return true;
    }
    return false; // Attention tab, nothing open: leave the app.
  });
  return (
    <View style={styles.root}>
      <PushedUnder
        by={level(0)}
        style={styles.root}
        {...(atTabs ? {} : HIDDEN_FROM_READERS)}
      >
        <View style={styles.content}>
          {visited.has("attention") ? (
            <TabPane {...pane("attention")}>
              <AttentionTab
                key={refreshNonce}
                active={atTabs && tab === "attention"}
                returnNonce={returnNonce}
                onReviewException={(exceptionId) =>
                  startAt({ kind: "exception", exceptionId })
                }
                onReviewCheckin={openCheckin}
                onOpenClients={() => setTab("clients")}
                onOpenChange={(relationshipId) => {
                  void openClientById(relationshipId, undefined, "start", "activity");
                }}
                onOpenChanges={() => {
                  changesUntil.current = refreshNonce;
                  setChangesNonce((n) => n + 1);
                  setClientsSegment("activity");
                  setTab("clients");
                }}
                onFullScreenChange={setAttentionFullScreen}
                onOpenClient={(relationshipId) => {
                  void openClientById(relationshipId, undefined, "start");
                }}
                onOpenAsk={(ask, displayName) =>
                  startAt({
                    kind: "ask",
                    askId: ask.id,
                    relationshipId: ask.relationshipId,
                    displayName,
                    initialAsk: ask,
                  })
                }
              />
            </TabPane>
          ) : null}

          {visited.has("clients") ? (
            <TabPane {...pane("clients")}>
              <ClientsTab
                key={`${refreshNonce}:${clientsSegment}:${changesNonce}`}
                active={atTabs && tab === "clients"}
                returnNonce={returnNonce}
                onOpenClient={openClientFromRow}
                onAddClient={() => startAt({ kind: "addClient" })}
                onOpenClientProfile={(relationshipId) =>
                  openClientById(relationshipId)
                }
                initialSegment={clientsSegment}
                initialActivityFilter={changesUntil.current === refreshNonce ? "changes" : "all"}
                onOpenAsk={(askId, relationshipId, displayName) =>
                  startAt({
                    kind: "ask",
                    askId,
                    relationshipId,
                    displayName,
                  })
                }
                onOpenSession={(executionId, relationshipId, displayName) =>
                  startAt({
                    kind: "session",
                    executionId,
                    relationshipId,
                    displayName,
                  })
                }
                onEditPlan={openEditor}
              />
            </TabPane>
          ) : null}

          {visited.has("checkins") ? (
            <TabPane {...pane("checkins")}>
              <CheckinsTab
                key={refreshNonce}
                active={atTabs && tab === "checkins"}
                returnNonce={returnNonce}
                onReviewCheckin={openCheckin}
                onOpenClient={(relationshipId) => openClientById(relationshipId)}
              />
            </TabPane>
          ) : null}

          {visited.has("templates") ? (
            <TabPane {...pane("templates")}>
              <TemplatesTab
                active={atTabs && tab === "templates"}
                returnNonce={returnNonce}
                segment={templatesSegment}
                onSegment={setTemplatesSegment}
                onOpenEditor={openEditor}
              />
            </TabPane>
          ) : null}

          {visited.has("more") ? (
            <TabPane {...pane("more")}>
              <TrainerMoreScreen
                active={atTabs && tab === "more"}
                onOpenNotifications={() => startAt({ kind: "notifications" })}
                onOpenProfile={() => startAt({ kind: "profile" })}
                onOpenAiConnections={() => {
                  setAiMessage(null);
                  startAt({ kind: "aiConnections" });
                }}
                onDeleteAccount={() => startAt({ kind: "deleteAccount" })}
                onOpenLibrary={(segment) => {
                  setTemplatesSegment(segment);
                  setTab("templates");
                }}
              />
            </TabPane>
          ) : null}
        </View>

        {attentionFullScreen && tab === "attention" ? null : (
        <TabBar
          items={TABS.map(({ id, label, icon }) => ({
            key: id,
            label,
            icon: (color) => <Glyph name={icon} color={color} />,
            testID: `tab-${id}`,
          }))}
          activeKey={tab}
          onSelect={setTab}
        />
        )}
      </PushedUnder>
      {overlays.map((item, index) => {
        const isTop = index === overlays.length - 1;
        return (
          <PushedUnder
            by={level(index + 1)}
            key={`${index}:${overlayKey(item)}`}
            style={[StyleSheet.absoluteFill, { pointerEvents: isTop ? "auto" : "none" }]}
            {...(isTop ? {} : HIDDEN_FROM_READERS)}
          >
            {OWN_BACK.has(item.kind) ? (
              <PushedScreen
                level={level(index)}
                swipe={false}
                onBack={() => editorBack.current?.()}
              >
                {renderOverlay(item, index)}
              </PushedScreen>
            ) : (
              <PushedScreen level={level(index)} onBack={backFromTop}>
                {renderOverlay(item, index)}
              </PushedScreen>
            )}
          </PushedUnder>
        );
      })}
    </View>
  );
}

function overlayKey(item: Overlay): string {
  switch (item.kind) {
    case "exception":
      return `exception:${item.exceptionId}`;
    case "client":
      return `client:${item.relationshipId}`;
    case "checkin":
      return `checkin:${item.checkinId}`;
    case "ask":
      return `ask:${item.askId}`;
    case "session":
      return `session:${item.executionId}`;
    case "planEditor":
      return `planEditor:${item.id}`;
    case "invitation":
      return `invitation:${item.invitationId}`;
    default:
      return item.kind;
  }
}

const useStyles = createThemedStyles((t) => ({
  root: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  content: {
    flex: 1,
  },
  hidden: {
    display: "none",
  },
  banner: {
    backgroundColor: t.colors.brandTint,
    borderRadius: 12,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  bannerTitle: {
    color: t.colors.ink,
    fontSize: 14,
    fontWeight: "600",
  },
  bannerBody: {
    color: t.colors.ink3,
    fontSize: 13,
    lineHeight: 18,
  },
}));
