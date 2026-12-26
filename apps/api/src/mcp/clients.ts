import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { coachingRelationships, traineeProfiles, users } from "../db/schema.js";
import { clientNames } from "./pii.js";

/** One of the token's trainer's own clients. */
export type McpClient = {
  relationshipId: string;
  name: string;
  timezone: string;
  ended: boolean;
};

export type McpClientRoster = ReadonlyMap<string, McpClient>;

/**
 * Every client this trainer owns, in one query. It answers both questions a tool
 * has before it does anything: is this the trainer's client (D-AIMCP-15), and
 * what do we call them so two people are not mixed up (D-AIMCP-16).
 */
export async function loadClientRoster(db: Db, trainerUserId: string): Promise<McpClientRoster> {
  const rows = await db
    .select({
      relationshipId: coachingRelationships.id,
      status: coachingRelationships.status,
      trainerSetName: coachingRelationships.clientDisplayName,
      profileName: traineeProfiles.displayName,
      timezone: users.timezone,
    })
    .from(coachingRelationships)
    .innerJoin(users, eq(users.id, coachingRelationships.traineeUserId))
    .leftJoin(traineeProfiles, eq(traineeProfiles.userId, coachingRelationships.traineeUserId))
    .where(eq(coachingRelationships.trainerUserId, trainerUserId))
    // Steady, so "Priya S. (1)" is the same person in every answer.
    .orderBy(asc(coachingRelationships.createdAt), asc(coachingRelationships.id));
  const names = clientNames(new Map(rows.map((row) => [row.relationshipId, row])));
  return new Map(
    rows.map((row) => [
      row.relationshipId,
      {
        relationshipId: row.relationshipId,
        name: names.get(row.relationshipId)!,
        timezone: row.timezone,
        ended: row.status === "ended",
      },
    ]),
  );
}
