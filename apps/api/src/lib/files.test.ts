import { describe, expect, it } from "vitest";
import {
  constantTimeEqual,
  signFileAccessToken,
  verifyFileAccessToken,
} from "./files.js";

const secret = "test-signing-secret";
const mediaAssetId = "0b6f3a52-6d0e-4a54-9a43-3f1d2a8e7c11";

async function signedToken(expiresAtUnix: number): Promise<string> {
  return signFileAccessToken({ mediaAssetId, expiresAtUnix, secret });
}

describe("verifyFileAccessToken", () => {
  const future = Math.floor(Date.now() / 1000) + 300;

  it("accepts a valid token", async () => {
    const token = await signedToken(future);
    expect(
      await verifyFileAccessToken({ mediaAssetId, expiresAtUnix: future, token, secret }),
    ).toBe(true);
  });

  it("rejects a token with one changed character", async () => {
    const token = await signedToken(future);
    const tampered = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;
    expect(
      await verifyFileAccessToken({ mediaAssetId, expiresAtUnix: future, token: tampered, secret }),
    ).toBe(false);
  });

  it("rejects shorter and longer tokens", async () => {
    const token = await signedToken(future);
    for (const bad of [token.slice(0, -1), `${token}0`, ""]) {
      expect(
        await verifyFileAccessToken({ mediaAssetId, expiresAtUnix: future, token: bad, secret }),
      ).toBe(false);
    }
  });

  it("rejects an expired token even when the signature matches", async () => {
    const past = Math.floor(Date.now() / 1000) - 10;
    const token = await signedToken(past);
    expect(
      await verifyFileAccessToken({ mediaAssetId, expiresAtUnix: past, token, secret }),
    ).toBe(false);
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signFileAccessToken({
      mediaAssetId,
      expiresAtUnix: future,
      secret: "other-secret",
    });
    expect(
      await verifyFileAccessToken({ mediaAssetId, expiresAtUnix: future, token, secret }),
    ).toBe(false);
  });
});

describe("constantTimeEqual", () => {
  it("is true only for identical strings", () => {
    expect(constantTimeEqual("abc123", "abc123")).toBe(true);
    expect(constantTimeEqual("abc123", "abc124")).toBe(false);
    expect(constantTimeEqual("abc123", "xbc123")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
    expect(constantTimeEqual("é", "e")).toBe(false);
  });
});
