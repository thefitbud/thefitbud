import type { Checkin, Exception, TrainerNote } from "@fitbud/contracts";
import { eq } from "drizzle-orm";
import { z } from "zod4";
import { trainerNotes } from "../../db/schema.js";
import { McpRestError } from "../dispatch.js";
import { CONFIRM_REQUIRED, defineTool, McpToolError } from "../tool.js";
import { derivedKey, isRepeat } from "./derived-key.js";
import { clientRef, confirmTrue, itemStatus, relationshipId } from "./shared.js";

/**
 * AI-MCP-8 / AI-MCP-V2-9: private notes, acknowledge, resolve, check-in review.
 */

/** The client is known to be the trainer's by now, so naming the bad link is safe. */
function linkNotFound(code: string, message: string) {
  return (error: unknown): never => {
    if (error instanceof McpRestError && error.code === code) throw new McpToolError(message);
    throw error;
  };
}

const MAX_RESAVES = 5;

export const createPrivateNote = defineTool({
  name: "create_private_note",
  title: "Save a private note",
  description:
    "Saves a note on one client that only the trainer can see. The client never sees it and is not told. Show the trainer the exact note and get their agreement first. Saving the same note twice in a day keeps one.",
  input: {
    relationshipId,
    note: z.string().trim().min(1).max(4000).describe("The note exactly as the trainer agreed it."),
    checkinId: z.guid().optional().describe("The check-in this note is about, if any."),
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "draft",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const parts: unknown[] = [client.relationshipId, args.note, args.checkinId ?? null];
    // Always private, whatever was asked: the schema has no way to say otherwise.
    const body = { body: args.note, visibility: "private", checkinId: args.checkinId ?? null };
    for (let attempt = 0; attempt < MAX_RESAVES; attempt += 1) {
      const saved = await ctx.rest
        .post<TrainerNote>(
          `/checkins/relationships/${client.relationshipId}/notes`,
          body,
          await derivedKey(ctx, "create_private_note", parts),
        )
        .catch(linkNotFound("CHECKIN_NOT_FOUND", "Nothing was saved. That check-in was not found for this client."));
      const repeat = isRepeat(ctx, saved.createdAt);
      if (repeat) {
        const [still] = await ctx.db
          .select({ id: trainerNotes.id })
          .from(trainerNotes)
          .where(eq(trainerNotes.id, saved.id))
          .limit(1);
        if (!still) {
          // The trainer deleted it since. Saying "already saved" would be false.
          parts.push(saved.id);
          continue;
        }
      }
      return {
        client: clientRef(client),
        noteId: saved.id,
        result: repeat ? "This note was already saved today. Nothing new was added." : "Saved as a private note.",
      };
    }
    throw new McpToolError("Nothing was saved. This note was deleted several times today; add it in FitBud instead.");
  },
});

