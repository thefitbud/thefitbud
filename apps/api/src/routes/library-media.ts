import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb } from "../db/client";
import { exerciseLibraryMedia } from "../db/schema";
import { fail } from "../lib/envelope";
import {
  fileSigningSecret,
  signFileAccessToken,
  verifyFileAccessToken,
} from "../lib/files";
import { mediaKey } from "../lib/media-key";
import { operation, signedFileParameters } from "../openapi/document";
import { optionalAuthMiddleware } from "../middleware/auth";
import type { Env, Variables } from "../types";

/**
 * Library exercise drawings (Z14-48). Library media is global, so any signed-in user may
 * read it. An `<img>` tag cannot send a bearer token, so the exercise payload carries a
 * signed path (`exp` + `sig`, the same scheme as /files/:id/content) next to the credit.
 * New URLs also carry the storage key (`k`) inside the signed subject (D-TWLAT-11), so a
 * valid signature reads R2 with no D1 query and the response is edge-cached by signed URL.
 * Old id-only URLs and session reads still look the row up in D1.
 */
export const libraryMediaRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

export const LIBRARY_MEDIA_PATH = "/library/exercise-media";
const DAY_SECONDS = 24 * 60 * 60;
const BROWSER_CACHE_CONTROL = "private, max-age=86400, immutable";

/** The Workers edge cache, or null where it does not exist (Node tests, local tooling). */
function edgeCache(): Cache | null {
  const store = (globalThis as { caches?: { default?: Cache } }).caches;
  return store?.default ?? null;
}

const MEDIA_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * The real alphabet of stored drawing keys (for example `library/exercises/chin-up/1.png`):
 * letters, digits, `_`, `.`, `-` and `/` separators. Never `:` (the subject delimiter),
 * `%`, `&`, `?`, whitespace or a leading `/`.
 */
const MEDIA_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_./-]*$/;

export function isValidExerciseMediaId(mediaId: string): boolean {
  return MEDIA_ID_PATTERN.test(mediaId);
}

export function isValidExerciseMediaKey(storageKey: string): boolean {
  return (
    storageKey.length <= 256 &&
    MEDIA_KEY_PATTERN.test(storageKey) &&
    !storageKey.includes("..") &&
    !storageKey.includes("//")
  );
}

/** Domain-separated so a files token can never open a library drawing or the reverse. */
function tokenSubject(mediaId: string, storageKey?: string): string {
  return storageKey === undefined
    ? `exercise-media:${mediaId}`
    : `exercise-media:${mediaId}:${storageKey}`;
}

/**
 * Signed, relative path for one drawing. The expiry is the end of the next UTC day
 * (24 to 48 hours out), so the URL is identical for every request on the same day and the
 * browser can cache the image.
 */
export async function signedExerciseMediaPath(
  env: Pick<Env, "MEDIA_SIGNING_SECRET" | "ENVIRONMENT">,
  mediaId: string,
  storageKey?: string,
  nowMs: number = Date.now(),
): Promise<string> {
  // The subject joins its parts with ":", so both must be validated before signing.
  if (!isValidExerciseMediaId(mediaId)) {
    throw new Error("Invalid exercise media id.");
  }
  if (storageKey !== undefined && !isValidExerciseMediaKey(storageKey)) {
    throw new Error("Invalid exercise media storage key.");
  }
  const exp = (Math.floor(nowMs / 1000 / DAY_SECONDS) + 2) * DAY_SECONDS;
  const sig = await signFileAccessToken({
    mediaAssetId: tokenSubject(mediaId, storageKey),
    expiresAtUnix: exp,
    secret: fileSigningSecret(env.MEDIA_SIGNING_SECRET, env.ENVIRONMENT),
  });
  // D-TWLAT-11: the key rides only inside the signed URL; the signature authorises it.
  const key = storageKey === undefined ? "" : `&k=${encodeURIComponent(storageKey)}`;
  return `${LIBRARY_MEDIA_PATH}/${mediaId}?exp=${exp}&sig=${sig}${key}`;
}

