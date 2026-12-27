import type { BulkResolveExceptionsResponse, Checkin, Exception, TrainerNote } from "@fitbud/contracts";
import { eq } from "drizzle-orm";
import { z } from "zod4";
import { checkins, trainerNotes } from "../../db/schema.js";
import type { McpClient } from "../clients.js";
import { McpRestError } from "../dispatch.js";
import { CLIENT_NOT_FOUND, CONFIRM_REQUIRED, defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { derivedKey, isRepeat } from "./derived-key.js";
import { clientRef, confirmTrue, itemStatus, relationshipId, writableClient } from "./shared.js";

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

type LoadedItem = { item: Exception; client: McpClient };

/** Every item is read and its client checked before the first write, so a refusal changes nothing. */
async function loadItems(ctx: McpToolContext, ids: readonly string[]): Promise<LoadedItem[]> {
  const loaded: LoadedItem[] = [];
  for (const id of new Set(ids.map((value) => value.toLowerCase()))) {
    const item = await ctx.rest.get<Exception>(`/exceptions/${id}`);
    loaded.push({ item, client: await writableClient(ctx, item.coachingRelationshipId) });
  }
  return loaded;
}

async function acknowledgeItem(ctx: McpToolContext, item: Exception): Promise<Exception> {
  return ctx.rest.post<Exception>(
    `/exceptions/${item.id}/acknowledge`,
    {},
    await derivedKey(ctx, "acknowledge_exceptions", [item.id, item.updatedAt]),
  );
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
    for (const { item, client } of await loadItems(ctx, args.exceptionIds)) {
      const row = { client: clientRef(client), exceptionId: item.id };
      if (item.status !== "active") {
        const result = item.status === "resolved" ? "already resolved" : "already noted";
        items.push({ ...row, status: itemStatus(item.status), result });
        continue;
      }
      const noted = await acknowledgeItem(ctx, item);
      items.push({ ...row, status: itemStatus(noted.status), result: "noted" });
    }
    return { items };
  },
});

const SKIP_REASONS = {
  not_found: "not found for this client",
  incompatible_type: "this kind of item is resolved one at a time",
  already_resolved: "already resolved",
} as const;

export const resolveExceptions = defineTool({
  name: "resolve_exceptions",
  title: "Resolve open items",
  description:
    "Resolves items the trainer asked to close, for one client. confirm must be true. One id: any kind of item; it is noted first if needed. 2–20 ids: needs outcome, and only missed or skipped workouts and meals, late meal logs and overdue check-ins are closed; other kinds come back as skipped. Cannot be undone from here.",
  input: {
    exceptionIds: z.array(z.guid()).min(1).max(20),
    note: z.string().trim().max(2000).nullable().optional(),
    outcome: z.enum(["talked", "plan_adjusted", "no_action", "other"]).optional().describe("Required for two or more ids."),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const loaded = await loadItems(ctx, args.exceptionIds);
    const { client, item } = loaded[0]!;
    if (loaded.some((other) => other.client.relationshipId !== client.relationshipId)) {
      throw new McpToolError("Nothing was changed. Resolve items for one client at a time.", "denied");
    }

    if (loaded.length > 1) {
      if (!args.outcome) throw new McpToolError("Nothing was changed. Resolving several items needs an outcome.");
      const ids = loaded.map((entry) => entry.item.id).sort();
      const done = await ctx.rest.post<BulkResolveExceptionsResponse>(
        "/exceptions/bulk/resolve",
        { relationshipId: client.relationshipId, exceptionIds: ids, note: args.note, outcome: args.outcome },
        // `updatedAt` moves on resolve and undo, so a repeat reports the items as they are now.
        await derivedKey(ctx, "resolve_exceptions", [
          ids,
          loaded.map((entry) => entry.item.updatedAt).sort(),
          args.outcome,
          args.note ?? null,
        ]),
      );
      return {
        client: clientRef(client),
        resolvedCount: done.resolvedCount,
        skippedCount: done.skippedCount,
        items: done.items.map((row) =>
          row.status === "resolved"
            ? { exceptionId: row.id, result: "resolved" }
            : { exceptionId: row.id, result: "not changed", reason: SKIP_REASONS[row.reason] },
        ),
      };
    }

    if (item.status === "resolved") {
      return { client: clientRef(client), items: [{ exceptionId: item.id, result: "already resolved" }] };
    }
    // REST resolves a single item only once it is noted (D-AIMCPV2-10).
    if (item.status === "active") await acknowledgeItem(ctx, item);
    const resolved = await ctx.rest.post<Exception>(
      `/exceptions/${item.id}/resolve`,
      { note: args.note, outcome: args.outcome },
      await derivedKey(ctx, "resolve_exceptions", [item.id, item.updatedAt, args.outcome ?? null, args.note ?? null]),
    );
    return {
      client: clientRef(client),
      resolvedCount: 1,
      skippedCount: 0,
      items: [{ exceptionId: resolved.id, result: "resolved" }],
    };
  },
});

export const reviewCheckin = defineTool({
  name: "review_checkin",
  title: "Record a check-in review",
  description:
    "Records the trainer's review of a submitted check-in, once. confirm must be true. The client is told it was reviewed and sees the outcome. privateNote is saved for the trainer only; the client never sees it.",
  input: {
    checkinId: z.guid(),
    outcome: z.enum(["acknowledged", "needs_follow_up", "adjust_coaching"]),
    privateNote: z.string().trim().min(1).max(2000).optional(),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "exceptions_reviews",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const checkinId = args.checkinId.toLowerCase();
    const [row] = await ctx.db
      .select({ relationshipId: checkins.coachingRelationshipId })
      .from(checkins)
      .where(eq(checkins.id, checkinId))
      .limit(1);
    if (!row) throw new McpToolError(CLIENT_NOT_FOUND, "denied");
    const client = await writableClient(ctx, row.relationshipId);
    const reviewed = await ctx.rest.post<Checkin>(
      `/checkins/${checkinId}/review`,
      { outcome: args.outcome },
      await derivedKey(ctx, "review_checkin", [checkinId, args.outcome]),
    );
    // The client can read a review's own notes in their app, so the words go in a private note instead.
    if (args.privateNote) {
      await ctx.rest.post<TrainerNote>(
        `/checkins/relationships/${client.relationshipId}/notes`,
        { body: args.privateNote, visibility: "private", checkinId },
        await derivedKey(ctx, "review_checkin.note", [checkinId, args.privateNote]),
      );
    }
    const repeat = reviewed.review !== null && isRepeat(ctx, reviewed.review.createdAt);
    return {
      client: clientRef(client),
      checkinId: reviewed.id,
      outcome: args.outcome.replaceAll("_", " "),
      result: `${repeat ? "This review was already saved today." : "Review saved. The client was told."}${args.privateNote ? " Your note stays private to you." : ""}`,
    };
  },
});
