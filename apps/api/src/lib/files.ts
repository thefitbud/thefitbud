import { sha256Hex } from "./crypto";

const DEFAULT_TEST_SIGNING_SECRET = "fitbud-local-file-signing-secret";

export function fileSigningSecret(
  envSecret: string | undefined,
  environment?: string,
): string {
  if (envSecret && envSecret.length > 0) {
    return envSecret;
  }
  if (environment === "local") {
    return DEFAULT_TEST_SIGNING_SECRET;
  }
  throw new Error("MEDIA_SIGNING_SECRET is required outside local environments.");
}

export async function signFileAccessToken(input: {
  mediaAssetId: string;
  expiresAtUnix: number;
  secret: string;
}): Promise<string> {
  return sha256Hex(
    `${input.mediaAssetId}:${input.expiresAtUnix}:${input.secret}`,
  );
}

/**
 * Compares two strings without exiting early on the first differing byte.
 * Lengths are compared first (the expected signature has a fixed length, so
 * that leaks nothing useful), then every byte is XOR-folded.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left[i]! ^ right[i]!;
  }
  return diff === 0;
}

export async function verifyFileAccessToken(input: {
  mediaAssetId: string;
  expiresAtUnix: number;
  token: string;
  secret: string;
}): Promise<boolean> {
  if (input.expiresAtUnix * 1000 < Date.now()) return false;
  const expected = await signFileAccessToken({
    mediaAssetId: input.mediaAssetId,
    expiresAtUnix: input.expiresAtUnix,
    secret: input.secret,
  });
  return constantTimeEqual(expected, input.token);
}

export function buildObjectKey(input: {
  coachingRelationshipId: string;
  mediaAssetId: string;
  mediaType: string;
}): string {
  // Internal storage only — never used as an authorization credential.
  return `relationships/${input.coachingRelationshipId}/${input.mediaType}/${input.mediaAssetId}`;
}

export const UPLOAD_TARGET_TTL_MS = 15 * 60 * 1000;
export const DOWNLOAD_TARGET_TTL_MS = 5 * 60 * 1000;
export const MAX_UPLOAD_BYTES = 10_000_000;
