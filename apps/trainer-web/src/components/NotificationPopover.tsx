import { useEffect, useRef, type RefObject } from "react";
import { Link } from "react-router-dom";
import { Bell, ClipboardCheck, MessageCircle, Utensils } from "lucide-react";
import { formatRelative } from "../lib/format";

export type BellItem = {
  id: string;
  kind: "ask" | "checkin" | "log";
  title: string;
  body: string;
  href: string;
  /** ISO instant when known; the time label is left out when missing. */
  at?: string | null;
};

type Props = {
  items: readonly BellItem[];
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  now?: Date;
};

const ICONS = { ask: MessageCircle, checkin: ClipboardCheck, log: Utensils } as const;

/**
 * TWF-1 item 6: bell popover (~360 px, anchored under the bell). Row = icon,
 * bold title, one-line body, relative time, unread dot. Closes on outside
 * click, Esc and item pick (the shell also closes it on route change and bell
 * click). Focus moves in on open and returns to the bell on close.
 */
export function NotificationPopover({ items, anchorRef, onClose, now }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const anchor = anchorRef.current;
    const first = panelRef.current?.querySelector<HTMLElement>("a");
    (first ?? panelRef.current)?.focus();
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        closeRef.current();
        return;
      }
      const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
      const rows = [...(panelRef.current?.querySelectorAll<HTMLElement>("a") ?? [])];
      if (!step || rows.length === 0) return;
      ev.preventDefault();
      const at = rows.indexOf(document.activeElement as HTMLElement);
      rows[(at + step + rows.length) % rows.length]?.focus();
    }
    function onDown(ev: MouseEvent) {
      const target = ev.target as Node;
      if (panelRef.current?.contains(target) || anchor?.contains(target)) return;
      closeRef.current();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      anchor?.focus();
    };
  }, [anchorRef]);

  const clock = now ?? new Date();
  return (
    <div
      ref={panelRef}
      className="notif-popover"
      role="dialog"
      aria-label="Notifications"
      tabIndex={-1}
      data-testid="notification-popover"
    >
      <h2 className="notif-head">Notifications</h2>
      {items.length === 0 ? (
        <div className="notif-empty" data-testid="notification-empty">
          <Bell size={20} strokeWidth={1.75} aria-hidden />
          <p className="notif-empty-title">You're all caught up</p>
          <p className="notif-empty-body">New client activity will show up here.</p>
        </div>
      ) : (
        <ul className="notif-list">
          {items.map((item) => {
            const Icon = ICONS[item.kind];
            return (
              <li key={item.id}>
                <Link to={item.href} className="notif-row" onClick={onClose}>
                  <span className="notif-icon" aria-hidden>
                    <Icon size={16} strokeWidth={1.75} />
                  </span>
                  <span className="notif-copy">
                    <span className="notif-title">{item.title}</span>
                    <span className="notif-body">{item.body}</span>
                  </span>
                  <span className="notif-meta">
                    {item.at ? (
                      <span className="notif-time">{formatRelative(item.at, clock)}</span>
                    ) : null}
                    <span className="notif-dot" role="img" aria-label="Unread" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
