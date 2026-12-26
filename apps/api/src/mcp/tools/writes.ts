import type { Exception, Intervention, TrainerNote } from "@fitbud/contracts";
import { eq } from "drizzle-orm";
import { z } from "zod4";
import { trainerNotes } from "../../db/schema.js";
import { sha256Hex } from "../../lib/crypto.js";
import { McpRestError } from "../dispatch.js";
import { defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { clientRef, itemStatus, relationshipId } from "./shared.js";

/**
 * AI-MCP-8: the only three things an AI connection can save (D-AIMCP-6). All of
 * them stay with the trainer: nothing here reaches a client, and nothing closes,
 * edits or deletes anything.
 */

/**
 * AI apps retry without an Idempotency-Key, so the key is what was asked: the
 * same words for the same client on the same day are one record (D-AIMCP-19).
 */
async function derivedKey(ctx: McpToolContext, tool: string, parts: unknown[]): Promise<string> {
  const day = ctx.startedAt.slice(0, 10);
  return `mcp:${await sha256Hex(JSON.stringify([ctx.caller.token.id, tool, day, ...parts]))}`;
}

/** A record older than this call was already there, so this was a repeat. */
const isRepeat = (ctx: McpToolContext, createdAt: string) => createdAt < ctx.startedAt;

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

export const recordInterventionNote = defineTool({
  name: "record_intervention_note",
  title: "Record what the trainer did",
  description:
    "Records an action the trainer took for one client, such as \"Called about the missed sessions, moving Friday to Saturday\", next to the open item it was about. The client can't see it and the item stays open. list_client_interventions reads it back, but FitBud's screens do not show it: use create_private_note for anything the trainer wants to read in FitBud. Show the trainer the exact text and get their agreement first.",
  input: {
    relationshipId,
    summary: z.string().trim().min(1).max(500).describe("What the trainer did, exactly as they agreed it."),
    exceptionId: z.guid().optional().describe("The open item this was about, if any."),
  },
  access: "write",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const exceptionId = args.exceptionId ?? null;
    const saved = await ctx.rest
      .post<Intervention>(
        `/exceptions/relationships/${client.relationshipId}/interventions`,
        { kind: "note", summary: args.summary, exceptionId },
        await derivedKey(ctx, "record_intervention_note", [client.relationshipId, args.summary, exceptionId]),
      )
      .catch(linkNotFound("EXCEPTION_NOT_FOUND", "Nothing was saved. That item was not found for this client."));
    return {
      client: clientRef(client),
      interventionId: saved.id,
      result: isRepeat(ctx, saved.createdAt)
        ? "This was already recorded today. Nothing new was added."
        : "Recorded. You can read it back here; FitBud's screens do not show it. The client can't see it.",
    };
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
