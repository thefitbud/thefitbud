import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { coachingRelationships } from "../db/schema";

/**
 * The latest day each of a trainer's clients logged something themselves: a
 * workout, a meal (a recorded skip counts) or a submitted check-in, as the
 * record's civil `local_date`. Entries the coach made for them do not count.
 * One statement for all of the trainer's relationships, so it batches and has
 * no id list to chunk.
 */
export function lastLoggedOnQuery(db: Db, trainerUserId: string) {
  // Spelled out: drizzle drops table names from columns in a one-table select,
  // which would break the correlation.
  const relationshipId = sql.raw(`"coaching_relationships"."id"`);
  return db
    .select({
      relationshipId: coachingRelationships.id,
      // Scalar max() over '' for "none", turned back into null.
      lastLoggedOn: sql<string | null>`nullif(max(
        coalesce((
          select max(a.local_date) from workout_executions x
          join workout_assignments a on a.id = x.assignment_id
          where x.coaching_relationship_id = ${relationshipId} and x.logged_by_role = 'trainee'
        ), ''),
        coalesce((
          select max(coalesce(m.local_date, a.local_date)) from meal_compliance m
          join meal_assignments a on a.id = m.assignment_id
          where m.coaching_relationship_id = ${relationshipId} and m.logged_by_role = 'trainee'
        ), ''),
        coalesce((
          select max(c.local_date) from checkins c
          where c.coaching_relationship_id = ${relationshipId} and c.record_status = 'submitted'
        ), '')
      ), '')`.as("last_logged_on"),
    })
    .from(coachingRelationships)
    .where(eq(coachingRelationships.trainerUserId, trainerUserId));
}
