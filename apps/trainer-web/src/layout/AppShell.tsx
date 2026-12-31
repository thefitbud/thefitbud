import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  Bell,
  Dumbbell,
  HelpCircle,
  LayoutGrid,
  LogOut,
  Menu,
  Search,
  Settings,
  Smartphone,
  User,
  X,
} from "lucide-react";
import {
  formatLocalDate,
  formatPersonName,
  labelFor,
} from "@fitbud/core";
import { bellRowCopy, logEditBellItems } from "./bellItems";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import { useAuth } from "../auth/AuthProvider";
import { clientToneClass } from "../lib/avatar";
import { useConfig } from "../lib/config";
import { sortAsks } from "../lib/coachAskOrder";
import { onNavBadgesRefresh } from "../lib/navBadges";
import { apiClient } from "../lib/api";
import { stage1Api } from "../lib/stage1-api";
import { GetAppDialog } from "../components/app-store/GetAppDialog";
import { NotificationPopover, type BellItem } from "../components/NotificationPopover";
import "../components/NotificationPopover.css";
import { Modal } from "../components/ui/Modal";
import { useMenu } from "../components/ui/useMenu";
import { asksBeforeLeaving } from "../components/form-builder/useLeaveGuard";
import { SAVE_BAR_HOST_ID } from "../components/save-bar/SaveBar";
import { FlashToast } from "../components/flash";
import { usePageScroll } from "./pageScroll";
import { BottomNav, Sidebar } from "./Sidebar";
import { Tour } from "../tour/Tour";
import {
  getShellClientTitle,
  subscribeShellClientTitle,
} from "../lib/shell-title";

/** G, then the key. */
const GO_TO: Record<string, string> = {
  h: "/",
  c: "/clients",
  k: "/checkins",
  t: "/templates",
  l: "/templates/libraries/exercises",
  s: "/settings",
};

/** What the "?" sheet lists: where it goes, the keys, and the word between them. */
const SHORTCUTS: Array<[string, [string, string], "then" | "or"]> = [
  ["Home", ["G", "H"], "then"],
  ["Clients", ["G", "C"], "then"],
  ["Check-ins", ["G", "K"], "then"],
  ["Templates", ["G", "T"], "then"],
  ["Library", ["G", "L"], "then"],
  ["Settings", ["G", "S"], "then"],
  ["Search", ["/", "⌘ K"], "or"],
];

type PaletteClientHit = {
  kind: "client";
  id: string;
  name: string;
  meta: string;
  href: string;
};

type PaletteTemplateHit = {
  kind: "template";
  id: string;
  name: string;
  meta: string;
  href: string;
  icon: "exercise" | "plan" | "users";
};

type PalettePageHit = {
  kind: "page";
  id: string;
  name: string;
  meta: string;
  href: string;
};

type PaletteHit = PaletteClientHit | PaletteTemplateHit | PalettePageHit;

const PALETTE_PAGES: Array<Omit<PalettePageHit, "kind">> = [
  { id: "page-home", name: "Home", meta: "Dashboard", href: "/" },
  { id: "page-clients", name: "Clients", meta: "Roster", href: "/clients" },
  {
    id: "page-clients-ended",
    name: "Clients · Ended",
    meta: "Roster",
    href: "/clients?segment=ended",
  },
  {
    id: "page-checkins",
    name: "Check-ins",
    meta: "Inbox",
    href: "/checkins",
  },
  {
    id: "page-templates",
    name: "Templates",
    meta: "Hub",
    href: "/templates",
  },
  {
    id: "page-exercises",
    name: "Exercises",
    meta: "Libraries",
    href: "/templates/libraries/exercises",
  },
  {
    id: "page-foods",
    name: "Foods",
    meta: "Libraries",
    href: "/templates/libraries/foods",
  },
  {
    id: "page-add-client",
    name: "Add client",
    meta: "Clients",
    href: "/clients/add",
  },
  {
    id: "page-library",
    name: "Library",
    meta: "Exercises and foods",
    href: "/templates/libraries/exercises",
  },
  {
    id: "page-settings",
    name: "Settings",
    meta: "Account",
    href: "/settings",
  },
  {
    id: "page-help",
    name: "Help",
    meta: "Support",
    href: "/settings/help",
  },
];