export const acknowledgeException = defineTool({
  name: "acknowledge_exception",
  title: "Note an item, keep it open",
  description:
    "Marks one open item as noted: the trainer has seen it. This is \"Noted, keep open\" in FitBud. The item stays open and only the trainer can resolve it, in FitBud. Use it only when the trainer says so.",
  input: {
    exceptionId: z.guid().describe("From list_needs_you or list_client_exceptions."),
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "draft",
  run: async (ctx, args) => {
    const path = `/exceptions/${args.exceptionId}`;
    const item = await ctx.rest.get<Exception>(path);
    const client = await ctx.client(item.coachingRelationshipId);
    const reply = (status: Exception["status"], result: string) => ({
      client: clientRef(client),
      exceptionId: item.id,
      what: item.summary,
      status: itemStatus(status),
      result,
    });
    if (item.status === "acknowledged") return reply(item.status, "This item was already noted. It is still open.");
    if (item.status === "resolved") {
      throw new McpToolError("Nothing was changed. This item is already resolved in FitBud.");
    }
    const noted = await ctx.rest.post<Exception>(
      `${path}/acknowledge`,
      {},
      // `updatedAt` moves when the trainer undoes a note, so noting again works.
      await derivedKey(ctx, "acknowledge_exception", [item.id, item.updatedAt]),
    );
    return reply(noted.status, "Noted. The item is still open until the trainer resolves it in FitBud.");
  },
});

async function acknowledgeOne(
  ctx: Parameters<typeof acknowledgeException.run>[0],
  exceptionId: string,
) {
  const path = `/exceptions/${exceptionId}`;
  const item = await ctx.rest.get<Exception>(path);
  const client = await ctx.client(item.coachingRelationshipId);
  if (item.status === "acknowledged") {
    return {
      client: clientRef(client),
      exceptionId: item.id,
      status: itemStatus(item.status),
      result: "already noted",
    };
  }
  if (item.status === "resolved") {
    return {
      client: clientRef(client),
      exceptionId: item.id,
      status: itemStatus(item.status),
      result: "already resolved",
    };
  }
  const noted = await ctx.rest.post<Exception>(
    `${path}/acknowledge`,
    {},
    await derivedKey(ctx, "acknowledge_exceptions", [item.id, item.updatedAt]),
  );
  return {
    client: clientRef(client),
    exceptionId: noted.id,
    status: itemStatus(noted.status),
    result: "noted",
  };
}

export const acknowledgeExceptions = defineTool({
  name: "acknowledge_exceptions",
  title: "Note items, keep them open",
  description:
    "Marks 1–20 open items as noted in one call. Items stay open until resolved. Use only when the trainer says so.",
  input: {
    exceptionIds: z.array(z.guid()).min(1).max(20),
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "draft",
  run: async (ctx, args) => {
    const items = [];
    for (const id of args.exceptionIds) {
      items.push(await acknowledgeOne(ctx, id));
    }
    return { items };
  },
});

const BULK_TYPES = new Set(["missed_workout", "missed_meal", "missed_log"]);

export const resolveExceptions = defineTool({
  name: "resolve_exceptions",
  title: "Resolve open items",
  description:
    "Resolves 1–20 items the trainer asked to close. confirm must be true. For a single item, acknowledges first if needed. Compatible missed-workout / missed-meal / missed-log ids on one client may use bulk resolve. No undo. Nothing auto-resolves.",
  input: {
    exceptionIds: z.array(z.guid()).min(1).max(20),
    note: z.string().trim().max(2000).nullable().optional(),
    outcome: z.enum(["talked", "plan_adjusted", "no_action", "other"]).optional(),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const loaded: Exception[] = [];
    for (const id of args.exceptionIds) {
      loaded.push(await ctx.rest.get<Exception>(`/exceptions/${id}`));
    }
    const relationshipIds = new Set(loaded.map((item) => item.coachingRelationshipId));
    if (relationshipIds.size > 1) {
      throw new McpToolError(
        "Nothing was changed. Resolve items for one client at a time.",
        "denied",
      );
    }
    const client = await ctx.client(loaded[0]!.coachingRelationshipId);
    const allBulk = loaded.every((item) => BULK_TYPES.has(item.type));
    if (allBulk && loaded.length > 1) {
      const result = await ctx.rest.post<{ resolvedIds?: string[]; skippedIds?: string[] }>(
        "/exceptions/bulk/resolve",
        {
          relationshipId: client.relationshipId,
          exceptionIds: loaded.map((item) => item.id),
          note: args.note,
          outcome: args.outcome,
        },
        await derivedKey(ctx, "resolve_exceptions", [
          "bulk",
          client.relationshipId,
          ...loaded.map((item) => item.id).sort(),
        ]),
      );
      return {
        client: clientRef(client),
        resolved: result.resolvedIds ?? loaded.map((item) => item.id),
        skipped: result.skippedIds ?? [],
        result: "Resolved.",
      };
    }
    const items = [];
    for (const item of loaded) {
      if (item.status === "resolved") {
        items.push({ exceptionId: item.id, result: "already resolved" });
        continue;
      }
      // Resolve requires acknowledged (canResolveException). Bulk types skip this
      // only on the multi-id bulk path above, which acknowledges inside REST.
      if (item.status === "active") {
        await ctx.rest.post(
          `/exceptions/${item.id}/acknowledge`,
          {},
          await derivedKey(ctx, "resolve_exceptions", ["ack", item.id, item.updatedAt]),
        );
      }
      const resolved = await ctx.rest.post<Exception>(
        `/exceptions/${item.id}/resolve`,
        { note: args.note, outcome: args.outcome },
        await derivedKey(ctx, "resolve_exceptions", [item.id, args.outcome ?? null, args.note ?? null]),
      );
      items.push({
        exceptionId: resolved.id,
        status: itemStatus(resolved.status),
        result: "resolved",
      });
    }
    return { client: clientRef(client), items };
  },
});

export const reviewCheckin = defineTool({
  name: "review_checkin",
  title: "Record a check-in review",
  description:
    "Records the trainer's review of a submitted check-in. confirm must be true. Notes stay with the trainer and are not shared with the client by this tool.",
  input: {
    checkinId: z.guid(),
    outcome: z.enum(["acknowledged", "needs_follow_up", "adjust_coaching"]),
    notes: z.string().trim().max(2000).nullable().optional(),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const reviewed = await ctx.rest.post<Checkin>(
      `/checkins/${args.checkinId}/review`,
      { outcome: args.outcome, notes: args.notes },
      await derivedKey(ctx, "review_checkin", [args.checkinId, args.outcome, args.notes ?? null]),
    );
    const client = await ctx.client(reviewed.coachingRelationshipId);
    return {
      client: clientRef(client),
      checkinId: reviewed.id,
      outcome: args.outcome,
      result: "Check-in review saved.",
    };
  },
});
