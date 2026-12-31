import { ClipboardCheck, ClipboardList, Dumbbell, Layers, UtensilsCrossed } from "lucide-react";

export type TileKind = "workout" | "nutrition" | "combined" | "onboarding" | "checkin";

const KIND_ICON = {
  workout: Dumbbell,
  combined: Layers,
  nutrition: UtensilsCrossed,
  checkin: ClipboardCheck,
  onboarding: ClipboardList,
} as const;

/** Which kind of template a row is: one quiet square, the icon and the words carry it. */
export function TypeTile({ kind, small = false }: { kind: TileKind; small?: boolean }) {
  const Icon = KIND_ICON[kind];
  return (
    <span
      className={small ? "ui-tile is-neutral is-sm" : "ui-tile is-neutral"}
      data-kind={kind}
      aria-hidden="true"
    >
      <Icon size={16} strokeWidth={1.75} />
    </span>
  );
}
