import type { McpToolDefinition } from "../tool.js";
import { listClientExceptions, listClientInterventions, listCoachAsks, listNeedsYou } from "./attention.js";
import {
  getClientResponsiveness,
  getClientWeek,
  getClientWorkspace,
  listActivityFeed,
  listClientActivity,
  listClientHistory,
  listClients,
} from "./clients.js";
import {
  getActivePlans,
  getCheckinReviewContext,
  getClientProgress,
  getOnboardingSummary,
  listCheckinInbox,
  listClientCheckins,
  listClientNotes,
} from "./coaching.js";
import { whoami } from "./whoami.js";
import { acknowledgeException, createPrivateNote, recordInterventionNote } from "./writes.js";

/**
 * Everything an AI connection can do, in the order AI apps list it. There is no
 * tool that resolves an item, shares a note, messages a client, answers a client's
 * question, or changes a plan, payment or client status (D-AIMCP-5, D-AIMCP-6).
 */
export const MCP_TOOLS: readonly McpToolDefinition[] = [
  whoami,
  listNeedsYou,
  listClients,
  getClientWorkspace,
  getClientWeek,
  listClientActivity,
  listActivityFeed,
  listClientHistory,
  getClientResponsiveness,
  listClientExceptions,
  listClientInterventions,
  listCoachAsks,
  listCheckinInbox,
  listClientCheckins,
  getCheckinReviewContext,
  getClientProgress,
  getActivePlans,
  getOnboardingSummary,
  listClientNotes,
  createPrivateNote,
  recordInterventionNote,
  acknowledgeException,
];
