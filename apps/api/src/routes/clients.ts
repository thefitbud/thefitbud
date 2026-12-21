import { z } from "zod";
import { Hono } from "hono";
import {
  adherenceStateSchema,
  clientDirectoryListResponseSchema,
  onboardingStatusSchema,
} from "@fitbud/contracts";
import { createDb } from "../db/client";
import { loadClientDirectory } from "../domain/directory";
import { nowIso } from "../lib/crypto";
import { decodeCursor } from "../lib/cursor";
import { fail, ok } from "../lib/envelope";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth";
import { cursorParameter, limitParameter, operation } from "../openapi/document";
import type { Env, Variables } from "../types";

export const clientRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

const repeatable = <T extends z.ZodTypeAny>(schema: T) =>
  z.array(schema).optional();

clientRoutes.get(
  "/",
  operation({
    tag: "Clients",
    summary: "Lists the trainer's clients and pending invitations.",
    description:
      "Trainer-only directory. Pending invitations are included. Accepted, expired, and revoked invitations are not separate rows. Filters run before paging. This read does not publish plans.",
    roles: ["trainer"],
    parameters: [
      {
        name: "q",
        in: "query",
        required: false,
        description:
          "Case-insensitive search on display name, email, short goal or current plan title.",
        schema: { type: "string" },
      },
      {
        name: "status",
        in: "query",
        required: false,
        description:
          "Repeatable derived client lifecycle filter. Repeat the parameter to match any listed status.",
        schema: {
          type: "string",
          enum: [
            "invited",
            "onboarding_pending",
            "onboarding_submitted",
            "coaching_ready",
            "active",
            "ended",
          ],
        },
      },
      {
        name: "adherenceState",
        in: "query",
        required: false,
        description:
          "Repeatable adherence filter. Repeat the parameter to match any listed state.",
        schema: {
          type: "string",
          enum: [
            "on_track",
            "needs_attention",
            "no_recent_data",
            "not_available",
          ],
        },
      },
      {
        name: "goal",
        in: "query",
        required: false,
        description:
          "Repeatable exact match against the active configuration short goal.",
        schema: { type: "string" },
      },
      {
        name: "renewal",
        in: "query",
        required: false,
        description:
          "Repeatable renewal filter: upcoming, due, or expired (also accepts overdue as due).",
        schema: {
          type: "string",
          enum: ["upcoming", "due", "expired", "overdue", "none"],
        },
      },
      {
        name: "updates",
        in: "query",
        required: false,
        description:
          "Set to 1 to keep only clients with an open item for the trainer or a submitted check-in waiting for review.",
        schema: { type: "string", enum: ["1"] },
      },
      {
        name: "paused",
        in: "query",
        required: false,
        description: "Set to 1 to keep only paused clients.",
        schema: { type: "string", enum: ["1"] },
      },
      {
        name: "sort",
        in: "query",
        required: false,
        description:
          "name (A to Z) or checkin (next check-in date, soonest first, none last). Without it the most recently changed come first.",
        schema: { type: "string", enum: ["name", "checkin"] },
      },
      limitParameter({ defaultValue: 30, maximum: 50 }),
      cursorParameter(),
    ],
    response: clientDirectoryListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const statusParsed = repeatable(onboardingStatusSchema).safeParse(
      c.req.queries("status"),
    );
    const adherenceParsed = repeatable(adherenceStateSchema).safeParse(
      c.req.queries("adherenceState"),
    );
    const goalParsed = repeatable(z.string().trim().min(1).max(120)).safeParse(
      c.req.queries("goal"),
    );
    const renewalSchema = z.enum(["upcoming", "due", "expired", "overdue", "none"]);
    const renewalParsed = repeatable(renewalSchema).safeParse(
      c.req.queries("renewal"),
    );
    if (
      !statusParsed.success ||
      !adherenceParsed.success ||
      !goalParsed.success ||
      !renewalParsed.success
    ) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid client directory filter.",
      );
    }

    const sortParam = c.req.query("sort");
    if (sortParam !== undefined && sortParam !== "name" && sortParam !== "checkin") {
      return fail(c, 400, "INVALID_REQUEST", "Invalid client directory sort.");
    }
    const updatesParam = c.req.query("updates");
    if (updatesParam !== undefined && updatesParam !== "1") {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid client directory filter.",
      );
    }

    const pausedParam = c.req.query("paused");
    if (pausedParam !== undefined && pausedParam !== "1") {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid client directory filter.",
      );
    }

    const q = c.req.query("q")?.trim();
    const limitParam = c.req.query("limit");
    const limit = Math.min(
      Math.max(Number.parseInt(limitParam ?? "30", 10) || 30, 1),
      50,
    );
    const cursorParam = c.req.query("cursor");
    const cursor = cursorParam ? decodeCursor(cursorParam) : null;
    if (cursorParam && !cursor) {
      return fail(c, 400, "INVALID_CURSOR", "Cursor is not valid.");
    }

    const renewal = renewalParsed.data?.map((value) => {
      // Accept legacy "overdue" query alias as expired (Home/core vocabulary).
      if (value === "overdue") return "expired" as const;
      if (value === "none") return "none" as const;
      return value;
    });

    const db = createDb(c.env.DB);
    const page = await loadClientDirectory(db, {
      trainerUserId: actor.userId,
      nowIso: nowIso(),
      q: q || undefined,
      status: statusParsed.data,
      adherenceState: adherenceParsed.data,
      goal: goalParsed.data,
      renewal,
      ...(updatesParam === "1" ? { updates: true } : {}),
      ...(pausedParam === "1" ? { paused: true } : {}),
      ...(sortParam ? { sort: sortParam } : {}),
      cursor,
      limit,
    });
    return ok(c, page);
  },
);
