import type { McpCapabilities, McpCapabilityId, McpCapabilityLevel } from "@fitbud/contracts";
import { MCP_CAPABILITY_IDS } from "@fitbud/contracts";
import { nowIso } from "../../lib/crypto.js";
import { shortClientName } from "../pii.js";
import { formatDayTime } from "../time.js";
import { defineTool } from "../tool.js";

/** The area names Settings, AI connections shows (`mcpAccess.ts` in trainer-web). */
const AREA_LABEL: Record<McpCapabilityId, string> = {
  clients_activity: "Clients and activity",
  exceptions_reviews: "Needs attention and check-ins",
  libraries: "Exercise and food library",
  templates: "Templates",
  plans: "Client plans",
  onboarding: "Client onboarding",
  client_messaging: "Client messages",
};

const LEVEL_LABEL: Record<McpCapabilityLevel, string> = {
  off: "off",
  read: "look",
  draft: "drafts",
  write: "full",
};

function describeAccess(capabilities: McpCapabilities): {
  summary: string;
  areas: Array<{ area: string; access: string }>;
} {
  const areas = MCP_CAPABILITY_IDS.map((id) => ({
    area: AREA_LABEL[id],
    access: LEVEL_LABEL[capabilities[id]],
  }));
  const on = areas.filter((a) => a.access !== "off");
  const summary =
    on.length === 0
      ? "nothing"
      : on.every((a) => a.access === "look")
        ? "look only"
        : on.map((a) => `${a.area}: ${a.access}`).join("; ");
  return { summary, areas };
}

export const whoami = defineTool({
  name: "whoami",
  title: "Who is connected",
  description:
    "Shows which trainer this connection belongs to, what areas it may use, and the trainer's current date and time. Good first call to check the connection works.",
  input: {},
  access: "read",
  run: async ({ caller }) => {
    const { summary, areas } = describeAccess(caller.token.capabilities);
    return {
      trainerFirstName: shortClientName(
        { trainerSetName: null, profileName: caller.trainerDisplayName },
        "Coach",
      ),
      connectionName: caller.token.name,
      access: summary,
      areas,
      writesEnabled: caller.writesEnabled,
      now: formatDayTime(nowIso(), caller.actor.timezone),
      timezone: caller.actor.timezone,
    };
  },
});
