import type {
  ActivateConfigurationRequest,
  CoachingConfiguration,
  ConfigurationSectionId,
  CreateOnboardingReviewResponse,
  CreateInvitationResponse,
  Invitation,
  SaveConfigurationDraftRequest,
} from "@fitbud/contracts";
import { and, eq } from "drizzle-orm";
import { z } from "zod4";
import { clientInvitations } from "../../db/schema.js";
import { McpRestError } from "../dispatch.js";
import { consumeMcpRateLimit } from "../rate-limit.js";
import { dayOfOrNull } from "../time.js";
import { CONFIRM_REQUIRED, defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { derivedKey, onceToday } from "./derived-key.js";
import { clientRef, confirmTrue, cursor, label, pageLimit, relationshipId, writableClient } from "./shared.js";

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

function invitationPublic(item: Invitation, timezone: string) {
  return {
    invitationId: item.id,
    displayName: item.recipientDisplayName,
    status: item.status,
    expiresOn: dayOfOrNull(item.expiresAt, timezone),
    onboardingStatus: item.onboardingStatus,
    relationshipId: item.coachingRelationshipId,
  };
}

export const listInvitations = defineTool({
  name: "list_invitations",
  title: "Client invitations",
  description:
    "Lists the invitations the trainer has sent, newest first, whatever their status: id, display name, status and expiry. Email addresses, phone numbers and invite tokens are never included.",
  input: {
    limit: pageLimit(15),
    cursor,
  },
  access: "read",
  capability: "onboarding",
  run: async ({ rest, caller }, args) => {
    const page = await rest.get<InvitationList>("/invitations", {
      limit: args.limit,
      cursor: args.cursor,
    });
    return {
      invitations: page.items.map((item) => invitationPublic(item, caller.actor.timezone)),
      nextCursor: page.nextCursor,
    };
  },
});

type InviteRef = { invitationId: string; inviteUrl: string };
type InviteResult = { invitation: Invitation; inviteUrl: string };

const ownInvitation = async (ctx: McpToolContext, invitationId: string) => {
  const [row] = await ctx.db
    .select({ status: clientInvitations.status, emailSentAt: clientInvitations.emailSentAt })
    .from(clientInvitations)
    .where(
      and(
        eq(clientInvitations.id, invitationId.toLowerCase()),
        eq(clientInvitations.trainerUserId, ctx.caller.actor.userId),
      ),
    )
    .limit(1);
  return row;
};

async function takeInviteSlot(ctx: McpToolContext): Promise<void> {
  const trainerUserId = ctx.caller.actor.userId;
  const rate = await consumeMcpRateLimit(ctx.db, { trainerUserId, buckets: mcpInviteBuckets(trainerUserId) });
  if (rate.allowed) return;
  throw new McpToolError(
    "Nothing was sent. You have invited several people in the last hour. Try again later.",
    "denied",
  );
}

export const inviteClient = defineTool({
  name: "invite_client",
  title: "Invite a client by email",
  description:
    "Invites a new client: FitBud emails them the invite, as Add client in the app does. Or pass invitationId to replace a pending invite with a new link; that sends no email and the old link stops working. confirm must be true. At most 10 an hour. Returns inviteUrl; never the email or phone number. Show the trainer the email and name first.",
  input: {
    email: z.string().email().max(320).optional().describe("Required for a new invite."),
    displayName: z.string().trim().min(1).max(120).optional(),
    whatsapp: z.string().trim().min(8).max(20).optional(),
    sendEmail: z
      .boolean()
      .default(true)
      .describe("Pass false only when the trainer will share the link themselves."),
    expiresInDays: z.number().int().min(1).max(30).optional(),
    onboardingFormTemplateId: z.guid().optional(),
    invitationId: z.guid().optional().describe("A pending invite from list_invitations, to replace it."),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "onboarding",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const email = args.email?.trim().toLowerCase();
    if (!email === !args.invitationId) {
      throw new McpToolError("Nothing was sent. Pass an email for a new invite, or invitationId to replace one.");
    }

    const { value, repeat } = await onceToday<InviteRef, InviteResult>(
      ctx,
      "invite_client",
      [args.invitationId ?? null, email ?? null],
      {
        stored: async (ref) => {
          const row = await ownInvitation(ctx, ref.invitationId);
          if (row?.status === "accepted") {
            throw new McpToolError("Nothing was sent. This person already accepted the invite.", "denied");
          }
          if (row?.status !== "pending") return null;
          const invitation = await ctx.rest.get<Invitation>(`/invitations/${ref.invitationId}`);
          return { invitation, inviteUrl: ref.inviteUrl };
        },
        run: async (key) => {
          if (args.invitationId) {
            // REST would reissue any invite, even one the client already accepted.
            const row = await ownInvitation(ctx, args.invitationId);
            if (!row) throw new McpToolError("Invitation not found.", "denied");
            if (row.status !== "pending" && row.status !== "expired") {
              throw new McpToolError("Nothing was changed. Only a pending or expired invite can be replaced.", "denied");
            }
          }
          await takeInviteSlot(ctx);
          const saved = args.invitationId
            ? await ctx.rest.post<CreateInvitationResponse>(`/invitations/${args.invitationId}/reissue`, {}, key)
            : await ctx.rest.post<CreateInvitationResponse>(
                "/invitations",
                {
                  recipientEmail: email,
                  recipientDisplayName: args.displayName,
                  recipientWhatsapp: args.whatsapp,
                  sendEmail: args.sendEmail,
                  expiresInDays: args.expiresInDays,
                  onboardingFormTemplateId: args.onboardingFormTemplateId,
                },
                key,
              );
          return { ref: { invitationId: saved.id, inviteUrl: saved.inviteUrl }, value: { invitation: saved, inviteUrl: saved.inviteUrl } };
        },
      },
    );
    // REST answers the same way when the email could not be delivered.
    const emailSent = Boolean((await ownInvitation(ctx, value.invitation.id))?.emailSentAt);
    const result = repeat
      ? "This invite was already made today. Nothing new was sent."
      : args.invitationId
        ? "New invite link made. The old link no longer works. No email was sent; share the link."
        : emailSent
          ? "Invite email sent."
          : args.sendEmail
            ? "Invite made, but the email could not be sent. Share the link instead."
            : "Invite made. No email was sent; share the link.";
    return {
      invitation: invitationPublic(value.invitation, ctx.caller.actor.timezone),
      inviteUrl: value.inviteUrl,
      emailSent,
      result,
    };
  },
});

export const reviewOnboarding = defineTool({
  name: "review_onboarding",
  title: "Mark onboarding coaching-ready",
  description:
    "Marks a submitted onboarding form as reviewed, so the client is coaching-ready. confirm must be true. Show the trainer the client's name first.",
  input: {
    relationshipId,
    confirm: confirmTrue,
  },
  access: "write",
  capability: "onboarding",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const client = await writableClient(ctx, args.relationshipId);
    const reviewed = await ctx.rest.post<CreateOnboardingReviewResponse>(
      `/onboarding/relationships/${client.relationshipId}/review`,
      { outcome: "coaching_ready" },
      await derivedKey(ctx, "review_onboarding", [client.relationshipId]),
    );
    return {
      client: clientRef(client),
      status: label("onboarding_status", reviewed.onboardingStatus),
      result:
        reviewed.review.createdAt < ctx.startedAt
          ? "This onboarding was already reviewed. Nothing new was changed."
          : "Marked coaching-ready.",
    };
  },
});