/** Word-prefix match so "ro" hits Rohan / Roller / Roster, not Crossover. */
function matchesQuery(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  const h = haystack.toLowerCase();
  if (h.startsWith(q)) return true;
  return h.split(/[^a-z0-9]+/).some((word) => word.startsWith(q));
}

function clientPaletteMeta(row: ClientDirectoryItem): string {
  const parts: string[] = [];
  if (row.adherenceState === "needs_attention") {
    parts.push(labelFor("adherence_state", row.adherenceState));
  } else {
    parts.push(labelFor("onboarding_status", row.status));
  }
  if (row.goalShort?.trim()) parts.push(row.goalShort.trim());
  if (row.effectivePlan?.title?.trim()) {
    parts.push(row.effectivePlan.title.trim());
  }
  return parts.join(" · ");
}

/** The names the Templates tabs use. */
const TYPE_NAME = { workout: "Workout", nutrition: "Nutrition", combined: "Workout and nutrition" };

function ownershipLabel(ownership: "global" | "trainer"): string {
  return ownership === "global" ? "FitBud" : "Yours";
}

const PAGE_TITLES: Array<{ match: (path: string) => boolean; title: string }> = [
  { match: (p) => p === "/" || p.startsWith("/home/"), title: "Home" },
  { match: (p) => p.startsWith("/clients/add"), title: "Add client" },
  { match: (p) => p.startsWith("/clients/"), title: "Clients" },
  { match: (p) => p.startsWith("/clients"), title: "Clients" },
  { match: (p) => p.startsWith("/checkins"), title: "Check-ins" },
  { match: (p) => p.startsWith("/templates/libraries") || p.startsWith("/library/"), title: "Library" },
  { match: (p) => p.startsWith("/templates"), title: "Templates" },
  { match: (p) => p.startsWith("/settings"), title: "Settings" },
  { match: (p) => p.startsWith("/invitations"), title: "Invitation" },
];

function pageTitleFor(pathname: string): string {
  return PAGE_TITLES.find((row) => row.match(pathname))?.title ?? "FitBud";
}

function initials(name: string): string {
  const parts = name.split(" ").filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "T"
  );
}

