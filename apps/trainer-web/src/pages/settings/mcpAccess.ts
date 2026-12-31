import {
  MCP_CAPABILITY_IDS,
  MCP_PRESET_CAPABILITIES,
  mcpCapabilitiesFromV1Scopes,
  type McpCapabilities,
  type McpCapabilityId,
  type McpCapabilityLevel,
  type McpPresetId,
  type McpTokenScopes,
} from "@fitbud/contracts";

/**
 * What each choice on the AI connections page means in a coach's words. The sentences
 * follow the MCP tools in `apps/api/src/mcp/tools`: change them together.
 */

export const LEVEL_LABEL: Record<McpCapabilityLevel, string> = {
  off: "Off",
  read: "Read",
  draft: "Draft",
  write: "Write",
};

const LEVEL_RANK: Record<McpCapabilityLevel, number> = { off: 0, read: 1, draft: 2, write: 3 };

export type NamedPreset = Exclude<McpPresetId, "custom">;

export const PRESETS: ReadonlyArray<{ value: McpPresetId; title: string; detail: string }> = [
  {
    value: "look_only",
    title: "Look only",
    detail: "Reads your clients, plans and check-ins. Changes nothing.",
  },
  {
    value: "look_and_notes",
    title: "Look and notes",
    detail: "Also saves private notes and marks items as noted.",
  },
  {
    value: "coaching_drafts",
    title: "Coaching drafts",
    detail: "Also drafts plans and edits your templates and library.",
  },
  {
    value: "full_coaching",
    title: "Full coaching",
    detail: "Also publishes plans, reviews check-ins and invites clients.",
  },
  { value: "custom", title: "Custom", detail: "Choose each area yourself, below." },
];

const PRESET_TITLE = Object.fromEntries(PRESETS.map((p) => [p.value, p.title])) as Record<
  McpPresetId,
  string
>;

const LEGACY_SCOPE_LABEL: Record<McpTokenScopes, string> = {
  read: "Read",
  read_write: "Read and notes",
};

type Area = {
  label: string;
  /** The levels this area has, in order, each with what the AI app can do at it. */
  levels: ReadonlyArray<readonly [McpCapabilityLevel, string]>;
  /** Write here is something a client sees or receives. */
  reachesClients?: true;
};

export const AREAS: Record<McpCapabilityId, Area> = {
  clients_activity: {
    label: "Clients and activity",
    levels: [
      ["off", "Can't see your clients' profiles, workouts, meals or progress."],
      ["read", "Reads profiles, health answers, workouts, meals and progress."],
    ],
  },
  exceptions_reviews: {
    label: "Needs attention and check-ins",
    levels: [
      ["off", "Can't see open items, check-in answers or your notes."],
      ["read", "Reads open items, check-in answers and your private notes."],
      ["draft", "Also saves private notes and marks items as noted."],
      ["write", "Also resolves items and reviews check-ins. The client is told about a review."],
    ],
    reachesClients: true,
  },
  libraries: {
    label: "Exercise and food library",
    levels: [
      ["off", "Can't see your exercises and foods."],
      ["read", "Finds exercises and foods in your library."],
      ["write", "Also adds and edits your own exercises and foods."],
    ],
  },
  templates: {
    label: "Templates",
    levels: [
      ["off", "Can't see your templates."],
      ["read", "Reads your workout and nutrition templates."],
      ["draft", "Also creates and edits your own templates."],
    ],
  },
  plans: {
    label: "Client plans",
    levels: [
      ["off", "Can't see your clients' plans."],
      ["read", "Reads each client's plan and any draft."],
      ["draft", "Also writes plan drafts. It can't publish them."],
      ["write", "Also publishes plans, now or on a date. The client gets them."],
    ],
    reachesClients: true,
  },
  onboarding: {
    label: "Client onboarding",
    levels: [
      ["off", "Can't see your invitations."],
      ["read", "Reads the invitations you have sent."],
      ["write", "Also emails invitations, reviews intake forms and starts coaching."],
    ],
    reachesClients: true,
  },
  client_messaging: {
    label: "Client messages",
    levels: [
      ["off", "Can't see or answer clients' questions."],
      ["read", "Reads the questions clients asked you."],
      ["write", "Also answers questions and sends reminders to clients."],
    ],
    reachesClients: true,
  },
};

export function describeLevel(id: McpCapabilityId, level: McpCapabilityLevel): string {
  return AREAS[id].levels.find(([value]) => value === level)?.[1] ?? "";
}

export function reachesClients(id: McpCapabilityId, level: McpCapabilityLevel): boolean {
  return level === "write" && AREAS[id].reachesClients === true;
}

export function anyReachesClients(caps: McpCapabilities): boolean {
  return MCP_CAPABILITY_IDS.some((id) => reachesClients(id, caps[id]));
}

/** Raising one of these asks for a second yes (D-AIMCPV2-5). */
export function raisedClientFacingWrite(before: McpCapabilities, after: McpCapabilities): boolean {
  return (["plans", "onboarding", "client_messaging"] as const).some(
    (id) => after[id] === "write" && LEVEL_RANK[after[id]] > LEVEL_RANK[before[id]],
  );
}

export function capabilitiesEqual(a: McpCapabilities, b: McpCapabilities): boolean {
  return MCP_CAPABILITY_IDS.every((id) => a[id] === b[id]);
}

export function presetFromCapabilities(caps: McpCapabilities): McpPresetId {
  const match = (Object.keys(MCP_PRESET_CAPABILITIES) as NamedPreset[]).find((id) =>
    capabilitiesEqual(caps, MCP_PRESET_CAPABILITIES[id]),
  );
  return match ?? "custom";
}

/** Short list label; legacy v1 rows keep the old scope names when the map matches. */
export function grantSummaryLabel(caps: McpCapabilities, scopes: McpTokenScopes): string {
  const preset = presetFromCapabilities(caps);
  if (preset !== "custom") return PRESET_TITLE[preset];
  if (capabilitiesEqual(caps, mcpCapabilitiesFromV1Scopes(scopes))) return LEGACY_SCOPE_LABEL[scopes];
  return PRESET_TITLE.custom;
}

const AREA_WORD: Record<McpCapabilityId, string> = {
  clients_activity: "clients",
  exceptions_reviews: "check-ins",
  libraries: "library",
  templates: "templates",
  plans: "plans",
  onboarding: "onboarding",
  client_messaging: "client messages",
};

function wordList(words: string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** What a hand-picked connection may do, since "Custom" alone says nothing. */
export function customSummary(caps: McpCapabilities): string {
  const at = (level: McpCapabilityLevel) =>
    wordList(MCP_CAPABILITY_IDS.filter((id) => caps[id] === level).map((id) => AREA_WORD[id]));
  const parts = (["write", "draft", "read"] as const)
    .map((level) => [LEVEL_LABEL[level], at(level)] as const)
    .filter(([, areas]) => areas)
    .map(([label, areas]) => `${label}: ${areas}`);
  return parts.join(" · ") || "Every area is off";
}
