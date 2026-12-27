import { labelFor } from "@fitbud/core";
import type { ExceptionStatus } from "@fitbud/contracts";
import { z } from "zod4";
import type { McpClient } from "../clients.js";

/** Arguments several tools share, described once for the AI app. */
export const relationshipId = z
  .guid()
  .describe("The client's relationshipId, from list_clients or list_needs_you.");

export const localDate = z.iso.date();

export const cursor = z
  .string()
  .min(1)
  .max(600)
  .optional()
  .describe("nextCursor from the previous page. Leave out for the first page.");

export const pageLimit = (fallback: number) =>
  z.number().int().min(1).max(50).default(fallback).describe(`How many to return, up to 50. Default ${fallback}.`);

/** Compact vs full payloads (D-AIMCPV2-17). Default summary. */
export const detailLevel = z
  .enum(["summary", "full"])
  .default("summary")
  .describe("summary (default) returns ids and short fields; full returns more detail.");

/**
 * Optional so a missing or false value reaches the tool and returns the static
 * CONFIRM_REQUIRED sentence (D-AIMCPV2-19) instead of a schema refusal.
 */
export const confirmTrue = z
  .boolean()
  .optional()
  .describe("Must be true after the trainer agrees to the exact action. Missing confirm writes nothing.");

/** Who a payload is about. The id is what other tools take. */
export function clientRef(client: McpClient) {
  return { relationshipId: client.relationshipId, name: client.name };
}

/** The words the app uses for an item that needs the trainer. */
export function itemStatus(status: ExceptionStatus): "open" | "noted, still open" | "resolved" {
  if (status === "resolved") return "resolved";
  return status === "acknowledged" ? "noted, still open" : "open";
}

/** `details` is free-form JSON; only the day it is about may leave. */
export function detailsDate(details: Record<string, unknown> | null | undefined): string | null {
  const value = details?.localDate;
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/** "3 days", "41 hours", "20 minutes": how long something has been waiting. */
export function waitingFor(minutes: number): string {
  const [count, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 48 * 60
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / (24 * 60)), "day"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

export const label = labelFor;

/** Reads as many rows as asked and says when there are more, for unpaged REST lists. */
export function firstRows<T>(rows: readonly T[], limit: number): { rows: readonly T[]; more: boolean } {
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}
