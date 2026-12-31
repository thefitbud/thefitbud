import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChevronRight,
  ClipboardCheck,
  HelpCircle,
  Home,
  LayoutGrid,
  Library,
  Settings,
  Users,
} from "lucide-react";
import { LogoLockup } from "../components/ui/LogoLockup";

type SubLink = { to: string; label: string; badge?: number | null };

type NavItem = {
  id: string;
  to: string;
  label: string;
  icon: ReactNode;
  isActive: (path: string) => boolean;
  badge?: number | null;
  sub?: SubLink[];
};

/** How long the pointer rests before the menu opens, and how long it may stray before it closes. */
const OPEN_MS = 60;
const CLOSE_MS = 160;

const ICON = { size: 20, strokeWidth: 1.75, "aria-hidden": true } as const;

const isLibrary = (path: string) =>
  path.startsWith("/templates/libraries") || path.startsWith("/library/");

function mainItems(attention: number | null, checkins: number | null): NavItem[][] {
  return [
    [
      {
        id: "home",
        to: "/",
        label: "Home",
        icon: <Home {...ICON} />,
        isActive: (path) => path === "/" || path.startsWith("/home/"),
        badge: attention,
      },
      {
        id: "clients",
        to: "/clients",
        label: "Clients",
        icon: <Users {...ICON} />,
        isActive: (path) => /^\/(clients|invitations)/.test(path),
      },
      {
        id: "checkins",
        to: "/checkins",
        label: "Check-ins",
        icon: <ClipboardCheck {...ICON} />,
        isActive: (path) => path.startsWith("/checkins"),
        badge: checkins,
        sub: [
          { to: "/checkins", label: "To review", badge: checkins },
          { to: "/checkins?tab=due", label: "Due" },
          { to: "/checkins?tab=overdue", label: "Overdue" },
          { to: "/checkins?tab=upcoming", label: "Upcoming" },
          { to: "/checkins?tab=reviewed", label: "Reviewed" },
        ],
      },
    ],
    [
      {
        id: "templates",
        to: "/templates",
        label: "Templates",
        icon: <LayoutGrid {...ICON} />,
        isActive: (path) => path.startsWith("/templates") && !isLibrary(path),
        sub: [
          { to: "/templates/workouts", label: "Workouts" },
          { to: "/templates/diets", label: "Nutrition" },
          { to: "/templates/checkins", label: "Check-in forms" },
          { to: "/templates/onboarding", label: "Intake forms" },
        ],
      },
      {
        id: "library",
        to: "/templates/libraries/exercises",
        label: "Library",
        icon: <Library {...ICON} />,
        isActive: isLibrary,
        sub: [
          { to: "/templates/libraries/foods", label: "Foods" },
          { to: "/templates/libraries/exercises", label: "Exercises" },
        ],
      },
    ],
  ];
}

const FOOT_ITEMS: NavItem[] = [
  {
    id: "help",
    to: "/settings/help",
    label: "Help",
    icon: <HelpCircle {...ICON} />,
    isActive: (path) => path.startsWith("/settings/help"),
  },
  {
    id: "settings",
    to: "/settings",
    label: "Settings",
    icon: <Settings {...ICON} />,
    isActive: (path) => path.startsWith("/settings") && !path.startsWith("/settings/help"),
  },
];

const withCount = (label: string, count: number | null | undefined) =>
  count && count > 0 ? `${label}, ${count}` : label;

/**
 * The menu (D-WEB-40). It rests as icons and lies over the page when it opens, so
 * the page never moves: on hover with a mouse, on focus from the keyboard, from the
 * top bar's button on a touch screen. It closes when the pointer leaves, after a
 * click on a page, and on Escape.
 */
