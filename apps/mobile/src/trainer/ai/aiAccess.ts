import {
  MCP_CAPABILITY_IDS,
  MCP_PRESET_CAPABILITIES,
  mcpCapabilitiesFromV1Scopes,
  type McpCapabilities,
  type McpCapabilityId,
  type McpCapabilityLevel,
  type McpPresetId,
  type McpToken,
  type McpTokenScopes,
} from "@fitbud/contracts";
import { formatCivilDate, formatLocalDate } from "@fitbud/core";

/** Names, choices and rules of an AI connection's access. Same words as trainer web. */

export const PRESETS: { id: McpPresetId; label: string; detail: string }[] = [
  { id: "look_only", label: "Look only", detail: "Reads your coaching. Changes nothing." },
  {
    id: "look_and_notes",
    label: "Look and notes",
    detail: "Also saves private notes and marks items as noted.",
  },
  {
    id: "coaching_drafts",
    label: "Coaching drafts",
    detail: "Also drafts plans and templates, and edits your library.",
  },
  {
    id: "full_coaching",
    label: "Full coaching",
    detail: "Also publishes plans, invites clients and resolves items.",
  },
  { id: "custom", label: "Custom", detail: "Set each area yourself, below." },
];

const PRESET_LABEL = Object.fromEntries(PRESETS.map((p) => [p.id, p.label])) as Record<
  McpPresetId,
  string
>;

/** v1 connections keep the name they were made with while their access matches it. */
const LEGACY_SCOPE_LABEL: Record<McpTokenScopes, string> = {
  read: "Read",
  read_write: "Read and notes",
};

export const LEVEL_LABEL: Record<McpCapabilityLevel, string> = {
  off: "Off",
  read: "Read",
  draft: "Draft",
  write: "Write",
};
const LEVEL_RANK: Record<McpCapabilityLevel, number> = { off: 0, read: 1, draft: 2, write: 3 };

export type AreaLevel = { level: McpCapabilityLevel; detail: string };
type Area = { label: string; levels: AreaLevel[] };

const OFF: AreaLevel = { level: "off", detail: "The app can’t see this." };

/** What each area offers. Levels an area does not have are not shown (D-AIMCPV2-2). */
export const AREAS: Record<McpCapabilityId, Area> = {
  clients_activity: {
    label: "Clients and activity",
    levels: [
      OFF,
      { level: "read", detail: "See your clients, their week, check-ins, progress and history." },
    ],
  },
  exceptions_reviews: {
    label: "Exceptions and reviews",
    levels: [
      OFF,
      { level: "read", detail: "See what needs you, check-ins to review and your notes." },
      { level: "draft", detail: "Also save private notes and mark items as noted." },
      {
        level: "write",
        detail:
          "It can resolve items and record check-in reviews. The client is told about a review.",
      },
    ],
  },
  libraries: {
    label: "Exercises and libraries",
    levels: [
      OFF,
      { level: "read", detail: "Search exercises and foods." },
      { level: "write", detail: "Also add and edit your own exercises and foods." },
    ],
  },
  templates: {
    label: "Templates",
    levels: [
      OFF,
      { level: "read", detail: "See your templates." },
      { level: "draft", detail: "Also create and edit your own templates." },
    ],
  },
  plans: {
    label: "Client plans",
    levels: [
      OFF,
      { level: "read", detail: "See current plans, drafts and earlier versions." },
      { level: "draft", detail: "Also create and edit drafts. Nothing reaches the client." },
      { level: "write", detail: "It can publish, schedule, or assign live plans to clients." },
    ],
  },
  onboarding: {
    label: "Client onboarding",
    levels: [
      OFF,
      { level: "read", detail: "See intake answers, waiting invites and coaching setup." },
      {
        level: "write",
        detail:
          "It can send invite emails, review onboarding, and activate coaching for a client.",
      },
    ],
  },
  client_messaging: {
    label: "Client messages",
    levels: [
      OFF,
      { level: "read", detail: "See the questions clients asked you." },
      {
        level: "write",
        detail: "It can answer clients' questions and send reminders that reach the client.",
      },
    ],
  },
};

export function sameAccess(a: McpCapabilities, b: McpCapabilities): boolean {
  return MCP_CAPABILITY_IDS.every((id) => a[id] === b[id]);
}

export function presetOf(access: McpCapabilities): McpPresetId {
  const match = PRESETS.find(
    ({ id }) => id !== "custom" && sameAccess(access, MCP_PRESET_CAPABILITIES[id]),
  );
  return match?.id ?? "custom";
}

/** "Look only", "Custom": a connection's access in one or two words. */
export function accessSummary(access: McpCapabilities, scopes: McpTokenScopes): string {
  const preset = presetOf(access);
  if (preset === "custom" && sameAccess(access, mcpCapabilitiesFromV1Scopes(scopes))) {
    return LEGACY_SCOPE_LABEL[scopes];
  }
  return PRESET_LABEL[preset];
}

/** Write access to these areas can reach a client, so raising it asks first (D-AIMCPV2-5). */
const REACHES_CLIENTS: readonly McpCapabilityId[] = ["plans", "onboarding", "client_messaging"];

export function raisesClientReach(before: McpCapabilities, after: McpCapabilities): boolean {
  return REACHES_CLIENTS.some(
    (id) => after[id] === "write" && LEVEL_RANK[after[id]] > LEVEL_RANK[before[id]],
  );
}

export function isExpired(token: Pick<McpToken, "expiresAt">, now = Date.now()): boolean {
  return new Date(token.expiresAt).getTime() <= now;
}

/** An instant as the coach's own day: "Wed 21 Oct". */
export function connectionDay(iso: string, timezone: string): string {
  return formatCivilDate(formatLocalDate(new Date(iso), timezone));
}