libraryMediaRoutes.get(
  "/:mediaId",
  operation({
    tag: "Libraries",
    summary: "Downloads a library exercise drawing",
    description:
      "Returns the drawing bytes for a library exercise media id. A session or a signed exp and sig query authorizes the read. The body is not a data envelope.",
    parameters: [...signedFileParameters()],
    binaryResponse: true,
    errors: [
      { status: 404, description: "Drawing not found." },
      { status: 503, description: "File storage is not configured." },
    ],
  }),
  optionalAuthMiddleware,
  async (c) => {
    const mediaId = c.req.param("mediaId");
    const exp = c.req.query("exp");
    const sig = c.req.query("sig");
    const signedKey = c.req.query("k");

    // Invalid shapes never reach verification, the edge cache, D1 or R2.
    if (
      !isValidExerciseMediaId(mediaId) ||
      (signedKey !== undefined && !isValidExerciseMediaKey(signedKey))
    ) {
      return fail(c, 404, "LIBRARY_MEDIA_NOT_FOUND", "Drawing not found.");
    }

    let authorized = false;
    if (exp && sig) {
      authorized = await verifyFileAccessToken({
        mediaAssetId: tokenSubject(mediaId, signedKey),
        expiresAtUnix: Number(exp),
        token: sig,
        secret: fileSigningSecret(c.env.MEDIA_SIGNING_SECRET, c.env.ENVIRONMENT),
      });
    } else {
      authorized = Boolean(c.get("actor")?.selectedRole);
    }
    if (!authorized) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const bucket = c.env.MEDIA;
    if (!bucket) {
      return fail(
        c,
        503,
        "MEDIA_BUCKET_UNAVAILABLE",
        "File storage is not configured.",
      );
    }

    // Signed-key path: the signature already vouched for the key, so no D1 read.
    // The edge cache is consulted only here, after the signature and expiry passed.
    const viaSignedKey = Boolean(exp && sig && signedKey !== undefined);
    const edge = viaSignedKey ? edgeCache() : null;
    const cacheKey = edge ? new Request(c.req.url) : null;
    if (edge && cacheKey) {
      const hit = await edge.match(cacheKey);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set("cache-control", BROWSER_CACHE_CONTROL);
        return new Response(hit.body, { headers });
      }
    }

    let storageKey: string;
    if (viaSignedKey) {
      storageKey = signedKey!;
    } else {
      const db = createDb(c.env.DB);
      const rows = await db
        .select({ storageKey: exerciseLibraryMedia.storageKey })
        .from(exerciseLibraryMedia)
        .where(eq(exerciseLibraryMedia.id, mediaId))
        .limit(1);
      const row = rows[0];
      if (!row) {
        return fail(c, 404, "LIBRARY_MEDIA_NOT_FOUND", "Drawing not found.");
      }
      storageKey = row.storageKey;
    }

    let r2Key: string;
    try {
      r2Key = mediaKey(c.env, storageKey);
    } catch {
      return fail(c, 404, "LIBRARY_MEDIA_NOT_FOUND", "Drawing not found.");
    }
    const object = await bucket.get(r2Key);
    if (!object) {
      // Id only: the storage key is never logged.
      console.warn("library media object missing", { mediaId });
      return fail(c, 404, "LIBRARY_MEDIA_NOT_FOUND", "Drawing not found.");
    }

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("cache-control", BROWSER_CACHE_CONTROL);
    if (!edge || !cacheKey) return new Response(object.body, { headers });

    // Drawings are small; buffer once so the edge copy and the reply share the bytes.
    const bytes = await object.arrayBuffer();
    const remaining = Math.min(
      Math.floor(Number(exp) - Date.now() / 1000),
      DAY_SECONDS,
    );
    if (remaining > 0) {
      // The Cache API does not store `private`, so the edge copy is `public` and only
      // ever served after the signature check above.
      const stored = new Headers(headers);
      stored.set("cache-control", `public, max-age=${remaining}`);
      const put = edge.put(cacheKey, new Response(bytes, { headers: stored }));
      try {
        c.executionCtx.waitUntil(put);
      } catch {
        await put;
      }
    }
    return new Response(bytes, { headers });
  },
);