export function Sidebar({
  attention,
  checkins,
  touchOpen,
  onTouchOpenChange,
}: {
  attention: number | null;
  checkins: number | null;
  /** Opened from the top bar's button; stays open until something closes it. */
  touchOpen: boolean;
  onTouchOpenChange: (open: boolean) => void;
}) {
  const { pathname, search } = useLocation();
  const [hoverOpen, setHoverOpen] = useState(false);
  const [openSub, setOpenSub] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** After a click the menu stays shut until the pointer has left it once. */
  const locked = useRef(false);
  const hovered = useRef(false);
  const open = hoverOpen || touchOpen;

  const show = useCallback((next: boolean, wait = 0) => {
    window.clearTimeout(timer.current);
    if (wait === 0) setHoverOpen(next);
    else timer.current = window.setTimeout(() => setHoverOpen(next), wait);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) setOpenSub(null);
  }, [open]);

  function close() {
    show(false);
    onTouchOpenChange(false);
  }

  function onPointerEnter(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    hovered.current = true;
    if (!locked.current) show(true, OPEN_MS);
  }

  function onPointerLeave() {
    hovered.current = false;
    locked.current = false;
    show(false, CLOSE_MS);
  }

  function onFocus(event: FocusEvent<HTMLElement>) {
    if (!locked.current && event.target.matches(":focus-visible")) show(true);
  }

  function onBlur(event: FocusEvent<HTMLElement>) {
    if (hovered.current || rootRef.current?.contains(event.relatedTarget)) return;
    show(false);
  }

  // Escape closes it wherever the focus is, also when only the pointer opened it.
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      locked.current = hovered.current;
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  function onPick() {
    locked.current = hovered.current;
    close();
  }

  const renderItem = (item: NavItem) => {
    const active = item.isActive(pathname);
    const subOpen = openSub === item.id;
    const badge = item.badge && item.badge > 0 ? item.badge : null;
    return (
      <div
        key={item.id}
        className={`shell-nav-item${item.sub ? " has-sub" : ""}${subOpen ? " is-open" : ""}`}
      >
        <Link
          to={item.to}
          className={active ? "shell-nav-link is-active" : "shell-nav-link"}
          aria-current={active ? "page" : undefined}
          aria-label={withCount(item.label, badge)}
          data-testid={`nav-${item.id}`}
          onClick={onPick}
        >
          {item.icon}
          <span className="shell-nav-label">{item.label}</span>
          {badge ? <span className="shell-nav-badge">{badge}</span> : null}
        </Link>
        {item.sub ? (
          <>
            <button
              type="button"
              className="shell-nav-more"
              aria-expanded={subOpen}
              aria-controls={`shell-sub-${item.id}`}
              aria-label={`${item.label} pages`}
              onClick={() => setOpenSub(subOpen ? null : item.id)}
            >
              <ChevronRight size={16} strokeWidth={2} aria-hidden />
            </button>
            <div className="shell-sub" id={`shell-sub-${item.id}`}>
              <ul>
                {item.sub.map((sub) => {
                  const current = `${pathname}${search}` === sub.to;
                  return (
                    <li key={sub.to}>
                      <Link
                        to={sub.to}
                        className={current ? "shell-sub-link is-active" : "shell-sub-link"}
                        aria-current={current ? "page" : undefined}
                        aria-label={withCount(sub.label, sub.badge)}
                        onClick={onPick}
                      >
                        {sub.label}
                        {sub.badge ? <span>{sub.badge}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        ) : null}
      </div>
    );
  };

  return (
    <>
      {touchOpen ? (
        <button
          type="button"
          className="shell-nav-backdrop"
          aria-label="Close menu"
          onClick={() => onTouchOpenChange(false)}
        />
      ) : null}
      <aside
        ref={rootRef}
        id="shell-side-nav"
        className={open ? "shell-side is-open" : "shell-side"}
        aria-label="Menu"
        onPointerEnter={onPointerEnter}
        onPointerMove={(event) => {
          // The pointer was already here when the page loaded: no "enter" is sent.
          if (!hovered.current) onPointerEnter(event);
        }}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <div className="shell-brand">
          <LogoLockup onNavy />
        </div>
        <nav className="shell-nav" aria-label="Primary">
          {mainItems(attention, checkins).map((group, index) => (
            <div key={index} className="shell-nav-group">
              {group.map(renderItem)}
            </div>
          ))}
        </nav>
        <nav className="shell-side-foot" aria-label="Support">
          {FOOT_ITEMS.map(renderItem)}
        </nav>
      </aside>
    </>
  );
}

/** Phones: the same five places along the bottom edge. */
export function BottomNav({
  attention,
  checkins,
}: {
  attention: number | null;
  checkins: number | null;
}) {
  const { pathname } = useLocation();
  return (
    <nav className="shell-bottom-nav" aria-label="Primary mobile">
      {mainItems(attention, checkins)
        .flat()
        .map((item) => {
          const active = item.isActive(pathname);
          const badge = item.badge && item.badge > 0 ? item.badge : null;
          return (
            <Link
              key={item.id}
              to={item.to}
              className={active ? "shell-tab is-active" : "shell-tab"}
              aria-current={active ? "page" : undefined}
              aria-label={withCount(item.label, badge)}
            >
              <span className="shell-tab-icon">
                {item.icon}
                {badge ? <span className="shell-nav-badge">{badge}</span> : null}
              </span>
              {item.label}
            </Link>
          );
        })}
    </nav>
  );
}
