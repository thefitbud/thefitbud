import { ClipboardCheck, ClipboardList, Dumbbell, Layers, UtensilsCrossed } from "lucide-react";

export type TileKind = "workout" | "nutrition" | "combined" | "onboarding" | "checkin";

/** Tile tint per type; the icon and the text beside it carry the meaning. */
const KIND_TILE: Record<TileKind, string> = {
  workout: "",
  combined: "is-rose",
  nutrition: "is-meal",
  checkin: "is-info",
  onboarding: "is-info",
};

const KIND_ICON = {
  workout: Dumbbell,
  combined: Layers,
  nutrition: UtensilsCrossed,
  checkin: ClipboardCheck,
  onboarding: ClipboardList,
} as const;

export function TypeTile({ kind, small = false }: { kind: TileKind; small?: boolean }) {
  const Icon = KIND_ICON[kind];
  return (
    <span
      className={["ui-tile", small ? "is-sm" : "", KIND_TILE[kind]].filter(Boolean).join(" ")}
      data-kind={kind}
      aria-hidden="true"
    >
      <Icon size={16} strokeWidth={1.75} />
    </span>
  );
}
