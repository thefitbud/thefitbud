import { nowIso } from "../../lib/crypto.js";
import { shortClientName } from "../pii.js";
import { formatDayTime } from "../time.js";
import { defineTool } from "../tool.js";

export const whoami = defineTool({
  name: "whoami",
  title: "Who is connected",
  description:
    "Shows which trainer this connection belongs to, what it may do, and the trainer's current date and time. Good first call to check the connection works.",
  input: {},
  access: "read",
  run: async ({ caller }) => ({
    trainerFirstName: shortClientName(
      { trainerSetName: null, profileName: caller.trainerDisplayName },
      "Coach",
    ),
    connectionName: caller.token.name,
    access: caller.token.scopes === "read_write" ? "read and notes" : "read only",
    now: formatDayTime(nowIso(), caller.actor.timezone),
    timezone: caller.actor.timezone,
  }),
});
