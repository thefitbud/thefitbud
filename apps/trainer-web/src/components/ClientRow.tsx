import { useNavigate } from "react-router-dom";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName } from "@fitbud/core";
import { Button } from "./Button";
import { StatusChip } from "./StatusChip";
import { clientTaskAction, directoryWorkspaceHref } from "../lib/clients";

function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^A-Za-z0-9]/g, ""))
    .filter(Boolean);
  const first = words[0];
  const second = words[1];
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase() || "CL";
  }
  return ((words[0] ?? "").slice(0, 2) || "CL").toUpperCase();
}

function avatarTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash + name.charCodeAt(i) * (i + 1)) % 8;
  }
  return `av-c${(hash % 8) + 1}`;
}

/** Relative-ish next check-in from a civil date (en-IN). */
function nextCheckinLabel(localDate: string): string {
  const parts = localDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return formatCivilDate(localDate);
  }
  const [y, m, d] = parts as [number, number, number];
  const target = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((target - today) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 14) return `in ${days} d`;
  if (days < -1 && days > -14) return `${Math.abs(days)} d ago`;
  return formatCivilDate(localDate);
}

type Props = {
  item: ClientDirectoryItem;
  selected?: boolean;
  layout?: "row" | "card";
  /** Ended segment uses the frame-140 column set (Client, Status, Coached, Last plan). */
  variant?: "current" | "ended";
};

export function ClientRow({
  item,
  selected = false,
  layout = "row",
  variant = "current",
}: Props) {
  const navigate = useNavigate();
  const name = formatPersonName(item.traineeDisplayName);
  // Identity opens the workspace; the action opens the relevant task.
  const action = clientTaskAction(item);
  const href = directoryWorkspaceHref(item);
  const actionHref = action.href;
  const goal = item.goalShort?.trim() || null;
  const planTitle = item.effectivePlan?.title?.trim() || null;
  // Z10-21: trainer-zone civil dates from the API; the UTC slice is only a
  // fallback for payloads that predate the fields.
  const endedOn = item.endedOn ?? item.endedAt?.slice(0, 10) ?? null;
  const startedOn = item.startedOn ?? item.startedAt?.slice(0, 10) ?? null;
  const endedLabel =
    item.status === "ended" && endedOn
      ? `Ended ${formatCivilDate(endedOn)}`
      : null;
  // Coached range (frame 140): same civil-date formatting as the ended chip,
  // so the range end and the chip always agree. Shown only when both ends
  // are known; a missing start leaves the cell empty.
  const coachedRange =
    item.status === "ended" && startedOn && endedOn
      ? `${formatCivilDate(startedOn)} – ${formatCivilDate(endedOn)}`
      : null;
  // One chip: "Ended Sat 3 Oct" when the end date is known (frame 140).
  const lifecycleChip = (
    <StatusChip
      kind="lifecycle"
      value={item.status}
      {...(endedLabel ? { label: endedLabel } : {})}
    />
  );
  // A paused client keeps the lifecycle chip and gets a second, worded one.
  const pausedChip = item.pausedAt ? (
    <span
      className="status-chip status-chip-neutral"
      data-kind="lifecycle"
      data-value="paused"
    >
      <span>Paused</span>
    </span>
  ) : null;
  const checkinLabel = item.nextCheckin
    ? nextCheckinLabel(item.nextCheckin.localDate)
    : null;

  // TWF-1 item 4 (D-TWF1-4): one next-step action per row, the shared primary
  // Button at one fixed width so every row's button shares x and width.
  const primaryAction = actionHref ? (
    <Button
      variant="primary"
      className="btn-sm client-row-cta"
      onClick={(e) => {
        e.stopPropagation();
        navigate(actionHref);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {action.label}
    </Button>
  ) : (
    <span className="muted-dash">—</span>
  );

  function activate() {
    if (href) navigate(href);
  }

  if (layout === "card") {
    return (
      <article
        className={`client-card${selected ? " is-selected" : ""}`}
        tabIndex={0}
        data-client-row
        onClick={activate}
        onKeyDown={(e) => {
          if (e.key === "Enter") activate();
        }}
      >
        <div className="roster-person">
          <span className={`av ${avatarTone(name)}`} aria-hidden="true">
            {initials(name)}
          </span>
          <div>
            <p className="client-name">{name}</p>
            <p className="client-subtitle">{goal ?? "—"}</p>
          </div>
        </div>
        <div className="client-card-chips">
          {lifecycleChip}
          {pausedChip}
          {variant === "ended" ? null : (
            <StatusChip kind="adherence" value={item.adherenceState} />
          )}
          {variant !== "ended" &&
          item.renewalState &&
          (item.renewalState === "upcoming" ||
            item.renewalState === "due" ||
            item.renewalState === "expired") ? (
            <StatusChip kind="renewal" value={item.renewalState} />
          ) : null}
        </div>
        {variant === "ended" ? (
          <p className="client-card-meta">Last plan: {planTitle ?? "—"}</p>
        ) : (
          <p className="client-card-meta">
            Next check-in: {checkinLabel ?? "—"}
          </p>
        )}
        <div className="client-card-action">{primaryAction}</div>
      </article>
    );
  }

  const planCell = planTitle ? (
    <span className="roster-plan" title={planTitle}>
      {planTitle}
    </span>
  ) : (
    <span className="muted-dash">—</span>
  );

  return (
    <tr
      className={selected ? "is-selected" : undefined}
      data-client-row
      tabIndex={0}
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key === "Enter") activate();
      }}
    >
      <td className="col-client">
        <div className="roster-person">
          <span className={`av ${avatarTone(name)}`} aria-hidden="true">
            {initials(name)}
          </span>
          <div className="roster-person-copy">
            <p className="client-name" title={name}>
              {name}
            </p>
            <p className="client-subtitle muted" title={goal ?? undefined}>
              {goal ?? "—"}
            </p>
          </div>
        </div>
      </td>
      <td className="col-status">
        <div className="roster-status-cell">
          {lifecycleChip}
          {pausedChip}
        </div>
      </td>
      {variant === "ended" ? (
        <>
          <td className="col-coached">
            {coachedRange ? (
              <span className="roster-coached" title={coachedRange}>
                {coachedRange}
              </span>
            ) : null}
          </td>
          <td className="col-plan">{planCell}</td>
        </>
      ) : (
        <>
          <td className="col-adherence">
            <StatusChip kind="adherence" value={item.adherenceState} />
          </td>
          <td className="col-checkin">
            <span className={checkinLabel ? undefined : "muted-dash"}>
              {checkinLabel ?? "—"}
            </span>
          </td>
          <td className="col-plan">{planCell}</td>
          <td className="col-renewal">
            {item.renewalState &&
            (item.renewalState === "upcoming" ||
              item.renewalState === "due" ||
              item.renewalState === "expired") ? (
              <StatusChip kind="renewal" value={item.renewalState} />
            ) : (
              <span className="muted-dash">—</span>
            )}
          </td>
        </>
      )}
      <td className="col-action client-row-action">{primaryAction}</td>
    </tr>
  );
}
