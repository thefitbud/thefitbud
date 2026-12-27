import type {
  ActivateConfigurationRequest,
  CoachingConfiguration,
  CreateInvitationResponse,
  Invitation,
  SaveConfigurationDraftRequest,
} from "@fitbud/contracts";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { consumeMcpRateLimit } from "../rate-limit.js";
import { formatDay } from "../time.js";
import { CONFIRM_REQUIRED, defineTool, McpToolError } from "../tool.js";
import { derivedKey } from "./derived-key.js";
import { clientRef, confirmTrue, cursor, pageLimit, relationshipId } from "./shared.js";

/** MCP invite creates+reissues: 10 per trainer per hour (D-AIMCPV2-26). */
export const MCP_INVITE_LIMIT_PER_HOUR = 10;

export function mcpInviteBuckets(trainerUserId: string) {
  return [
    {
      key: `invite:${trainerUserId}`,
      limit: MCP_INVITE_LIMIT_PER_HOUR,
      windowMs: 60 * 60_000,
    },
  ];
}

type InvitationList = { items: Invitation[]; nextCursor: string | null };

function invitationPublic(item: Invitation) {
  return {
    invitationId: item.id,
    displayName: item.recipientDisplayName,
    status: item.status,
    expiresOn: formatDay(item.expiresAt.slice(0, 10)),
    onboardingStatus: item.onboardingStatus,
    relationshipId: item.coachingRelationshipId,
  };
}

export const listInvitations = defineTool({
  name: "list_invitations",
  title: "Pending client invitations",
  description:
    "Lists invitations the trainer has sent: id, display name, status and expiry. Email addresses, phone numbers and invite tokens are never included.",
  input: {
    status: z.enum(["pending", "accepted", "revoked", "expired"]).optional(),
    limit: pageLimit(15),
    cursor,
  },
  access: "read",
  capability: "onboarding",
  run: async ({ rest }, args) => {
    const page = await rest.get<InvitationList>("/invitations", {
      status: args.status,
      limit: args.limit,
      cursor: args.cursor,
    });
    return {
      invitations: page.items.map(invitationPublic),
      nextCursor: page.nextCursor,
    };
  },
});

export const inviteClient = defineTool({
  name: "invite_client",
  title: "Invite a client by email",
  description:
    "Sends a native FitBud invite email (same as Add client in the app) or reissues a pending invite. confirm must be true. Capped at 10 invites per hour. Returns inviteUrl; never the email, WhatsApp or raw token. Show the trainer the email and name first.",
  input: {
    email: z.string().email().max(320).optional().describe("Required to create. Normalized for idempotency."),
    displayName: z.string().trim().min(1).max(120).optional(),
    whatsapp: z.string().trim().min(8).max(20).optional(),
    sendEmail: z
      .boolean()
      .default(true)
      .describe("Default true (native email). Pass false only when the trainer will share the link themselves."),
    expiresInDays: z.number().int().min(1).max(30).optional(),
    onboardingFormTemplateId: z.guid().optional(),
    invitationId: z.guid().optional().describe("Set to reissue an existing pending invite."),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "onboarding",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const rate = await consumeMcpRateLimit(ctx.db, {
      trainerUserId: ctx.caller.actor.userId,
      buckets: mcpInviteBuckets(ctx.caller.actor.userId),
    });
    if (!rate.allowed) {
      throw new McpToolError(
        "Nothing was sent. You have invited several people in the last hour. Try again later.",
        "denied",
      );
    }

    if (args.invitationId) {
      const key = await derivedKey(ctx, "invite_client", ["reissue", args.invitationId]);
      const saved = await ctx.rest.post<CreateInvitationResponse>(
        `/invitations/${args.invitationId}/reissue`,
        {},
        key,
      );
      return {
        invitation: invitationPublic(saved),
        inviteUrl: saved.inviteUrl,
        emailSent: false,
        result: "New invite link created. FitBud does not resend email on reissue; share the link if needed.",
      };
    }

    if (!args.email) throw new McpToolError("Create needs an email, or pass invitationId to reissue.");
    const normalized = args.email.trim().toLowerCase();
    const key = await derivedKey(ctx, "invite_client", ["create", normalized]);
    const saved = await ctx.rest
      .post<CreateInvitationResponse>(
        "/invitations",
        {
          recipientEmail: normalized,
          recipientDisplayName: args.displayName,
          recipientWhatsapp: args.whatsapp,
          sendEmail: args.sendEmail,
          expiresInDays: args.expiresInDays,
          onboardingFormTemplateId: args.onboardingFormTemplateId,
        },
        key,
      )
      .catch((error: unknown) => {
        if (error instanceof McpRestError && error.code === "INVITE_PENDING") {
          throw new McpToolError(
            "A pending invite already exists for that person. Reissue it if you need a new link.",
            "denied",
          );
        }
        throw error;
      });
    return {
      invitation: invitationPublic(saved),
      inviteUrl: saved.inviteUrl,
      emailSent: args.sendEmail !== false,
      result:
        args.sendEmail === false
          ? "Invite created. Email was not sent; share the link yourself."
          : "Invite email sent the same way as FitBud's Add client form.",
    };
  },
});

