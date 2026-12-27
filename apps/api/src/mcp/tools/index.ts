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
import { searchLibrary, upsertLibraryItems } from "./libraries.js";
import { answerCoachAsk, sendClientNudge } from "./messaging.js";
import {
  activateClientCoaching,
  inviteClient,
  listInvitations,
  reviewOnboarding,
} from "./onboarding.js";
import { draftClientPlan, editPlanDraft, getClientPlan, publishClientPlan } from "./plans.js";
import { getTemplates, saveTemplate } from "./templates.js";
import { whoami } from "./whoami.js";
import {
  acknowledgeException,
  acknowledgeExceptions,
  createPrivateNote,
  resolveExceptions,
  reviewCheckin,
} from "./writes.js";

/**
 * Everything an AI connection can do. tools/list filters by the token's grants
 * and trainer_mcp_writes (D-AIMCPV2-4). Aliases keep v1 names working.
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
  getClientPlan,
  getActivePlans,
  getOnboardingSummary,
  listClientNotes,
  searchLibrary,
  getTemplates,
  listInvitations,
  createPrivateNote,
  acknowledgeException,
  acknowledgeExceptions,
  resolveExceptions,
  reviewCheckin,
  upsertLibraryItems,
  saveTemplate,
  draftClientPlan,
  editPlanDraft,
  publishClientPlan,
  inviteClient,
  reviewOnboarding,
  activateClientCoaching,
  answerCoachAsk,
  sendClientNudge,
];