const SECTION_WORDS: Record<ConfigurationSectionId, string> = {
  goal: "goal",
  expectations: "workout and meal expectations",
  checkins: "check-ins",
  tracking: "tracking",
};

export const activateClientCoaching = defineTool({
  name: "activate_client_coaching",
  title: "Save and activate coaching setup",
  description:
    "Saves the coaching setup you pass, then activates it. confirm must be true. A first setup needs goalShort, workout, nutrition, checkin and tracking, each agreed by the trainer: FitBud fills in nothing. If a section is missing it is named and coaching is not activated. Does not create a plan. Show the trainer the whole setup first.",
  input: {
    relationshipId,
    confirm: confirmTrue,
    expectedVersion: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("recordVersion from get_onboarding_summary. Required to change a saved draft."),
    goalShort: z.string().trim().min(1).max(120).optional(),
    goalDescription: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    workout: z
      .object({ sessionsPerWeek: z.number().int().min(1).max(14), completionWindowHours: z.number().int().min(1).max(72) })
      .optional(),
    nutrition: z
      .object({
        mealsPerDay: z.number().int().min(1).max(8),
        confirmationWindowHours: z.number().int().min(1).max(48),
        photoRequirement: z.enum(["none", "selected_meals", "all_meals"]),
      })
      .optional(),
    checkin: z
      .object({
        cadence: z.enum(["weekly", "biweekly", "monthly"]),
        dueWindowHours: z.number().int().min(1).max(168),
      })
      .optional(),
    tracking: z
      .object({ requireBodyWeight: z.boolean(), requireProgressPhotos: z.boolean(), requireSessionRpe: z.boolean() })
      .optional(),
  },
  access: "write",
  capability: "onboarding",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const client = await writableClient(ctx, args.relationshipId);
    const path = `/configurations/relationships/${client.relationshipId}`;
    const { goalShort, goalDescription, notes, workout, nutrition, checkin, tracking } = args;
    const setup = { goalShort, goalDescription, notes, workout, nutrition, checkin, tracking };
    const hasSetup = Object.values(setup).some((value) => value !== undefined);
    const load = () => ctx.rest.get<CoachingConfiguration | null>(path);
    const notActive = (sections: ConfigurationSectionId[], saved: boolean) => ({
      client: clientRef(client),
      status: "not active",
      missingSections: sections.map((section) => SECTION_WORDS[section]),
      result: `Coaching was not activated. ${saved ? "The setup was saved as a draft" : "Nothing was saved"}. Ask the trainer for the missing sections.`,
    });

    const { value } = await onceToday<{ relationshipId: string }, Record<string, unknown>>(
      ctx,
      "activate_client_coaching",
      [client.relationshipId, args.expectedVersion ?? null, setup],
      {
        stored: async () => {
          const current = await load();
          return current?.status === "active"
            ? { client: clientRef(client), status: "active", recordVersion: current.recordVersion, result: "Coaching was already activated. Nothing new was changed." }
            : null;
        },
        run: async (key) => {
          const current = await load();
          if (current?.status === "active" && !hasSetup) {
            return {
              ref: null,
              value: { client: clientRef(client), status: "active", recordVersion: current.recordVersion, result: "Coaching was already active. Nothing was changed." },
            };
          }
          let expectedVersion = args.expectedVersion ?? current?.recordVersion ?? 0;
          if (hasSetup) {
            if (current && args.expectedVersion === undefined) {
              throw new McpToolError("Nothing was changed. Changing a saved setup needs expectedVersion.");
            }
            if (!current) {
              // REST would fill these with its own defaults, which the trainer never agreed to.
              const missing = (
                [
                  ["goal", goalShort],
                  ["expectations", workout && nutrition],
                  ["checkins", checkin],
                  ["tracking", tracking],
                ] as const
              ).flatMap(([section, given]) => (given ? [] : [section]));
              if (missing.length > 0) return { ref: null, value: notActive(missing, false) };
            }
            const body = {
              expectedVersion,
              ...setup,
              // Keeps the check-in form the trainer already chose.
              checkin: checkin && { ...checkin, formVersionId: current?.checkin.formVersionId ?? null },
            } satisfies SaveConfigurationDraftRequest;
            const saved = await ctx.rest.put<CoachingConfiguration>(`${path}/draft`, body);
            if (saved.missingSections.length > 0) return { ref: null, value: notActive(saved.missingSections, true) };
            expectedVersion = saved.recordVersion;
          } else if (current && current.missingSections.length > 0) {
            return { ref: null, value: notActive(current.missingSections, false) };
          }
          const body: ActivateConfigurationRequest = { expectedVersion };
          const activated = await ctx.rest
            .post<CoachingConfiguration>(`${path}/activate`, body, key)
            .catch((error: unknown) => {
              // The draft is saved by now, so "nothing was changed" would be false.
              if (hasSetup && error instanceof McpRestError) return null;
              throw error;
            });
          if (!activated) {
            return {
              ref: null,
              value: {
                client: clientRef(client),
                status: "not active",
                recordVersion: expectedVersion,
                result: "The setup was saved as a draft, but FitBud could not activate it. Try again without the setup fields.",
              },
            };
          }
          return {
            ref: { relationshipId: client.relationshipId },
            value: { client: clientRef(client), status: "active", recordVersion: activated.recordVersion, result: "Coaching setup is active." },
          };
        },
      },
    );
    return value;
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
  setup: Pick<CoachingConfiguration, "goalShort" | "workout" | "nutrition" | "tracking"> & {
    checkin: Pick<CoachingConfiguration["checkin"], "cadence" | "dueWindowHours">;
  };
} | null> {
  try {
    const row = await rest.get<CoachingConfiguration | null>(
      `/configurations/relationships/${relationshipIdValue}`,
    );
    if (!row) return null;
    return {
      status: row.status,
      recordVersion: row.recordVersion,
      missingSections: (row.missingSections ?? []).map((section) => SECTION_WORDS[section]),
      setup: {
        goalShort: row.goalShort,
        workout: row.workout,
        nutrition: row.nutrition,
        checkin: { cadence: row.checkin.cadence, dueWindowHours: row.checkin.dueWindowHours },
        tracking: row.tracking,
      },
    };
  } catch (error) {
    if (error instanceof McpRestError && (error.status === 404 || error.code === "CONFIGURATION_NOT_FOUND")) {
      return null;
    }
    throw error;
  }
}