export const reviewOnboarding = defineTool({
  name: "review_onboarding",
  title: "Mark onboarding coaching-ready",
  description:
    "Marks a submitted onboarding form as coaching-ready. confirm must be true. Show the trainer the client's name first.",
  input: {
    relationshipId,
    confirm: confirmTrue,
  },
  access: "write",
  capability: "onboarding",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const client = await ctx.client(args.relationshipId);
    const reviewed = await ctx.rest.post<{ status: string }>(
      `/onboarding/relationships/${client.relationshipId}/review`,
      { outcome: "coaching_ready" },
      await derivedKey(ctx, "review_onboarding", [client.relationshipId]),
    );
    return {
      client: clientRef(client),
      status: reviewed.status,
      result: "Marked coaching-ready.",
    };
  },
});

export const activateClientCoaching = defineTool({
  name: "activate_client_coaching",
  title: "Save and activate coaching setup",
  description:
    "Optionally saves a coaching-configuration draft, then activates it. confirm must be true. Incomplete sections are returned and nothing goes live. Does not create a plan. Show the trainer the setup first.",
  input: {
    relationshipId,
    confirm: confirmTrue,
    expectedVersion: z.number().int().nonnegative().optional(),
    goalShort: z.string().trim().max(120).optional(),
    goalDescription: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  },
  access: "write",
  capability: "onboarding",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const client = await ctx.client(args.relationshipId);
    const path = `/configurations/relationships/${client.relationshipId}`;
    let expectedVersion = args.expectedVersion;
    const hasDraftFields =
      args.goalShort !== undefined ||
      args.goalDescription !== undefined ||
      args.notes !== undefined;
    if (hasDraftFields) {
      if (expectedVersion === undefined) {
        throw new McpToolError("Saving a draft needs expectedVersion.");
      }
      const body: SaveConfigurationDraftRequest = {
        expectedVersion,
        goalShort: args.goalShort,
        goalDescription: args.goalDescription,
        notes: args.notes,
      };
      const saved = await ctx.rest.put<CoachingConfiguration>(`${path}/draft`, body);
      expectedVersion = saved.recordVersion;
    }
    if (expectedVersion === undefined) {
      const current = await ctx.rest.get<CoachingConfiguration | null>(path);
      if (!current) {
        throw new McpToolError("Nothing was activated. Save a coaching configuration draft first.", "denied");
      }
      expectedVersion = current.recordVersion;
    }
    const activateBody: ActivateConfigurationRequest = { expectedVersion };
    const activated = await ctx.rest.post<CoachingConfiguration>(
      `${path}/activate`,
      activateBody,
      await derivedKey(ctx, "activate_client_coaching", [client.relationshipId, expectedVersion]),
    );
    return {
      client: clientRef(client),
      status: activated.status,
      recordVersion: activated.recordVersion,
      result: "Coaching setup is active.",
    };
  },
});

/** Compact configuration status for get_onboarding_summary. */
export async function configurationStatus(
  rest: { get<T>(path: string): Promise<T> },
  relationshipIdValue: string,
): Promise<{
  status: string;
  recordVersion: number;
  missingSections: string[];
} | null> {
  try {
    const row = await rest.get<CoachingConfiguration | null>(
      `/configurations/relationships/${relationshipIdValue}`,
    );
    if (!row) return null;
    return {
      status: row.status,
      recordVersion: row.recordVersion,
      missingSections: row.missingSections ?? [],
    };
  } catch (error) {
    if (error instanceof McpRestError && (error.status === 404 || error.code === "CONFIGURATION_NOT_FOUND")) {
      return null;
    }
    throw error;
  }
}