function supportMailto(screenId: string, supportEmail: string): string {
  const subject = encodeURIComponent(
    `FitBud support · Trainer web · ${screenId}`,
  );
  const body = encodeURIComponent(
    `\n\n---\nApp: Trainer web\nScreen: ${screenId}\nLocal time: ${new Date().toISOString()}`,
  );
  return `mailto:${supportEmail}?subject=${subject}&body=${body}`;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { email, me, signOut } = useAuth();
  const { config } = useConfig();
  const supportEmail = config?.supportEmail ?? "tech@thefitbud.com";
  const navigate = useNavigate();
  const location = useLocation();
  usePageScroll();
  const clientTitle = useSyncExternalStore(
    subscribeShellClientTitle,
    getShellClientTitle,
    getShellClientTitle,
  );
  const pageTitle = pageTitleFor(location.pathname);

  // Browser tab: the client's name first, so several open clients can be told apart.
  // An exercise's own page names its tab itself (Z14-52).
  const onExercisePage = /^\/library\/exercises\/[^/]+$/.test(location.pathname);
  useEffect(() => {
    if (onExercisePage) return;
    document.title =
      clientTitle && location.pathname.startsWith("/clients/")
        ? `${clientTitle} · FitBud`
        : pageTitle === "FitBud"
          ? pageTitle
          : `${pageTitle} · FitBud`;
  }, [clientTitle, location.pathname, onExercisePage, pageTitle]);

  const [attentionCount, setAttentionCount] = useState<number | null>(null);
  const [checkinBadge, setCheckinBadge] = useState<number | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteClients, setPaletteClients] = useState<PaletteClientHit[]>([]);
  const [paletteTemplates, setPaletteTemplates] = useState<PaletteTemplateHit[]>(
    [],
  );
  const [palettePages, setPalettePages] = useState<PalettePageHit[]>([]);
  const [paletteLoading, setPaletteLoading] = useState(false);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [bellItems, setBellItems] = useState<BellItem[]>([]);
  const bellBtnRef = useRef<HTMLButtonElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [getApp, setGetApp] = useState(false);
  const acctRef = useRef<HTMLDivElement>(null);
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const goChordRef = useRef(false);
  const paletteListId = useId();

  const displayName =
    formatPersonName(me?.trainerProfile?.displayName) ||
    formatPersonName(email?.split("@")[0]?.replace(/[._-]+/g, " ")) ||
    "Trainer";

  const loadBadges = useCallback(async () => {
    try {
      const [attention, inbox] = await Promise.all([
        stage1Api.getAttentionGroups(),
        apiClient.listTrainerCheckinInbox(),
      ]);
      const openGroups = attention.groups.filter((g) =>
        g.items.some(
          (i) => i.status === "detected" || i.status === "active",
        ),
      );
      setAttentionCount(openGroups.length);
      const submitted = inbox.items.filter(
        (row) => row.checkin.status === "submitted",
      ).length;
      setCheckinBadge(submitted);
    } catch {
      setAttentionCount(null);
      setCheckinBadge(null);
    }
  }, []);

  useEffect(() => {
    void loadBadges();
  }, [loadBadges, location.pathname]);

  useEffect(() => onNavBadgesRefresh(() => void loadBadges()), [loadBadges]);

  useEffect(() => {
    setNavOpen(false);
    setAcctOpen(false);
    setBellOpen(false);
  }, [location.pathname]);

  useMenu(acctOpen, () => setAcctOpen(false), acctRef);

  // The page scrolls under a bar that does not: its right edge gives up the width of
  // the scrollbar, so the top bar and the page still end on one line.
  const shellRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    function measure() {
      const main = document.getElementById("main");
      if (!main) return;
      shellRef.current?.style.setProperty("--sb", `${main.offsetWidth - main.clientWidth}px`);
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (!navOpen) return;
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape") setNavOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  useEffect(() => {
    if (!paletteOpen) return;
    const q = paletteQuery.trim();
    if (q.length < 1) {
      setPaletteClients([]);
      setPaletteTemplates([]);
      setPalettePages([]);
      setPaletteIndex(0);
      setPaletteLoading(false);
      return;
    }
    let cancelled = false;
    setPaletteLoading(true);
    setPaletteIndex(0);

    const pages = PALETTE_PAGES.filter(
      (page) =>
        matchesQuery(page.name, q) || matchesQuery(page.meta, q),
    ).map((page) => ({ ...page, kind: "page" as const }));
    setPalettePages(pages);
    // Answers from the handbook come after the pages; the book is only fetched for a search.
    if (q.length > 2) {
      void import("../help/topics").then(({ helpHref, searchHelp }) => {
        if (cancelled) return;
        const answers = searchHelp(q, 3).map(({ topic, answer }) => ({
          kind: "page" as const,
          id: `help-${topic.id}-${answer?.id ?? ""}`,
          name: answer?.q ?? topic.title,
          meta: "Help",
          href: helpHref(topic, answer),
        }));
        setPalettePages([...pages, ...answers]);
      });
    }

    void Promise.all([
      apiClient.listClients({ q, limit: 12 }).catch(() => ({ items: [] })),
      apiClient
        .listPlanTemplates({ q, limit: 12, scope: "all" })
        .catch(() => ({ items: [] })),
      apiClient
        .listExerciseLibrary({ q, limit: 24 })
        .catch(() => ({ items: [] })),
    ])
      .then(([clients, plans, exercises]) => {
        if (cancelled) return;
        const clientHits: PaletteClientHit[] = clients.items
          // The server matched the name, email, goal or plan. Someone invited but not
          // joined has no coaching yet, only an invite, and is found too.
          .filter((row) => Boolean(row.relationshipId ?? row.invitationId))
          .slice(0, 6)
          .map((row) => ({
            kind: "client",
            id: (row.relationshipId ?? row.invitationId)!,
            name: formatPersonName(row.traineeDisplayName),
            meta: clientPaletteMeta(row),
            href: row.relationshipId
              ? `/clients/${row.relationshipId}`
              : `/invitations/${row.invitationId}`,
          }));
        const planHits: PaletteTemplateHit[] = plans.items
          .filter((row) => matchesQuery(row.title, q))
          .slice(0, 4)
          .map((row) => {
            const hub =
              row.templateType === "nutrition"
                ? "diets"
                : row.templateType === "combined"
                  ? "full-plans"
                  : "workouts";
            return {
              kind: "template" as const,
              id: `plan-${row.id}`,
              name: row.title,
              meta: `${TYPE_NAME[row.templateType]} · ${ownershipLabel(row.ownership)}`,
              href: `/templates/${hub}/${row.id}`,
              icon: "plan" as const,
            };
          });
        const qLower = q.toLowerCase();
        const exerciseHits: PaletteTemplateHit[] = exercises.items
          .filter((row) => matchesQuery(row.name, q))
          .sort((a, b) => {
            const aStarts = a.name.toLowerCase().startsWith(qLower) ? 0 : 1;
            const bStarts = b.name.toLowerCase().startsWith(qLower) ? 0 : 1;
            if (aStarts !== bStarts) return aStarts - bStarts;
            return a.name.localeCompare(b.name);
          })
          .slice(0, 2)
          .map((row) => ({
            kind: "template" as const,
            id: `ex-${row.id}`,
            name: row.name,
            meta: `Exercise · ${ownershipLabel(row.ownership)}`,
            href: "/templates/libraries/exercises",
            icon: "exercise" as const,
          }));
        setPaletteClients(clientHits);
        setPaletteTemplates([...exerciseHits, ...planHits].slice(0, 5));
      })
      .finally(() => {
        if (!cancelled) setPaletteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [paletteOpen, paletteQuery]);

  useEffect(() => {
    if (!paletteOpen) return;
    paletteInputRef.current?.focus();
  }, [paletteOpen]);

  useEffect(() => {
    if (!bellOpen) return;
    let cancelled = false;
    void (async () => {
      try {
        const [asks, inbox, directory, notifications] = await Promise.all([
          stage1Api.listCoachAsks({ status: "open" }),
          apiClient.listTrainerCheckinInbox(),
          apiClient.listClients({ limit: 100 }).catch(() => ({ items: [] })),
          // Z14-16: a client's meal-log changes. Without them the bell still
          // shows asks and check-ins (Activity keeps the Edited/Removed rows).
          apiClient.listNotifications().catch(() => ({ items: [] })),
        ]);
        if (cancelled) return;
        const names = new Map<string, string>();
        for (const client of directory.items) {
          if (client.relationshipId && client.traineeDisplayName.trim()) {
            names.set(client.relationshipId, client.traineeDisplayName);
          }
        }
        const items: BellItem[] = [];
        for (const ask of sortAsks(asks.items).slice(0, 5)) {
          const copy = bellRowCopy("ask", names.get(ask.relationshipId), ask);
          items.push({
            id: `ask-${ask.id}`,
            kind: "ask",
            title: copy.title,
            body: copy.body,
            at: ask.askedAt,
            href: `/?ask=${ask.id}`,
          });
        }
        for (const row of inbox.items
          .filter((i) => i.checkin.status === "submitted")
          .slice(0, 5)) {
          const copy = bellRowCopy(
            "checkin",
            names.get(row.coachingRelationshipId) ?? row.traineeDisplayName,
          );
          items.push({
            id: `ci-${row.checkin.id}`,
            kind: "checkin",
            title: copy.title,
            body: copy.body,
            at: row.checkin.submittedAt ?? row.checkin.createdAt,
            href: `/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}`,
          });
        }
        const trainerZone =
          me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
        items.unshift(
          ...logEditBellItems(
            notifications.items,
            names,
            formatLocalDate(new Date(), trainerZone),
          ),
        );
        setBellItems(items);
      } catch {
        if (!cancelled) setBellItems([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bellOpen]);

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      // A dialog holds the page, and may hold something half typed.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (document.activeElement?.closest('[role="dialog"]')) return;
      const target = ev.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (ev.key === "/" && !typing) {
        ev.preventDefault();
        setPaletteOpen(true);
        setPaletteQuery("");
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setPaletteOpen(true);
        setPaletteQuery("");
        return;
      }
      if (ev.key === "?" && !typing) {
        ev.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (typing) return;
      if (ev.key.toLowerCase() === "g" && !ev.metaKey && !ev.ctrlKey) {
        goChordRef.current = true;
        window.setTimeout(() => {
          goChordRef.current = false;
        }, 800);
        return;
      }
      if (goChordRef.current) {
        goChordRef.current = false;
        const to = GO_TO[ev.key.toLowerCase()];
        if (to && !asksBeforeLeaving(to)) navigate(to);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const paletteFlat: PaletteHit[] = [
    ...paletteClients,
    ...paletteTemplates,
    ...palettePages,
  ];
  const activeHit = paletteFlat[paletteIndex] ?? null;

  function openPalette(event?: FormEvent) {
    event?.preventDefault();
    setPaletteOpen(true);
    setPaletteQuery("");
    setPaletteIndex(0);
  }

  function closePalette() {
    setPaletteOpen(false);
    setPaletteQuery("");
    setPaletteIndex(0);
  }

  function openPaletteHit(hit: PaletteHit) {
    if (!asksBeforeLeaving(hit.href)) navigate(hit.href);
    closePalette();
  }

  function onPaletteKey(ev: ReactKeyboardEvent<HTMLInputElement>) {
    if (ev.key === "Escape") {
      closePalette();
      return;
    }
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (paletteFlat.length === 0) return;
      setPaletteIndex((i) => (i + 1) % paletteFlat.length);
      return;
    }
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (paletteFlat.length === 0) return;
      setPaletteIndex((i) => (i - 1 + paletteFlat.length) % paletteFlat.length);
      return;
    }
    if (ev.key === "Enter" && activeHit) {
      ev.preventDefault();
      openPaletteHit(activeHit);
    }
  }

  const helpHref = supportMailto("TW-03", supportEmail);
  const onHelp = location.pathname.startsWith("/settings/help");
  const onSettings = location.pathname.startsWith("/settings") && !onHelp;

  return (
    <div className="app-shell" ref={shellRef} data-testid="screen-TW-03">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <Sidebar
        attention={attentionCount}
        checkins={checkinBadge}
        touchOpen={navOpen}
        onTouchOpenChange={setNavOpen}
      />

      <div className="shell-main">
        <header className="shell-topbar">
          <button
            type="button"
            className="shell-menu-btn"
            aria-label={navOpen ? "Close menu" : "Open menu"}
            aria-expanded={navOpen}
            aria-controls="shell-side-nav"
            onClick={() => setNavOpen((v) => !v)}
            data-testid="shell-menu-btn"
          >
            <Menu size={20} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="shell-search"
            data-tour="search"
            onClick={() => openPalette()}
            aria-label="Search"
          >
            <Search size={18} strokeWidth={1.75} aria-hidden />
            <span>Search</span>
          </button>
          <div className="shell-bell-wrap">
            <button
              type="button"
              ref={bellBtnRef}
              className="shell-bell"
              aria-label="Notifications"
              aria-expanded={bellOpen}
              onClick={() => setBellOpen((v) => !v)}
            >
              <Bell size={20} strokeWidth={1.75} aria-hidden />
              {bellItems.length > 0 || (attentionCount ?? 0) > 0 ? (
                <span className="shell-bell-dot" aria-hidden />
              ) : null}
            </button>
            {bellOpen ? (
              <NotificationPopover
                items={bellItems}
                anchorRef={bellBtnRef}
                onClose={() => setBellOpen(false)}
              />
            ) : null}
          </div>
          <div className="shell-acct-wrap" ref={acctRef}>
            {acctOpen ? (
              <div
                className="ui-menu shell-acct-menu"
                role="menu"
                aria-label="Account"
                data-testid="account-menu"
              >
                <div className="shell-acct-menu-who">
                  <span className="shell-av" aria-hidden>
                    {initials(displayName)}
                  </span>
                  <span>
                    <b>{displayName}</b>
                    <span>{me?.email ?? email}</span>
                  </span>
                </div>
                <Link role="menuitem" className="ui-menu-item" to="/settings/profile" onClick={() => setAcctOpen(false)}>
                  <User size={16} aria-hidden />
                  Profile
                </Link>
                <Link
                  role="menuitem"
                  className={onSettings ? "ui-menu-item is-on" : "ui-menu-item"}
                  to="/settings"
                  onClick={() => setAcctOpen(false)}
                >
                  <Settings size={16} aria-hidden />
                  Settings
                </Link>
                <Link
                  role="menuitem"
                  className={onHelp ? "ui-menu-item is-on" : "ui-menu-item"}
                  to="/settings/help"
                  onClick={() => setAcctOpen(false)}
                >
                  <HelpCircle size={16} aria-hidden />
                  Help
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  className="ui-menu-item"
                  data-testid="account-coach-app"
                  onClick={() => {
                    setAcctOpen(false);
                    setGetApp(true);
                  }}
                >
                  <Smartphone size={16} aria-hidden />
                  Get the coach app
                </button>
                <div role="separator" className="ui-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="ui-menu-item"
                  data-testid="account-sign-out"
                  onClick={() => {
                    setAcctOpen(false);
                    void signOut();
                  }}
                >
                  <LogOut size={16} aria-hidden />
                  Sign out
                </button>
              </div>
            ) : null}
            <button
              type="button"
              className="shell-acct"
              aria-haspopup="menu"
              aria-expanded={acctOpen}
              aria-label={`${displayName}, account`}
              data-testid="account-menu-button"
              onClick={() => setAcctOpen((open) => !open)}
            >
              <span className="shell-av" aria-hidden>
                {initials(displayName)}
              </span>
            </button>
          </div>
        </header>

        <main id="main" className="page-main main">
          {children}
        </main>
        <div id={SAVE_BAR_HOST_ID} className="shell-foot" />
        <FlashToast />
      </div>

      <BottomNav attention={attentionCount} checkins={checkinBadge} />

      {paletteOpen ? (
        <div
          className="shell-palette-backdrop"
          role="presentation"
          onClick={closePalette}
        >
          <div
            className="shell-palette"
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            data-testid="shell-search-palette"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shell-palette-input">
              <Search size={18} strokeWidth={1.75} aria-hidden />
              <input
                ref={paletteInputRef}
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                onKeyDown={onPaletteKey}
                placeholder="Search clients, templates, pages"
                aria-controls={paletteListId}
                aria-autocomplete="list"
                aria-activedescendant={
                  activeHit ? `palette-opt-${activeHit.id}` : undefined
                }
              />
              <button
                type="button"
                className="shell-palette-esc"
                aria-label="Close search"
                onClick={closePalette}
              >
                <kbd>esc</kbd>
                <X size={18} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
            <div id={paletteListId} className="shell-palette-results" role="listbox">
              {paletteLoading ? (
                <p className="shell-palette-empty muted">Searching…</p>
              ) : null}
              {!paletteLoading &&
              paletteQuery.trim() &&
              paletteFlat.length === 0 ? (
                <p className="shell-palette-empty muted">No matches</p>
              ) : null}
              {!paletteLoading && paletteClients.length > 0 ? (
                <section className="shell-palette-group" aria-label="Clients">
                  <h2 className="shell-palette-group-label">Clients</h2>
                  <ul className="shell-palette-list">
                    {paletteClients.map((hit) => {
                      const flatIndex = paletteFlat.findIndex(
                        (row) => row.id === hit.id,
                      );
                      const selected = flatIndex === paletteIndex;
                      return (
                        <li key={hit.id}>
                          <button
                            type="button"
                            id={`palette-opt-${hit.id}`}
                            role="option"
                            aria-selected={selected}
                            className={
                              selected
                                ? "shell-palette-row is-active"
                                : "shell-palette-row"
                            }
                            onMouseEnter={() => setPaletteIndex(flatIndex)}
                            onClick={() => openPaletteHit(hit)}
                          >
                            <span
                              className={`shell-palette-av ${clientToneClass(hit.name)}`}
                              aria-hidden
                            >
                              {initials(hit.name)}
                            </span>
                            <span className="shell-palette-row-text">
                              <b>{hit.name}</b>
                              {hit.meta ? (
                                <span className="muted">{hit.meta}</span>
                              ) : null}
                            </span>
                            {selected ? (
                              <span className="shell-palette-enter">
                                Enter to open
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
              {!paletteLoading && paletteTemplates.length > 0 ? (
                <section className="shell-palette-group" aria-label="Templates">
                  <h2 className="shell-palette-group-label">Templates</h2>
                  <ul className="shell-palette-list">
                    {paletteTemplates.map((hit) => {
                      const flatIndex = paletteFlat.findIndex(
                        (row) => row.id === hit.id,
                      );
                      const selected = flatIndex === paletteIndex;
                      return (
                        <li key={hit.id}>
                          <button
                            type="button"
                            id={`palette-opt-${hit.id}`}
                            role="option"
                            aria-selected={selected}
                            className={
                              selected
                                ? "shell-palette-row is-active"
                                : "shell-palette-row"
                            }
                            onMouseEnter={() => setPaletteIndex(flatIndex)}
                            onClick={() => openPaletteHit(hit)}
                          >
                            <span className="shell-palette-icon" aria-hidden>
                              {hit.icon === "exercise" ? (
                                <Dumbbell size={18} strokeWidth={1.75} />
                              ) : (
                                <LayoutGrid size={18} strokeWidth={1.75} />
                              )}
                            </span>
                            <span className="shell-palette-row-text">
                              <b>{hit.name}</b>
                              <span className="muted">{hit.meta}</span>
                            </span>
                            {selected ? (
                              <span className="shell-palette-enter">
                                Enter to open
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
              {!paletteLoading && palettePages.length > 0 ? (
                <section className="shell-palette-group" aria-label="Pages">
                  <h2 className="shell-palette-group-label">Pages</h2>
                  <ul className="shell-palette-list">
                    {palettePages.map((hit) => {
                      const flatIndex = paletteFlat.findIndex(
                        (row) => row.id === hit.id,
                      );
                      const selected = flatIndex === paletteIndex;
                      return (
                        <li key={hit.id}>
                          <button
                            type="button"
                            id={`palette-opt-${hit.id}`}
                            role="option"
                            aria-selected={selected}
                            className={
                              selected
                                ? "shell-palette-row is-active"
                                : "shell-palette-row"
                            }
                            onMouseEnter={() => setPaletteIndex(flatIndex)}
                            onClick={() => openPaletteHit(hit)}
                          >
                            <span className="shell-palette-icon" aria-hidden>
                              {hit.meta === "Help" || hit.href === "/settings/help" ? (
                                <HelpCircle size={18} strokeWidth={1.75} />
                              ) : (
                                <LayoutGrid size={18} strokeWidth={1.75} />
                              )}
                            </span>
                            <span className="shell-palette-row-text">
                              <b>{hit.name}</b>
                              <span className="muted">{hit.meta}</span>
                            </span>
                            {selected ? (
                              <span className="shell-palette-enter">
                                Enter to open
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <GetAppDialog open={getApp} onClose={() => setGetApp(false)} />

      <Tour firstName={me?.trainerProfile?.displayName ? displayName.split(" ")[0]! : null} />

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Keyboard shortcuts"
        footerNote="Need a hand? We'll get back to you within a day."
        footer={
          <a className="ui-btn ui-btn-secondary" href={helpHref}>
            Email support
          </a>
        }
      >
        <ul className="shell-keys">
          {SHORTCUTS.map(([what, keys, joiner]) => (
            <li key={what}>
              <span>{what}</span>
              <span className="shell-keys-combo">
                <kbd>{keys[0]}</kbd> {joiner} <kbd>{keys[1]}</kbd>
              </span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
